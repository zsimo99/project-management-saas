import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ConversationType,
  NotificationType,
  Prisma,
  type ProjectRole,
} from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  hasPermission,
  ProjectPermission,
} from '../projects/permissions/project-permissions.js';
import {
  toSafeFileName,
  validateAttachmentMeta,
  verifyUploadedAttachment,
} from '../storage/attachment-rules.js';
import { StorageService } from '../storage/storage.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import {
  ChatRepository,
  directChannelKey,
  groupChannelKey,
  projectChannelKey,
  type ConversationRecord,
  type MessageRecord,
} from './chat.repository.js';
import { ListMessagesQueryDto } from './dto/list-messages-query.dto.js';
import { PresignAttachmentDto } from './dto/presign-attachment.dto.js';
import { SendMessageDto } from './dto/send-message.dto.js';

const DEFAULT_PAGE_SIZE = 30;

interface ConversationAccess {
  canSend: boolean;
  canModerate: boolean;
}

@Injectable()
export class ChatService {
  constructor(
    private readonly chatRepository: ChatRepository,
    private readonly notificationsService: NotificationsService,
    private readonly realtimeService: RealtimeService,
    private readonly storageService: StorageService,
  ) {}

  // =========================================================================
  // Conversations
  // =========================================================================

  /**
   * The user's inbox: a channel per project, a channel per group they are in,
   * and their direct messages. Missing channels are created on first use.
   */
  async listConversations(userId: string) {
    const memberships = await this.chatRepository.findMemberships(userId);
    const visible = memberships.filter((m) =>
      hasPermission(m.role, ProjectPermission.CHAT_VIEW),
    );
    const roles = new Map(visible.map((m) => [m.projectId, m.role]));

    const channels = visible.flatMap(({ projectId, project }) => [
      {
        type: ConversationType.PROJECT,
        channelKey: projectChannelKey(projectId),
        projectId,
      },
      ...project.memberGroups.map((group) => ({
        type: ConversationType.GROUP,
        channelKey: groupChannelKey(group.id),
        projectId,
        groupId: group.id,
      })),
    ]);
    await this.chatRepository.ensureConversations(channels);

    const [teamConversations, directConversations, contacts] =
      await Promise.all([
        this.chatRepository.findConversationsByKeys(
          channels.map((c) => c.channelKey),
        ),
        this.chatRepository.findDirectConversations(userId),
        this.chatRepository.findContacts(userId),
      ]);

    const conversations = [...teamConversations, ...directConversations];
    const ids = conversations.map((c) => c.id);
    const [lastMessages, unread] = await Promise.all([
      this.chatRepository.findLastMessages(ids),
      this.chatRepository.countUnread(userId, ids),
    ]);
    const lastByConversation = new Map(
      lastMessages.map((m) => [m.conversationId, m]),
    );
    const contactIds = new Set(contacts.map((c) => c.id));

    return conversations.map((conversation) => {
      const other = this.otherUser(conversation, userId);
      const access = other
        ? { canSend: contactIds.has(other.id), canModerate: false }
        : this.accessForRole(roles.get(conversation.projectId!)!);
      const last = lastByConversation.get(conversation.id);

      return {
        ...this.toConversation(conversation, userId, access),
        lastMessage: last ? this.toMessage(last) : null,
        unreadCount: unread.get(conversation.id) ?? 0,
      };
    });
  }

  async listContacts(userId: string) {
    return this.chatRepository.findContacts(userId);
  }

  /** Opens a direct conversation. Only people who share a project may start one. */
  async openDirect(userId: string, otherId: string) {
    if (userId === otherId) {
      throw new BadRequestException('You cannot message yourself');
    }
    if (!(await this.chatRepository.shareProject(userId, otherId))) {
      throw new ForbiddenException(
        'You can only message people who share a project with you',
      );
    }

    const channelKey = directChannelKey(userId, otherId);
    const [userAId, userBId] = [userId, otherId].sort();
    await this.chatRepository.ensureConversations([
      { type: ConversationType.DIRECT, channelKey, userAId, userBId },
    ]);
    const [conversation] = await this.chatRepository.findConversationsByKeys([
      channelKey,
    ]);

    const [[last], unread] = await Promise.all([
      this.chatRepository.findLastMessages([conversation.id]),
      this.chatRepository.countUnread(userId, [conversation.id]),
    ]);
    return {
      ...this.toConversation(conversation, userId, {
        canSend: true,
        canModerate: false,
      }),
      lastMessage: last ? this.toMessage(last) : null,
      unreadCount: unread.get(conversation.id) ?? 0,
    };
  }

  async listParticipants(userId: string, conversationId: string) {
    const { conversation } = await this.requireAccess(userId, conversationId);
    return this.chatRepository.findParticipants(conversation);
  }

  // =========================================================================
  // Messages
  // =========================================================================

  async listMessages(
    userId: string,
    conversationId: string,
    query: ListMessagesQueryDto,
  ) {
    await this.requireAccess(userId, conversationId);

    let cursor: MessageRecord | undefined;
    if (query.before) {
      const message = await this.chatRepository.findMessage(query.before);
      if (!message || message.conversationId !== conversationId) {
        throw new BadRequestException('Invalid message cursor');
      }
      cursor = message;
    }

    const take = query.take ?? DEFAULT_PAGE_SIZE;
    const rows = await this.chatRepository.findMessages(
      conversationId,
      take + 1,
      cursor,
    );
    return {
      items: await Promise.all(
        rows
          .slice(0, take)
          .reverse()
          .map((m) => this.toMessageWithUrls(m)),
      ),
      hasMore: rows.length > take,
    };
  }

  async presignAttachment(
    userId: string,
    conversationId: string,
    dto: PresignAttachmentDto,
  ) {
    const { access } = await this.requireAccess(userId, conversationId);
    if (!access.canSend) {
      throw new ForbiddenException(
        'You do not have permission to send files here',
      );
    }
    validateAttachmentMeta(dto.mimeType, dto.size);
    return this.storageService.createPresignedUploadUrl({
      key: `${this.attachmentPrefix(conversationId, userId)}${randomUUID()}-${toSafeFileName(dto.fileName)}`,
      contentType: dto.mimeType,
    });
  }

  async getAttachmentUrl(userId: string, attachmentId: string) {
    const attachment = await this.chatRepository.findAttachment(attachmentId);
    if (!attachment) {
      throw new NotFoundException('File not found');
    }
    await this.requireAccess(userId, attachment.message.conversationId);
    return {
      url: await this.storageService.createPresignedDownloadUrl(
        attachment.storageKey,
        attachment.fileName,
        attachment.mimeType,
      ),
    };
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    dto: SendMessageDto,
  ) {
    const { conversation, access } = await this.requireAccess(
      userId,
      conversationId,
    );
    if (!access.canSend) {
      throw new ForbiddenException(
        'You do not have permission to send messages here',
      );
    }
    const content = (dto.content ?? '').trim();
    const attachments = dto.attachments ?? [];
    if (!content && attachments.length === 0) {
      throw new BadRequestException('Message cannot be empty');
    }
    const keyPrefix = this.attachmentPrefix(conversationId, userId);
    for (const attachment of attachments) {
      await verifyUploadedAttachment(
        this.storageService,
        attachment,
        keyPrefix,
      );
    }

    let created: MessageRecord;
    try {
      created = await this.chatRepository.createMessage({
        conversationId,
        authorId: userId,
        content,
        clientId: dto.clientId,
        attachments,
      });
    } catch (error: unknown) {
      // A retry of a send that already succeeded returns the original message.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.chatRepository.findMessageByClientId(
          userId,
          dto.clientId,
        );
        if (existing?.conversationId === conversationId) {
          return this.toMessageWithUrls(existing);
        }
        throw new ConflictException(
          'This message or one of its files was already sent',
        );
      }
      throw error;
    }

    const message = await this.toMessageWithUrls(created);
    const participants =
      await this.chatRepository.findParticipants(conversation);
    this.realtimeService.emitChatEvent(
      participants.map((p) => p.id),
      { type: 'chat.message.created', conversationId, message },
    );

    // Direct messages already have an unread badge, so only channels notify.
    if (conversation.type !== ConversationType.DIRECT) {
      const mentioned = new Set(dto.mentionedUserIds ?? []);
      const recipients = participants.filter(
        (p) => p.id !== userId && mentioned.has(p.id),
      );
      for (const recipient of recipients) {
        await this.notificationsService.notifyUser({
          userId: recipient.id,
          type: NotificationType.CHAT_MENTION,
          message: `${created.author.name} mentioned you in ${this.title(conversation, recipient.id)}`,
          projectId: conversation.projectId ?? undefined,
          conversationId,
        });
      }
    }

    return message;
  }

  async updateMessage(userId: string, messageId: string, rawContent: string) {
    const { message, conversation, access } = await this.requireMessage(
      userId,
      messageId,
    );
    if (message.authorId !== userId || !access.canSend) {
      throw new ForbiddenException('You can only edit your own messages');
    }
    const content = rawContent.trim();
    if (!content && message.attachments.length === 0) {
      throw new BadRequestException('Message cannot be empty');
    }
    return this.saveAndBroadcast(conversation, messageId, {
      content,
      editedAt: new Date(),
    });
  }

  async deleteMessage(userId: string, messageId: string) {
    const { message, conversation, access } = await this.requireMessage(
      userId,
      messageId,
    );
    if (message.authorId !== userId && !access.canModerate) {
      throw new ForbiddenException(
        'You do not have permission to delete this message',
      );
    }
    // The row stays as a placeholder, but its text is really removed.
    const deleted = await this.saveAndBroadcast(conversation, messageId, {
      content: '',
      deletedAt: new Date(),
    });
    await Promise.all(
      message.attachments.map((a) =>
        this.storageService.deleteObject(a.storageKey),
      ),
    );
    return deleted;
  }

  async markRead(userId: string, conversationId: string, messageId: string) {
    await this.requireAccess(userId, conversationId);
    const message = await this.chatRepository.findMessage(messageId);
    if (!message || message.conversationId !== conversationId) {
      throw new BadRequestException('Message not found in this conversation');
    }

    const lastReadAt = await this.chatRepository.markReadUpTo(
      conversationId,
      userId,
      messageId,
    );
    const unread = await this.chatRepository.countUnread(userId, [
      conversationId,
    ]);
    const unreadCount = unread.get(conversationId) ?? 0;

    // Keeps the user's other tabs in sync.
    this.realtimeService.emitChatEvent([userId], {
      type: 'chat.read',
      conversationId,
      lastReadAt: lastReadAt.toISOString(),
      unreadCount,
    });
    return { lastReadAt, unreadCount };
  }

  // =========================================================================
  // Access
  // =========================================================================

  private accessForRole(role: ProjectRole): ConversationAccess {
    return {
      canSend: hasPermission(role, ProjectPermission.CHAT_SEND),
      canModerate: hasPermission(role, ProjectPermission.CHAT_MODERATE),
    };
  }

  /**
   * Checks CURRENT membership on every call. Conversations the user cannot see
   * return 404, so their existence is not revealed.
   */
  private async requireAccess(
    userId: string,
    conversationId: string,
  ): Promise<{ conversation: ConversationRecord; access: ConversationAccess }> {
    const conversation =
      await this.chatRepository.findConversation(conversationId);
    const access = conversation && (await this.getAccess(userId, conversation));
    if (!conversation || !access) {
      throw new NotFoundException('Conversation not found');
    }
    return { conversation, access };
  }

  private async getAccess(
    userId: string,
    conversation: ConversationRecord,
  ): Promise<ConversationAccess | null> {
    if (conversation.type === ConversationType.DIRECT) {
      const other = this.otherUser(conversation, userId);
      if (!other) {
        return null;
      }
      // History stays readable after leaving the last shared project.
      return {
        canSend: await this.chatRepository.shareProject(userId, other.id),
        canModerate: false,
      };
    }

    const membership = await this.chatRepository.findMembership(
      conversation.projectId!,
      userId,
    );
    if (
      !membership ||
      !hasPermission(membership.role, ProjectPermission.CHAT_VIEW)
    ) {
      return null;
    }
    // Leaving a project does not remove group rows, so both must be checked.
    if (
      conversation.type === ConversationType.GROUP &&
      !(await this.chatRepository.isGroupMember(conversation.groupId!, userId))
    ) {
      return null;
    }
    return this.accessForRole(membership.role);
  }

  private async requireMessage(userId: string, messageId: string) {
    const message = await this.chatRepository.findMessage(messageId);
    if (!message || message.deletedAt) {
      throw new NotFoundException('Message not found');
    }
    const { conversation, access } = await this.requireAccess(
      userId,
      message.conversationId,
    );
    return { message, conversation, access };
  }

  // =========================================================================
  // Helpers
  // =========================================================================

  private async saveAndBroadcast(
    conversation: ConversationRecord,
    messageId: string,
    data: { content: string; editedAt?: Date; deletedAt?: Date },
  ) {
    const message = await this.toMessageWithUrls(
      await this.chatRepository.updateMessage(messageId, data),
    );
    const participants =
      await this.chatRepository.findParticipants(conversation);
    this.realtimeService.emitChatEvent(
      participants.map((p) => p.id),
      {
        type: 'chat.message.updated',
        conversationId: conversation.id,
        message,
      },
    );
    return message;
  }

  /** The other person in a direct conversation, or null if the user is not part of it. */
  private otherUser(conversation: ConversationRecord, userId: string) {
    if (conversation.userAId === userId) {
      return conversation.userB;
    }
    if (conversation.userBId === userId) {
      return conversation.userA;
    }
    return null;
  }

  private title(conversation: ConversationRecord, userId: string): string {
    switch (conversation.type) {
      case ConversationType.PROJECT:
        return conversation.project?.name ?? 'Project';
      case ConversationType.GROUP:
        return conversation.group?.name ?? 'Group';
      default:
        return this.otherUser(conversation, userId)?.name ?? 'Direct message';
    }
  }

  private toConversation(
    conversation: ConversationRecord,
    userId: string,
    access: ConversationAccess,
  ) {
    return {
      id: conversation.id,
      type: conversation.type,
      title: this.title(conversation, userId),
      project: conversation.project,
      groupId: conversation.groupId,
      otherUser: this.otherUser(conversation, userId),
      ...access,
      createdAt: conversation.createdAt,
    };
  }

  /** Includes the uploader, so nobody can attach a file someone else uploaded. */
  private attachmentPrefix(conversationId: string, userId: string): string {
    return `chat/${conversationId}/${userId}/`;
  }

  private async toMessageWithUrls(message: MessageRecord) {
    const result = this.toMessage(message);
    return {
      ...result,
      attachments: await Promise.all(
        message.attachments.map(async (a, index) => ({
          ...result.attachments[index],
          url: await this.storageService.createPresignedDownloadUrl(
            a.storageKey,
            a.fileName,
            a.mimeType,
          ),
        })),
      ),
    };
  }

  /** Without view links, which the inbox preview does not need. */
  private toMessage(message: MessageRecord) {
    return {
      id: message.id,
      conversationId: message.conversationId,
      clientId: message.clientId,
      content: message.deletedAt ? '' : message.content,
      author: message.author,
      attachments: message.attachments.map((a) => ({
        id: a.id,
        fileName: a.fileName,
        mimeType: a.mimeType,
        size: a.size,
        url: null as string | null,
      })),
      createdAt: message.createdAt,
      editedAt: message.editedAt,
      deletedAt: message.deletedAt,
    };
  }
}

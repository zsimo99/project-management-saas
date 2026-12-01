import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  ConversationType,
  NotificationType,
  Prisma,
  ProjectRole,
} from '../generated/prisma/client.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { StorageService } from '../storage/storage.service.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import { directChannelKey, type ChatRepository } from './chat.repository.js';
import { ChatService } from './chat.service.js';

const alice = { id: 'alice', name: 'Alice', email: 'alice@example.com' };
const bob = { id: 'bob', name: 'Bob', email: 'bob@example.com' };

const baseConversation = {
  channelKey: 'key',
  projectId: 'proj-1' as string | null,
  project: { id: 'proj-1', name: 'Website' } as { id: string; name: string } | null,
  groupId: null as string | null,
  group: null as { id: string; name: string } | null,
  userAId: null as string | null,
  userA: null as typeof alice | null,
  userBId: null as string | null,
  userB: null as typeof alice | null,
  createdAt: new Date(),
};
const projectConversation = {
  ...baseConversation,
  id: 'conv-project',
  type: ConversationType.PROJECT,
};
const groupConversation = {
  ...baseConversation,
  id: 'conv-group',
  type: ConversationType.GROUP,
  groupId: 'group-1',
  group: { id: 'group-1', name: 'Backend' },
};
const directConversation = {
  ...baseConversation,
  id: 'conv-direct',
  type: ConversationType.DIRECT,
  projectId: null,
  project: null,
  userAId: alice.id,
  userA: alice,
  userBId: bob.id,
  userB: bob,
};
const message = {
  id: 'msg-1',
  conversationId: 'conv-project',
  clientId: 'client-1',
  authorId: alice.id,
  author: alice,
  content: 'Hello',
  createdAt: new Date(),
  editedAt: null,
  deletedAt: null as Date | null,
  attachments: [] as Array<{
    id: string;
    fileName: string;
    mimeType: string;
    size: number;
    storageKey: string;
  }>,
};

describe('ChatService', () => {
  const repo = {
    findConversation: vi.fn(),
    findMembership: vi.fn(),
    isGroupMember: vi.fn(),
    shareProject: vi.fn(),
    findParticipants: vi.fn(),
    findMessages: vi.fn(),
    findMessage: vi.fn(),
    findMessageByClientId: vi.fn(),
    createMessage: vi.fn(),
    updateMessage: vi.fn(),
    markReadUpTo: vi.fn(),
    countUnread: vi.fn(),
    findAttachment: vi.fn(),
  };
  const storage = {
    isConfigured: vi.fn(),
    getObjectMetadata: vi.fn(),
    createPresignedUploadUrl: vi.fn(),
    createPresignedDownloadUrl: vi.fn(),
    deleteObject: vi.fn(),
  };
  const notifyUser = vi.fn();
  const emitChatEvent = vi.fn();
  let service: ChatService;

  const asRole = (role: ProjectRole | null) =>
    repo.findMembership.mockResolvedValue(role ? { role } : null);

  beforeEach(() => {
    vi.resetAllMocks();
    repo.findConversation.mockResolvedValue(projectConversation);
    repo.findParticipants.mockResolvedValue([alice, bob]);
    repo.findMessages.mockResolvedValue([]);
    repo.findMessage.mockResolvedValue(message);
    repo.createMessage.mockResolvedValue(message);
    repo.updateMessage.mockImplementation(
      (_id: string, data: Partial<typeof message>) =>
        Promise.resolve({ ...message, ...data }),
    );
    service = new ChatService(
      repo as unknown as ChatRepository,
      { notifyUser } as unknown as NotificationsService,
      { emitChatEvent } as unknown as RealtimeService,
      storage as unknown as StorageService,
    );
    storage.isConfigured.mockReturnValue(true);
    storage.getObjectMetadata.mockResolvedValue({
      size: 100,
      contentType: 'image/png',
    });
    storage.createPresignedDownloadUrl.mockResolvedValue('https://s3/view');
    storage.createPresignedUploadUrl.mockResolvedValue({ uploadUrl: 'u', storageKey: 'k' });
  });

  describe('access', () => {
    it('hides project channels from non-members', async () => {
      asRole(null);
      await expect(
        service.listMessages('mallory', 'conv-project', {}),
      ).rejects.toThrow(NotFoundException);
      expect(repo.findMessages).not.toHaveBeenCalled();
    });

    it('hides group channels from project members outside the group', async () => {
      repo.findConversation.mockResolvedValue(groupConversation);
      asRole(ProjectRole.OWNER);
      repo.isGroupMember.mockResolvedValue(false);
      await expect(
        service.listMessages('alice', 'conv-group', {}),
      ).rejects.toThrow(NotFoundException);
    });

    it('hides group channels from group members who left the project', async () => {
      repo.findConversation.mockResolvedValue(groupConversation);
      asRole(null);
      repo.isGroupMember.mockResolvedValue(true);
      await expect(
        service.listMessages('alice', 'conv-group', {}),
      ).rejects.toThrow(NotFoundException);
    });

    it('hides direct messages from everyone else, whatever their role', async () => {
      repo.findConversation.mockResolvedValue(directConversation);
      asRole(ProjectRole.OWNER);
      await expect(
        service.listMessages('mallory', 'conv-direct', {}),
      ).rejects.toThrow(NotFoundException);
    });

    it('keeps direct history readable but blocks sending once no project is shared', async () => {
      repo.findConversation.mockResolvedValue(directConversation);
      repo.shareProject.mockResolvedValue(false);
      await expect(
        service.listMessages('alice', 'conv-direct', {}),
      ).resolves.toEqual({ items: [], hasMore: false });
      await expect(
        service.sendMessage('alice', 'conv-direct', {
          content: 'hi',
          clientId: 'c',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuses to open a direct conversation with a stranger', async () => {
      repo.shareProject.mockResolvedValue(false);
      await expect(service.openDirect('alice', 'mallory')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('uses the same direct channel whoever opens it', () => {
      expect(directChannelKey('a', 'b')).toBe(directChannelKey('b', 'a'));
    });

    it('lets viewers read but not send', async () => {
      asRole(ProjectRole.VIEWER);
      await service.listMessages('alice', 'conv-project', {});
      await expect(
        service.sendMessage('alice', 'conv-project', {
          content: 'hi',
          clientId: 'c',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(repo.createMessage).not.toHaveBeenCalled();
    });
  });

  describe('sending', () => {
    beforeEach(() => asRole(ProjectRole.MEMBER));

    it('delivers only to current participants and notifies only valid mentions', async () => {
      await service.sendMessage('alice', 'conv-project', {
        content: '  Hello  ',
        clientId: 'client-1',
        mentionedUserIds: ['alice', 'bob', 'mallory'],
      });

      expect(repo.createMessage).toHaveBeenCalledWith(
        expect.objectContaining({ content: 'Hello', authorId: 'alice' }),
      );
      expect(emitChatEvent).toHaveBeenCalledWith(
        ['alice', 'bob'],
        expect.objectContaining({ type: 'chat.message.created' }),
      );
      expect(notifyUser).toHaveBeenCalledTimes(1);
      expect(notifyUser).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'bob',
          type: NotificationType.CHAT_MENTION,
          message: 'Alice mentioned you in Website',
        }),
      );
    });

    it('returns the original message on a retry without sending it twice', async () => {
      repo.createMessage.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('duplicate', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      repo.findMessageByClientId.mockResolvedValue(message);

      const result = await service.sendMessage('alice', 'conv-project', {
        content: 'Hello',
        clientId: 'client-1',
      });
      expect(result.id).toBe('msg-1');
      expect(emitChatEvent).not.toHaveBeenCalled();
    });
  });

  describe('attachments', () => {
    const file = {
      fileName: 'photo.png',
      mimeType: 'image/png',
      size: 100,
      storageKey: 'chat/conv-project/alice/1-photo.png',
    };
    const saved = { ...message, content: '', attachments: [{ ...file, id: 'att-1' }] };
    const sendFile = (override: Partial<typeof file> = {}) =>
      service.sendMessage('alice', 'conv-project', {
        clientId: 'client-1',
        attachments: [{ ...file, ...override }],
      });
    beforeEach(() => asRole(ProjectRole.MEMBER));

    it('sends a file without text and returns a view link but not the storage key', async () => {
      repo.createMessage.mockResolvedValue(saved);
      const sent = await sendFile();
      expect(sent.attachments).toEqual([
        {
          id: 'att-1',
          fileName: 'photo.png',
          mimeType: 'image/png',
          size: 100,
          url: 'https://s3/view',
        },
      ]);
    });

    it.each([
      ["another user's upload", { storageKey: 'chat/conv-project/bob/1-photo.png' }],
      ['a file from another conversation', { storageKey: 'chat/conv-group/alice/1-photo.png' }],
      ['a task attachment', { storageKey: 'projects/p/tasks/t/comments/1-photo.png' }],
      ['a type that is not allowed', { mimeType: 'text/html' }],
      ['a size that does not match', { size: 50 }],
    ])('rejects %s', async (_case, override) => {
      await expect(sendFile(override)).rejects.toThrow(BadRequestException);
      expect(repo.createMessage).not.toHaveBeenCalled();
    });

    it('rejects an empty message with no files', async () => {
      await expect(
        service.sendMessage('alice', 'conv-project', { clientId: 'c', content: ' ' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('does not give viewers an upload link', async () => {
      asRole(ProjectRole.VIEWER);
      await expect(
        service.presignAttachment('alice', 'conv-project', file),
      ).rejects.toThrow(ForbiddenException);
      expect(storage.createPresignedUploadUrl).not.toHaveBeenCalled();
    });

    it('checks access again before refreshing a view link', async () => {
      asRole(null);
      repo.findAttachment.mockResolvedValue({
        ...file,
        message: { conversationId: 'conv-project' },
      });
      await expect(service.getAttachmentUrl('alice', 'att-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(storage.createPresignedDownloadUrl).not.toHaveBeenCalled();
    });

    it('removes the stored files when the message is deleted', async () => {
      repo.findMessage.mockResolvedValue(saved);
      await service.deleteMessage('alice', 'msg-1');
      expect(storage.deleteObject).toHaveBeenCalledWith(file.storageKey);
    });
  });

  describe('paging', () => {
    it('returns messages oldest first and reports when more exist', async () => {
      asRole(ProjectRole.MEMBER);
      repo.findMessages.mockResolvedValue(
        ['m3', 'm2', 'm1'].map((id) => ({ ...message, id })),
      );
      const page = await service.listMessages('alice', 'conv-project', {
        take: 2,
      });
      expect(page.items.map((m) => m.id)).toEqual(['m2', 'm3']);
      expect(page.hasMore).toBe(true);
    });
  });

  describe('editing and deleting', () => {
    it('allows only the author to edit, even for owners', async () => {
      asRole(ProjectRole.OWNER);
      await expect(
        service.updateMessage('bob', 'msg-1', 'changed'),
      ).rejects.toThrow(ForbiddenException);
    });

    it.each([
      [ProjectRole.OWNER, true],
      [ProjectRole.ADMIN, true],
      [ProjectRole.MEMBER, false],
      [ProjectRole.VIEWER, false],
    ])("%s deleting someone else's message: %s", async (role, allowed) => {
      asRole(role);
      const attempt = service.deleteMessage('bob', 'msg-1');
      if (allowed) {
        const deleted = await attempt;
        expect(deleted.content).toBe('');
        expect(repo.updateMessage).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ content: '' }),
        );
      } else {
        await expect(attempt).rejects.toThrow(ForbiddenException);
      }
    });

    it("does not let the other person delete a direct message", async () => {
      repo.findConversation.mockResolvedValue(directConversation);
      repo.shareProject.mockResolvedValue(true);
      await expect(service.deleteMessage('bob', 'msg-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});

import { Injectable } from '@nestjs/common';
import { ConversationType, Prisma } from '../generated/prisma/client.js';
import type { AttachmentInput } from '../storage/attachment-rules.js';
import { PrismaService } from '../prisma/prisma.service.js';

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  avatarVersion: true,
} as const;

const CONVERSATION_INCLUDE = {
  project: { select: { id: true, name: true } },
  group: { select: { id: true, name: true } },
  userA: { select: USER_SELECT },
  userB: { select: USER_SELECT },
} as const;

const MESSAGE_INCLUDE = {
  author: { select: USER_SELECT },
  attachments: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.MessageInclude;

export type ConversationRecord = Prisma.ConversationGetPayload<{
  include: typeof CONVERSATION_INCLUDE;
}>;

export type MessageRecord = Prisma.MessageGetPayload<{
  include: typeof MESSAGE_INCLUDE;
}>;

export const projectChannelKey = (projectId: string) => `project:${projectId}`;
export const groupChannelKey = (groupId: string) => `group:${groupId}`;
export const directChannelKey = (a: string, b: string) =>
  `direct:${[a, b].sort().join(':')}`;

@Injectable()
export class ChatRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The user's project memberships, with the groups they belong to inside each project. */
  async findMemberships(userId: string) {
    return this.prisma.projectMember.findMany({
      where: { userId },
      select: {
        projectId: true,
        role: true,
        project: {
          select: {
            memberGroups: {
              where: { members: { some: { userId } } },
              select: { id: true },
            },
          },
        },
      },
    });
  }

  async findMembership(projectId: string, userId: string) {
    return this.prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId } },
      select: { role: true },
    });
  }

  async isGroupMember(groupId: string, userId: string): Promise<boolean> {
    const row = await this.prisma.memberGroupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      select: { userId: true },
    });
    return row !== null;
  }

  async shareProject(userId: string, otherId: string): Promise<boolean> {
    const row = await this.prisma.projectMember.findFirst({
      where: { userId, project: { members: { some: { userId: otherId } } } },
      select: { id: true },
    });
    return row !== null;
  }

  /** IDs of everyone (except the user) who shares at least one project with them. */
  async findContacts(userId: string) {
    return this.prisma.user.findMany({
      where: {
        id: { not: userId },
        memberships: {
          some: { project: { members: { some: { userId } } } },
        },
      },
      select: USER_SELECT,
      orderBy: { name: 'asc' },
    });
  }

  /** Creates any missing channels. Safe to run concurrently (unique channelKey). */
  async ensureConversations(
    rows: Array<{
      type: ConversationType;
      channelKey: string;
      projectId?: string;
      groupId?: string;
      userAId?: string;
      userBId?: string;
    }>,
  ): Promise<void> {
    if (rows.length > 0) {
      await this.prisma.conversation.createMany({
        data: rows,
        skipDuplicates: true,
      });
    }
  }

  async findConversationsByKeys(channelKeys: string[]) {
    return this.prisma.conversation.findMany({
      where: { channelKey: { in: channelKeys } },
      include: CONVERSATION_INCLUDE,
    });
  }

  /** Direct conversations appear in the inbox once they contain a message. */
  async findDirectConversations(userId: string) {
    return this.prisma.conversation.findMany({
      where: {
        type: ConversationType.DIRECT,
        OR: [{ userAId: userId }, { userBId: userId }],
        messages: { some: {} },
      },
      include: CONVERSATION_INCLUDE,
    });
  }

  async findConversation(id: string) {
    return this.prisma.conversation.findUnique({
      where: { id },
      include: CONVERSATION_INCLUDE,
    });
  }

  /** Current participants. Group channels require group AND project membership. */
  async findParticipants(conversation: ConversationRecord) {
    if (conversation.type === ConversationType.DIRECT) {
      return [conversation.userA, conversation.userB].filter(
        (u): u is NonNullable<typeof u> => u !== null,
      );
    }

    return this.prisma.user.findMany({
      where: {
        memberships: { some: { projectId: conversation.projectId! } },
        ...(conversation.type === ConversationType.GROUP && {
          memberGroupMemberships: { some: { groupId: conversation.groupId! } },
        }),
      },
      select: USER_SELECT,
      orderBy: { name: 'asc' },
    });
  }

  /** Newest message of each conversation. */
  async findLastMessages(conversationIds: string[]) {
    if (conversationIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT DISTINCT ON ("conversationId") "id"
      FROM "Message"
      WHERE "conversationId" = ANY(${conversationIds})
      ORDER BY "conversationId", "createdAt" DESC, "id" DESC`;

    return this.prisma.message.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      include: MESSAGE_INCLUDE,
    });
  }

  /**
   * Unread messages from other people. Until a user first reads a channel, only
   * messages sent after they joined the project count.
   */
  async countUnread(
    userId: string,
    conversationIds: string[],
  ): Promise<Map<string, number>> {
    if (conversationIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<
      Array<{ conversationId: string; count: number }>
    >`
      SELECT m."conversationId", COUNT(*)::int AS "count"
      FROM "Message" m
      JOIN "Conversation" c ON c."id" = m."conversationId"
      LEFT JOIN "ConversationRead" r
        ON r."conversationId" = c."id" AND r."userId" = ${userId}
      LEFT JOIN "ProjectMember" pm
        ON pm."projectId" = c."projectId" AND pm."userId" = ${userId}
      WHERE m."conversationId" = ANY(${conversationIds})
        AND m."authorId" <> ${userId}
        AND m."deletedAt" IS NULL
        AND m."createdAt" > COALESCE(r."lastReadAt", pm."createdAt", '-infinity'::timestamp)
      GROUP BY m."conversationId"`;

    return new Map(rows.map((r) => [r.conversationId, r.count]));
  }

  async findMessage(id: string) {
    return this.prisma.message.findUnique({
      where: { id },
      include: MESSAGE_INCLUDE,
    });
  }

  async findAttachment(id: string) {
    return this.prisma.messageAttachment.findUnique({
      where: { id },
      include: { message: { select: { conversationId: true } } },
    });
  }

  async findMessageByClientId(authorId: string, clientId: string) {
    return this.prisma.message.findUnique({
      where: { authorId_clientId: { authorId, clientId } },
      include: MESSAGE_INCLUDE,
    });
  }

  /** Newest first, so callers can detect an extra row for `hasMore`. */
  async findMessages(
    conversationId: string,
    take: number,
    before?: { id: string; createdAt: Date },
  ) {
    return this.prisma.message.findMany({
      where: {
        conversationId,
        ...(before && {
          OR: [
            { createdAt: { lt: before.createdAt } },
            { createdAt: before.createdAt, id: { lt: before.id } },
          ],
        }),
      },
      include: MESSAGE_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take,
    });
  }

  async createMessage(data: {
    conversationId: string;
    authorId: string;
    content: string;
    clientId: string;
    attachments: AttachmentInput[];
  }) {
    const { attachments, ...message } = data;
    const now = Date.now();
    return this.prisma.message.create({
      data: {
        ...message,
        attachments: {
          create: attachments.map(
            ({ fileName, mimeType, size, storageKey }, index) => ({
              fileName,
              mimeType,
              size,
              storageKey,
              // Rows created together share a timestamp, so keep the sender's order
              createdAt: new Date(now + index),
            }),
          ),
        },
      },
      include: MESSAGE_INCLUDE,
    });
  }

  async updateMessage(
    id: string,
    data: { content: string; editedAt?: Date; deletedAt?: Date },
  ) {
    return this.prisma.message.update({
      where: { id },
      data: {
        ...data,
        // Deleting a message also removes its files
        ...(data.deletedAt && { attachments: { deleteMany: {} } }),
      },
      include: MESSAGE_INCLUDE,
    });
  }

  /** Never moves the read position backwards. */
  async markReadUpTo(
    conversationId: string,
    userId: string,
    messageId: string,
  ): Promise<Date> {
    const rows = await this.prisma.$queryRaw<Array<{ lastReadAt: Date }>>`
      INSERT INTO "ConversationRead" ("conversationId", "userId", "lastReadAt")
      SELECT ${conversationId}, ${userId}, "createdAt"
      FROM "Message" WHERE "id" = ${messageId}
      ON CONFLICT ("conversationId", "userId") DO UPDATE
        SET "lastReadAt" = GREATEST("ConversationRead"."lastReadAt", EXCLUDED."lastReadAt")
      RETURNING "lastReadAt"`;
    return rows[0].lastReadAt;
  }
}

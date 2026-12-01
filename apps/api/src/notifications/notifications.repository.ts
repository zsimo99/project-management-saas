import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationType } from '../generated/prisma/client.js';

const NOTIFICATION_INCLUDE = {
  project: { select: { id: true, name: true } },
  task: { select: { id: true, title: true } },
} as const;

@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates a persisted notification row with project and task summary fields.
   */
  async create(data: {
    userId: string;
    type: NotificationType;
    message: string;
    projectId?: string;
    taskId?: string;
    conversationId?: string;
  }) {
    return this.prisma.notification.create({
      data,
      include: NOTIFICATION_INCLUDE,
    });
  }

  /**
   * Retrieves the latest notifications for a user.
   */
  async findLatestForUser(userId: string, limit = 30) {
    return this.prisma.notification.findMany({
      where: { userId },
      include: NOTIFICATION_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Counts unread notifications for a user.
   */
  async countUnreadForUser(userId: string) {
    return this.prisma.notification.count({
      where: { userId, readAt: null },
    });
  }

  /**
   * Retrieves a single notification by ID with project and task summary.
   */
  async findById(id: string) {
    return this.prisma.notification.findUnique({
      where: { id },
      include: NOTIFICATION_INCLUDE,
    });
  }

  /**
   * Marks a single notification as read.
   */
  async markAsRead(id: string) {
    return this.prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
      include: NOTIFICATION_INCLUDE,
    });
  }

  /**
   * Marks all unread notifications for a user as read.
   */
  async markAllAsReadForUser(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }
}


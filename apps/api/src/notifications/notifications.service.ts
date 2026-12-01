import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { NotificationsRepository } from './notifications.repository.js';
import { NotificationType } from '../generated/prisma/client.js';
import { RealtimeService } from '../realtime/realtime.service.js';

export interface NotifyUserInput {
  userId: string;
  type: NotificationType;
  message: string;
  projectId?: string;
  taskId?: string;
  conversationId?: string;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly notificationsRepository: NotificationsRepository,
    @Optional() private readonly realtimeService?: RealtimeService,
  ) {}

  /**
   * Creates a notification in the database and pushes a live SSE event to the user.
   */
  async notifyUser(input: NotifyUserInput) {
    const notification = await this.notificationsRepository.create(input);
    this.realtimeService?.emitUserNotification(input.userId, notification);
    return notification;
  }

  /**
   * Returns the latest 30 notifications and unread count for the authenticated user.
   */
  async findAllForUser(userId: string) {
    const [items, unreadCount] = await Promise.all([
      this.notificationsRepository.findLatestForUser(userId, 30),
      this.notificationsRepository.countUnreadForUser(userId),
    ]);

    return { items, unreadCount };
  }

  /**
   * Marks all unread notifications for the authenticated user as read.
   */
  async markAllAsRead(userId: string) {
    const result =
      await this.notificationsRepository.markAllAsReadForUser(userId);
    return { updatedCount: result.count };
  }

  /**
   * Marks a single owned notification as read, preserving an existing readAt timestamp.
   */
  async markAsRead(userId: string, notificationId: string) {
    const notification =
      await this.notificationsRepository.findById(notificationId);

    if (!notification || notification.userId !== userId) {
      throw new NotFoundException('Notification not found');
    }

    if (notification.readAt) {
      return notification;
    }

    return this.notificationsRepository.markAsRead(notificationId);
  }
}


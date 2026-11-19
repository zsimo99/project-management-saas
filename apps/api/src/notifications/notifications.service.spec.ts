import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotificationsService } from './notifications.service.js';
import { NotificationsRepository } from './notifications.repository.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { NotFoundException } from '@nestjs/common';
import { NotificationType } from '../generated/prisma/client.js';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let createMock: ReturnType<typeof vi.fn>;
  let findLatestForUserMock: ReturnType<typeof vi.fn>;
  let countUnreadForUserMock: ReturnType<typeof vi.fn>;
  let findByIdMock: ReturnType<typeof vi.fn>;
  let markAsReadMock: ReturnType<typeof vi.fn>;
  let markAllAsReadForUserMock: ReturnType<typeof vi.fn>;
  let emitUserNotificationMock: ReturnType<typeof vi.fn>;

  const mockNotification = {
    id: 'notif-1',
    type: NotificationType.TASK_ASSIGNED,
    message: 'You were assigned to task "Design API"',
    readAt: null as Date | null,
    userId: 'user-1',
    projectId: 'proj-1',
    taskId: 'task-1',
    project: { id: 'proj-1', name: 'Platform' },
    task: { id: 'task-1', title: 'Design API' },
    createdAt: new Date(),
  };

  beforeEach(() => {
    createMock = vi.fn();
    findLatestForUserMock = vi.fn();
    countUnreadForUserMock = vi.fn();
    findByIdMock = vi.fn();
    markAsReadMock = vi.fn();
    markAllAsReadForUserMock = vi.fn();
    emitUserNotificationMock = vi.fn();

    const repository = {
      create: createMock,
      findLatestForUser: findLatestForUserMock,
      countUnreadForUser: countUnreadForUserMock,
      findById: findByIdMock,
      markAsRead: markAsReadMock,
      markAllAsReadForUser: markAllAsReadForUserMock,
    } as unknown as NotificationsRepository;

    const realtimeService = {
      emitUserNotification: emitUserNotificationMock,
    } as unknown as RealtimeService;

    service = new NotificationsService(repository, realtimeService);
  });

  describe('notifyUser', () => {
    it('should create notification and push it via RealtimeService', async () => {
      createMock.mockResolvedValueOnce(mockNotification);

      const result = await service.notifyUser({
        userId: 'user-1',
        type: NotificationType.TASK_ASSIGNED,
        message: 'You were assigned to task "Design API"',
        projectId: 'proj-1',
        taskId: 'task-1',
      });

      expect(createMock).toHaveBeenCalled();
      expect(emitUserNotificationMock).toHaveBeenCalledWith(
        'user-1',
        mockNotification,
      );
      expect(result).toEqual(mockNotification);
    });
  });

  describe('findAllForUser', () => {
    it('should return latest 30 items and unreadCount', async () => {
      findLatestForUserMock.mockResolvedValueOnce([mockNotification]);
      countUnreadForUserMock.mockResolvedValueOnce(1);

      const result = await service.findAllForUser('user-1');

      expect(findLatestForUserMock).toHaveBeenCalledWith('user-1', 30);
      expect(countUnreadForUserMock).toHaveBeenCalledWith('user-1');
      expect(result).toEqual({
        items: [mockNotification],
        unreadCount: 1,
      });
    });
  });

  describe('markAllAsRead', () => {
    it('should mark all unread notifications read and return updatedCount', async () => {
      markAllAsReadForUserMock.mockResolvedValueOnce({ count: 4 });

      const result = await service.markAllAsRead('user-1');

      expect(markAllAsReadForUserMock).toHaveBeenCalledWith('user-1');
      expect(result).toEqual({ updatedCount: 4 });
    });
  });

  describe('markAsRead', () => {
    it('should mark unread notification owned by user as read', async () => {
      const readAt = new Date();
      findByIdMock.mockResolvedValueOnce(mockNotification);
      markAsReadMock.mockResolvedValueOnce({ ...mockNotification, readAt });

      const result = await service.markAsRead('user-1', 'notif-1');

      expect(markAsReadMock).toHaveBeenCalledWith('notif-1');
      expect(result.readAt).toEqual(readAt);
    });

    it('should preserve existing readAt without updating again', async () => {
      const existingReadAt = new Date('2026-11-18T10:00:00Z');
      findByIdMock.mockResolvedValueOnce({
        ...mockNotification,
        readAt: existingReadAt,
      });

      const result = await service.markAsRead('user-1', 'notif-1');

      expect(markAsReadMock).not.toHaveBeenCalled();
      expect(result.readAt).toEqual(existingReadAt);
    });

    it('should throw NotFoundException if notification does not exist or belongs to another user', async () => {
      findByIdMock.mockResolvedValueOnce(null);
      await expect(service.markAsRead('user-1', 'missing')).rejects.toThrow(
        NotFoundException,
      );

      findByIdMock.mockResolvedValueOnce({
        ...mockNotification,
        userId: 'other-user',
      });
      await expect(service.markAsRead('user-1', 'notif-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});


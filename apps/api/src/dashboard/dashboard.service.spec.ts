import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DashboardService } from './dashboard.service.js';
import { DashboardRepository } from './dashboard.repository.js';
import { TaskPriority, TaskStatus } from '../generated/prisma/client.js';

describe('DashboardService', () => {
  let service: DashboardService;
  let countAccessibleProjectsMock: ReturnType<typeof vi.fn>;
  let getWorkspaceStatusCountsMock: ReturnType<typeof vi.fn>;
  let findAssignedTasksMock: ReturnType<typeof vi.fn>;
  let findRecentActivityMock: ReturnType<typeof vi.fn>;
  let searchProjectsMock: ReturnType<typeof vi.fn>;
  let searchTasksMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    countAccessibleProjectsMock = vi.fn();
    getWorkspaceStatusCountsMock = vi.fn();
    findAssignedTasksMock = vi.fn();
    findRecentActivityMock = vi.fn();
    searchProjectsMock = vi.fn();
    searchTasksMock = vi.fn();

    const repository = {
      countAccessibleProjects: countAccessibleProjectsMock,
      getWorkspaceStatusCounts: getWorkspaceStatusCountsMock,
      findAssignedTasks: findAssignedTasksMock,
      findRecentActivity: findRecentActivityMock,
      searchProjects: searchProjectsMock,
      searchTasks: searchTasksMock,
    } as unknown as DashboardRepository;

    service = new DashboardService(repository);
  });

  describe('getDashboard', () => {
    it('should aggregate workspace counts, overdue/dueSoon metrics, myTasks, and recentActivity', async () => {
      const now = new Date();
      const startOfTodayUTC = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
      );
      const yesterdayUTC = new Date(startOfTodayUTC.getTime() - 86_400_000);
      const inThreeDaysUTC = new Date(
        startOfTodayUTC.getTime() + 3 * 86_400_000,
      );
      const inTwentyDaysUTC = new Date(
        startOfTodayUTC.getTime() + 20 * 86_400_000,
      );

      const tasks = [
        {
          id: 't-overdue',
          status: TaskStatus.TODO,
          priority: TaskPriority.URGENT,
          dueDate: yesterdayUTC,
        },
        {
          id: 't-due-soon',
          status: TaskStatus.IN_PROGRESS,
          priority: TaskPriority.HIGH,
          dueDate: inThreeDaysUTC,
        },
        {
          id: 't-later',
          status: TaskStatus.IN_REVIEW,
          priority: TaskPriority.MEDIUM,
          dueDate: inTwentyDaysUTC,
        },
        {
          id: 't-done-past',
          status: TaskStatus.DONE,
          priority: TaskPriority.HIGH,
          dueDate: yesterdayUTC,
        },
      ];

      countAccessibleProjectsMock.mockResolvedValueOnce(3);
      getWorkspaceStatusCountsMock.mockResolvedValueOnce([
        { status: TaskStatus.TODO, _count: { _all: 5 } },
        { status: TaskStatus.DONE, _count: { _all: 2 } },
      ]);
      findAssignedTasksMock.mockResolvedValueOnce(tasks);
      findRecentActivityMock.mockResolvedValueOnce([{ id: 'act-1' }]);

      const result = await service.getDashboard('user-1');

      expect(result.summary).toEqual({
        totalProjects: 3,
        totalAssignedTasks: 4,
        completedAssignedTasks: 1,
        overdueTasks: 1,
        dueSoonTasks: 1,
        workspaceByStatus: {
          TODO: 5,
          IN_PROGRESS: 0,
          IN_REVIEW: 0,
          DONE: 2,
        },
        assignedByPriority: {
          LOW: 0,
          MEDIUM: 1,
          HIGH: 2,
          URGENT: 1,
        },
      });
      expect(result.myTasks).toEqual(tasks);
      expect(result.recentActivity).toEqual([{ id: 'act-1' }]);
      expect(result.recentActivityHasMore).toBe(false);
    });
  });

  describe('search', () => {
    it('should return recent 5 projects and 8 tasks when query is empty', async () => {
      searchProjectsMock.mockResolvedValueOnce([{ id: 'p-1' }]);
      searchTasksMock.mockResolvedValueOnce([{ id: 't-1' }]);

      const result = await service.search('user-1', '   ');

      expect(searchProjectsMock).toHaveBeenCalledWith('user-1', '', 5);
      expect(searchTasksMock).toHaveBeenCalledWith('user-1', '', 8);
      expect(result).toEqual({
        projects: [{ id: 'p-1' }],
        tasks: [{ id: 't-1' }],
      });
    });

    it('should search projects and tasks when query is provided', async () => {
      searchProjectsMock.mockResolvedValueOnce([{ id: 'p-1' }]);
      searchTasksMock.mockResolvedValueOnce([{ id: 't-1' }]);

      await service.search('user-1', '  auth  ');

      expect(searchProjectsMock).toHaveBeenCalledWith('user-1', 'auth', 10);
      expect(searchTasksMock).toHaveBeenCalledWith('user-1', 'auth', 20);
    });
  });
});


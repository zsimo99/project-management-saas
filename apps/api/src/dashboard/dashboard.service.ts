import { Injectable } from '@nestjs/common';
import { DashboardRepository } from './dashboard.repository.js';
import { TaskPriority, TaskStatus } from '../generated/prisma/client.js';

@Injectable()
export class DashboardService {
  constructor(private readonly dashboardRepository: DashboardRepository) {}

  /**
   * Builds the personalized workspace summary, assigned tasks list, and recent project activity.
   */
  async getDashboard(userId: string) {
    const [totalProjects, statusGroups, myTasks, recentActivityRows] =
      await Promise.all([
        this.dashboardRepository.countAccessibleProjects(userId),
        this.dashboardRepository.getWorkspaceStatusCounts(userId),
        this.dashboardRepository.findAssignedTasks(userId),
        this.dashboardRepository.findRecentActivity(userId, 11, 0),
      ]);

    const recentActivityHasMore = recentActivityRows.length > 10;
    const recentActivity = recentActivityRows.slice(0, 10);

    const workspaceByStatus: Record<TaskStatus, number> = {
      [TaskStatus.TODO]: 0,
      [TaskStatus.IN_PROGRESS]: 0,
      [TaskStatus.IN_REVIEW]: 0,
      [TaskStatus.DONE]: 0,
    };

    for (const group of statusGroups) {
      workspaceByStatus[group.status] = group._count._all;
    }

    const assignedByPriority: Record<TaskPriority, number> = {
      [TaskPriority.LOW]: 0,
      [TaskPriority.MEDIUM]: 0,
      [TaskPriority.HIGH]: 0,
      [TaskPriority.URGENT]: 0,
    };

    const now = new Date();
    const startOfTodayUTC = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const sevenDaysOutUTC = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() + 7,
        23,
        59,
        59,
        999,
      ),
    );

    let completedAssignedTasks = 0;
    let overdueTasks = 0;
    let dueSoonTasks = 0;

    for (const task of myTasks) {
      assignedByPriority[task.priority] += 1;

      if (task.status === TaskStatus.DONE) {
        completedAssignedTasks += 1;
        continue;
      }

      if (task.dueDate) {
        const dueDate = new Date(task.dueDate);
        if (dueDate < startOfTodayUTC) {
          overdueTasks += 1;
        } else if (dueDate <= sevenDaysOutUTC) {
          dueSoonTasks += 1;
        }
      }
    }

    return {
      summary: {
        totalProjects,
        totalAssignedTasks: myTasks.length,
        completedAssignedTasks,
        overdueTasks,
        dueSoonTasks,
        workspaceByStatus,
        assignedByPriority,
      },
      myTasks,
      recentActivity,
      recentActivityHasMore,
    };
  }

  /**
   * Lists paginated recent activity entries across accessible projects.
   */
  async getRecentActivityPage(userId: string, skip = 0, take = 10) {
    const rows = await this.dashboardRepository.findRecentActivity(
      userId,
      take + 1,
      skip,
    );

    return {
      items: rows.slice(0, take),
      hasMore: rows.length > take,
    };
  }

  /**
   * Performs a global search across projects and tasks accessible to the user.
   */
  async search(userId: string, query?: string) {
    const trimmed = (query ?? '').trim();
    const isEmpty = trimmed.length === 0;

    const [projects, tasks] = await Promise.all([
      this.dashboardRepository.searchProjects(userId, trimmed, isEmpty ? 5 : 10),
      this.dashboardRepository.searchTasks(userId, trimmed, isEmpty ? 8 : 20),
    ]);

    return { projects, tasks };
  }
}


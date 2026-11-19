import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  TASK_INCLUDE,
  TASK_USER_SELECT,
  mapTask,
} from '../tasks/task-query.helpers.js';

@Injectable()
export class DashboardRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Counts all projects where the user is a member.
   */
  async countAccessibleProjects(userId: string): Promise<number> {
    return this.prisma.project.count({
      where: {
        members: {
          some: { userId },
        },
      },
    });
  }

  /**
   * Aggregates task counts grouped by status across all accessible projects.
   */
  async getWorkspaceStatusCounts(userId: string) {
    return this.prisma.task.groupBy({
      by: ['status'],
      where: {
        project: {
          members: {
            some: { userId },
          },
        },
      },
      _count: {
        _all: true,
      },
    });
  }

  /**
   * Lists tasks assigned to the user across all accessible projects,
   * ordered by earliest due date (nulls last), then most recently updated.
   */
  async findAssignedTasks(userId: string) {
    const tasks = await this.prisma.task.findMany({
      where: {
        project: {
          members: {
            some: { userId },
          },
        },
        OR: [
          { assigneeId: userId },
          { assignees: { some: { userId } } },
        ],
      },
      include: {
        ...TASK_INCLUDE,
        project: {
          select: { id: true, name: true },
        },
      },
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { updatedAt: 'desc' }],
    });

    return tasks.map(mapTask);
  }

  /**
   * Lists the latest task activity entries across all accessible projects.
   */
  async findRecentActivity(userId: string, limit = 10, skip = 0) {
    return this.prisma.taskActivity.findMany({
      where: {
        project: {
          members: {
            some: { userId },
          },
        },
      },
      include: {
        actor: { select: TASK_USER_SELECT },
        task: { select: { id: true, title: true } },
        project: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    });
  }

  /**
   * Searches accessible projects by name or description, or returns recent projects when query is empty.
   */
  async searchProjects(userId: string, query: string, take: number) {
    const trimmed = query.trim();

    return this.prisma.project.findMany({
      where: {
        members: {
          some: { userId },
        },
        ...(trimmed && {
          OR: [
            { name: { contains: trimmed, mode: 'insensitive' } },
            { description: { contains: trimmed, mode: 'insensitive' } },
          ],
        }),
      },
      select: {
        id: true,
        name: true,
        description: true,
        ownerId: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: 'desc' },
      take,
    });
  }

  /**
   * Searches tasks within accessible projects by title or description, or returns recent tasks when query is empty.
   */
  async searchTasks(userId: string, query: string, take: number) {
    const trimmed = query.trim();

    const tasks = await this.prisma.task.findMany({
      where: {
        project: {
          members: {
            some: { userId },
          },
        },
        ...(trimmed && {
          OR: [
            { title: { contains: trimmed, mode: 'insensitive' } },
            { description: { contains: trimmed, mode: 'insensitive' } },
          ],
        }),
      },
      include: {
        ...TASK_INCLUDE,
        project: {
          select: { id: true, name: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take,
    });

    return tasks.map(mapTask);
  }
}


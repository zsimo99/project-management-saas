import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  Prisma,
  TaskActivityAction,
  TaskPriority,
  TaskStatus,
} from '../generated/prisma/client.js';
import {
  TASK_INCLUDE,
  TASK_USER_SELECT,
  mapTask,
} from './task-query.helpers.js';

export type MappedTask = Awaited<
  ReturnType<TasksRepository['findAllByProject']>
>[number];

@Injectable()
export class TasksRepository {
  constructor(private readonly prisma: PrismaService) { }

  /**
   * Returns the highest task position in a project (or 0 if none exist).
   */
  async getMaxPosition(projectId: string): Promise<number> {
    const result = await this.prisma.task.aggregate({
      where: { projectId },
      _max: { position: true },
    });

    return result._max.position ?? 0;
  }

  /**
   * Fetches project labels matching the provided IDs.
   */
  async findProjectLabelsByIds(projectId: string, labelIds: string[]) {
    return this.prisma.label.findMany({
      where: {
        projectId,
        id: { in: labelIds },
      },
    });
  }

  /**
   * Fetches deduplicated member user IDs belonging to the given project groups.
   */
  async findGroupMemberIds(
    projectId: string,
    groupIds: string[],
  ): Promise<string[]> {
    const uniqueGroupIds = [...new Set(groupIds)];
    if (uniqueGroupIds.length === 0) {
      return [];
    }

    const groups = await this.prisma.memberGroup.findMany({
      where: {
        projectId,
        id: { in: uniqueGroupIds },
      },
      include: {
        members: { select: { userId: true } },
      },
    });

    if (groups.length !== uniqueGroupIds.length) {
      return [];
    }

    return [
      ...new Set(groups.flatMap((g) => g.members.map((m) => m.userId))),
    ];
  }

  /**
   * Creates a new task inside a project along with optional assignee and label links.
   */
  async createTaskWithRelations(data: {
    title: string;
    description?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    dueDate?: Date;
    position: number;
    projectId: string;
    creatorId: string;
    assigneeId?: string | null;
    assigneeIds?: string[];
    labelIds?: string[];
  }) {
    const uniqueAssignees = [
      ...new Set(
        data.assigneeIds && data.assigneeIds.length > 0
          ? data.assigneeIds
          : data.assigneeId
            ? [data.assigneeId]
            : [],
      ),
    ];

    const task = await this.prisma.task.create({
      data: {
        title: data.title,
        description: data.description,
        status: data.status,
        priority: data.priority,
        dueDate: data.dueDate,
        position: data.position,
        projectId: data.projectId,
        creatorId: data.creatorId,
        assigneeId: uniqueAssignees[0] ?? null,
        ...(uniqueAssignees.length > 0 && {
          assignees: {
            create: uniqueAssignees.map((userId) => ({ userId })),
          },
        }),
        ...(data.labelIds &&
          data.labelIds.length > 0 && {
            labels: {
              create: data.labelIds.map((labelId) => ({ labelId })),
            },
          }),
      },
      include: TASK_INCLUDE,
    });

    return mapTask(task);
  }

  /**
   * Retrieves all tasks in a project, with optional filters for status, priority, assignee, label, and search.
   */
  async findAllByProject(
    projectId: string,
    filters?: {
      status?: TaskStatus;
      priority?: TaskPriority;
      assigneeId?: string;
      labelId?: string;
      search?: string;
    },
  ) {
    const trimmedSearch = filters?.search?.trim();

    const tasks = await this.prisma.task.findMany({
      where: {
        projectId,
        ...(filters?.status && { status: filters.status }),
        ...(filters?.priority && { priority: filters.priority }),
        ...(filters?.assigneeId && {
          OR: [
            { assigneeId: filters.assigneeId },
            { assignees: { some: { userId: filters.assigneeId } } },
          ],
        }),
        ...(filters?.labelId && {
          labels: { some: { labelId: filters.labelId } },
        }),
        ...(trimmedSearch && {
          OR: [
            { title: { contains: trimmedSearch, mode: 'insensitive' } },
            { description: { contains: trimmedSearch, mode: 'insensitive' } },
          ],
        }),
      },
      include: TASK_INCLUDE,
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
    });

    return tasks.map(mapTask);
  }

  /**
   * Retrieves a single task by its unique ID.
   */
  async findById(id: string) {
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: TASK_INCLUDE,
    });

    return task ? mapTask(task) : null;
  }

  /**
   * Replaces all assigned users on a task atomically and syncs primary assigneeId.
   */
  async replaceTaskAssignees(taskId: string, assigneeIds: string[]) {
    const uniqueIds = [...new Set(assigneeIds)];

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.taskAssignee.deleteMany({ where: { taskId } });
      if (uniqueIds.length > 0) {
        await tx.taskAssignee.createMany({
          data: uniqueIds.map((userId) => ({ taskId, userId })),
          skipDuplicates: true,
        });
      }
      return tx.task.update({
        where: { id: taskId },
        data: { assigneeId: uniqueIds[0] ?? null },
        include: TASK_INCLUDE,
      });
    });

    return mapTask(updated);
  }

  /**
   * Updates an existing task and optionally replaces its assigned labels atomically.
   */
  async updateTaskWithLabels(
    id: string,
    data: Prisma.TaskUncheckedUpdateInput,
    labelIds?: string[],
  ) {
    if (labelIds === undefined) {
      const updated = await this.prisma.task.update({
        where: { id },
        data,
        include: TASK_INCLUDE,
      });
      return mapTask(updated);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.taskLabel.deleteMany({ where: { taskId: id } });

      if (labelIds.length > 0) {
        await tx.taskLabel.createMany({
          data: labelIds.map((labelId) => ({ taskId: id, labelId })),
        });
      }

      return tx.task.update({
        where: { id },
        data,
        include: TASK_INCLUDE,
      });
    });

    return mapTask(updated);
  }

  /**
   * Deletes a task by ID.
   */
  async delete(id: string) {
    return this.prisma.task.delete({
      where: { id },
    });
  }

  /**
   * Returns the highest subtask position for a task (or 0 if none exist).
   */
  async getMaxSubtaskPosition(taskId: string): Promise<number> {
    const result = await this.prisma.subtask.aggregate({
      where: { taskId },
      _max: { position: true },
    });

    return result._max.position ?? 0;
  }

  /**
   * Creates a subtask on a task.
   */
  async createSubtask(data: {
    taskId: string;
    title: string;
    position: number;
  }) {
    return this.prisma.subtask.create({
      data,
    });
  }

  /**
   * Finds a subtask by ID.
   */
  async findSubtaskById(id: string) {
    return this.prisma.subtask.findUnique({
      where: { id },
    });
  }

  /**
   * Updates a subtask's title or completion flag.
   */
  async updateSubtask(
    id: string,
    data: { title?: string; completed?: boolean },
  ) {
    return this.prisma.subtask.update({
      where: { id },
      data,
    });
  }

  /**
   * Deletes a subtask by ID.
   */
  async deleteSubtask(id: string) {
    return this.prisma.subtask.delete({
      where: { id },
    });
  }

  /**
   * Lists comments on a task in chronological order.
   */
  async findCommentsByTask(taskId: string) {
    return this.prisma.taskComment.findMany({
      where: { taskId },
      include: {
        author: { select: TASK_USER_SELECT },
        attachments: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Creates a comment on a task, optionally with nested attachments atomically.
   */
  async createComment(data: {
    taskId: string;
    authorId: string;
    content: string;
    attachments?: Array<{
      fileName: string;
      mimeType: string;
      size: number;
      storageKey: string;
    }>;
  }) {
    const { taskId, authorId, content, attachments } = data;
    return this.prisma.taskComment.create({
      data: {
        taskId,
        authorId,
        content,
        ...(attachments && attachments.length > 0
          ? {
              attachments: {
                create: attachments.map((att) => ({
                  fileName: att.fileName,
                  mimeType: att.mimeType,
                  size: att.size,
                  storageKey: att.storageKey,
                  taskId,
                  uploaderId: authorId,
                })),
              },
            }
          : {}),
      },
      include: {
        author: { select: TASK_USER_SELECT },
        attachments: { orderBy: { createdAt: 'asc' } },
      },
    });
  }

  /**
   * Finds a comment by ID.
   */
  async findCommentById(id: string) {
    return this.prisma.taskComment.findUnique({
      where: { id },
      include: {
        author: { select: TASK_USER_SELECT },
        attachments: { orderBy: { createdAt: 'asc' } },
      },
    });
  }

  /**
   * Updates a comment's content.
   */
  async updateComment(id: string, content: string) {
    return this.prisma.taskComment.update({
      where: { id },
      data: { content },
      include: {
        author: { select: TASK_USER_SELECT },
        attachments: { orderBy: { createdAt: 'asc' } },
      },
    });
  }

  /**
   * Deletes a comment by ID.
   */
  async deleteComment(id: string) {
    return this.prisma.taskComment.delete({
      where: { id },
    });
  }

  /**
   * Creates an audit activity record for a task.
   */
  async createActivity(data: {
    action: TaskActivityAction;
    details: string;
    taskId: string;
    projectId: string;
    actorId: string;
  }) {
    return this.prisma.taskActivity.create({
      data,
    });
  }

  /**
   * Lists the latest activity entries for a task.
   */
  async findActivitiesByTask(taskId: string, limit = 10, skip = 0) {
    return this.prisma.taskActivity.findMany({
      where: { taskId },
      include: { actor: { select: TASK_USER_SELECT } },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    });
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { TasksRepository, type MappedTask } from './tasks.repository.js';
import { ProjectsRepository } from '../projects/projects.repository.js';
import { CreateTaskDto } from './dto/create-task.dto.js';
import { UpdateTaskDto } from './dto/update-task.dto.js';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto.js';
import { CreateSubtaskDto } from './dto/create-subtask.dto.js';
import { UpdateSubtaskDto } from './dto/update-subtask.dto.js';
import { CreateCommentDto } from './dto/create-comment.dto.js';
import { UpdateCommentDto } from './dto/update-comment.dto.js';
import {
  MAX_ATTACHMENT_SIZE_BYTES,
  PresignCommentAttachmentDto,
} from './dto/presign-comment-attachment.dto.js';
import {
  NotificationType,
  ProjectRole,
  TaskActivityAction,
} from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { StorageService } from '../storage/storage.service.js';

const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

@Injectable()
export class TasksService {
  constructor(
    private readonly tasksRepository: TasksRepository,
    private readonly projectsRepository: ProjectsRepository,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly realtimeService?: RealtimeService,
    @Optional() private readonly storageService?: StorageService,
  ) { }

  /**
   * Ensures an assignee user actually belongs to the project before assigning them a task.
   */
  private async validateAssigneeMembership(
    projectId: string,
    assigneeId: string,
  ): Promise<void> {
    const member = await this.projectsRepository.findMember(
      projectId,
      assigneeId,
    );

    if (!member) {
      throw new BadRequestException(
        'Assignee must be a member of this project',
      );
    }
  }

  /**
   * Resolves effective assignee user IDs from assigneeIds/groupIds or legacy assigneeId,
   * validating that every referenced user belongs to the project.
   */
  private async resolveAssigneeIds(
    projectId: string,
    dto: {
      assigneeId?: string | null;
      assigneeIds?: string[];
      groupIds?: string[];
    },
  ): Promise<string[] | undefined> {
    if (dto.assigneeIds !== undefined || dto.groupIds !== undefined) {
      let groupMemberIds: string[] = [];
      if (dto.groupIds && dto.groupIds.length > 0) {
        const uniqueGroupIds = [...new Set(dto.groupIds)];
        groupMemberIds = await this.tasksRepository.findGroupMemberIds(
          projectId,
          uniqueGroupIds,
        );
      }

      const merged = [
        ...new Set([...(dto.assigneeIds ?? []), ...groupMemberIds]),
      ];

      for (const userId of merged) {
        await this.validateAssigneeMembership(projectId, userId);
      }

      return merged;
    }

    if (dto.assigneeId !== undefined) {
      if (dto.assigneeId === null) {
        return [];
      }
      await this.validateAssigneeMembership(projectId, dto.assigneeId);
      return [dto.assigneeId];
    }

    return undefined;
  }

  /**
   * Extracts normalized assignee user IDs from a mapped task.
   */
  private getTaskAssigneeIds(task: {
    assigneeId: string | null;
    assignees?: Array<{ id: string }>;
  }): string[] {
    if (task.assignees && task.assignees.length > 0) {
      return task.assignees.map((a) => a.id);
    }
    return task.assigneeId ? [task.assigneeId] : [];
  }

  /**
   * Validates that all provided label IDs belong to the target project and deduplicates them.
   */
  private async validateLabelsBelongToProject(
    projectId: string,
    labelIds: string[],
  ): Promise<string[]> {
    const uniqueIds = [...new Set(labelIds)];
    if (uniqueIds.length === 0) {
      return [];
    }

    const labels = await this.tasksRepository.findProjectLabelsByIds(
      projectId,
      uniqueIds,
    );

    if (labels.length !== uniqueIds.length) {
      throw new BadRequestException(
        'One or more labels do not belong to this project',
      );
    }

    return uniqueIds;
  }

  /**
   * Records activity log entries for meaningful task updates (skips position-only reorders).
   */
  private async recordUpdateActivities(
    existing: MappedTask,
    updated: MappedTask,
    actorId: string,
    dto: UpdateTaskDto,
    trimmedTitle: string | undefined,
    uniqueLabelIds: string[] | undefined,
    resolvedAssignees: string[] | undefined,
  ): Promise<void> {
    const entries: Array<{ action: TaskActivityAction; details: string }> = [];

    if (dto.status !== undefined && dto.status !== existing.status) {
      entries.push({
        action: TaskActivityAction.STATUS_CHANGED,
        details: `Changed status from ${existing.status} to ${updated.status}`,
      });
    }

    if (dto.priority !== undefined && dto.priority !== existing.priority) {
      entries.push({
        action: TaskActivityAction.PRIORITY_CHANGED,
        details: `Changed priority from ${existing.priority} to ${updated.priority}`,
      });
    }

    if (resolvedAssignees !== undefined) {
      const prevIds = [...this.getTaskAssigneeIds(existing)].sort();
      const nextIds = [...resolvedAssignees].sort();
      const assigneesChanged =
        prevIds.length !== nextIds.length ||
        prevIds.some((id, index) => id !== nextIds[index]);

      if (assigneesChanged) {
        const updatedAssignees =
          updated.assignees && updated.assignees.length > 0
            ? updated.assignees
            : updated.assignee
              ? [updated.assignee]
              : [];

        entries.push({
          action: TaskActivityAction.ASSIGNEE_CHANGED,
          details:
            updatedAssignees.length === 0
              ? 'Unassigned task'
              : updatedAssignees.length === 1
                ? `Assigned task to ${updatedAssignees[0].name}`
                : `Assigned task to ${updatedAssignees.map((a) => a.name).join(', ')}`,
        });
      }
    }

    if (uniqueLabelIds !== undefined) {
      const prevIds = (existing.labels ?? []).map((l) => l.id).sort();
      const nextIds = [...uniqueLabelIds].sort();
      const labelsChanged =
        prevIds.length !== nextIds.length ||
        prevIds.some((id, index) => id !== nextIds[index]);

      if (labelsChanged) {
        entries.push({
          action: TaskActivityAction.LABELS_CHANGED,
          details: 'Updated labels',
        });
      }
    }

    const updatedFields: string[] = [];
    if (trimmedTitle !== undefined && trimmedTitle !== existing.title) {
      updatedFields.push('title');
    }
    if (dto.description !== undefined) {
      const nextDescription =
        dto.description === null ? null : dto.description.trim();
      if (nextDescription !== existing.description) {
        updatedFields.push('description');
      }
    }
    if (dto.dueDate !== undefined) {
      const nextDueTime =
        dto.dueDate === null ? null : new Date(dto.dueDate).getTime();
      const prevDueTime = existing.dueDate
        ? new Date(existing.dueDate).getTime()
        : null;
      if (nextDueTime !== prevDueTime) {
        updatedFields.push('due date');
      }
    }

    if (updatedFields.length > 0) {
      entries.push({
        action: TaskActivityAction.UPDATED,
        details: `Updated ${updatedFields.join(', ')}`,
      });
    }

    for (const entry of entries) {
      await this.tasksRepository.createActivity({
        taskId: updated.id,
        projectId: updated.projectId,
        actorId,
        action: entry.action,
        details: entry.details,
      });
    }
  }

  /**
   * Creates a new task inside the given project.
   */
  async create(projectId: string, creatorId: string, dto: CreateTaskDto) {
    const title = dto.title.trim();
    if (!title) {
      throw new BadRequestException('Task title cannot be empty');
    }

    const resolvedAssignees = await this.resolveAssigneeIds(projectId, dto);
    const assigneeIds = resolvedAssignees ?? [];

    const labelIds =
      dto.labelIds !== undefined
        ? await this.validateLabelsBelongToProject(projectId, dto.labelIds)
        : undefined;

    const position =
      dto.position ??
      (await this.tasksRepository.getMaxPosition(projectId)) + 1000;

    const created = await this.tasksRepository.createTaskWithRelations({
      title,
      description: dto.description?.trim(),
      status: dto.status,
      priority: dto.priority,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      position,
      projectId,
      creatorId,
      assigneeId: assigneeIds[0] ?? null,
      assigneeIds,
      labelIds,
    });

    await this.tasksRepository.createActivity({
      action: TaskActivityAction.CREATED,
      details: `Created task "${created.title}"`,
      taskId: created.id,
      projectId,
      actorId: creatorId,
    });

    const createdAssigneeIds = this.getTaskAssigneeIds(created);
    const notifyIds =
      createdAssigneeIds.length > 0 ? createdAssigneeIds : assigneeIds;

    for (const assigneeUserId of notifyIds) {
      if (assigneeUserId !== creatorId) {
        await this.notificationsService?.notifyUser({
          userId: assigneeUserId,
          type: NotificationType.TASK_ASSIGNED,
          message: `You were assigned to task "${created.title}"`,
          projectId,
          taskId: created.id,
        });
      }
    }

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'task.created',
      taskId: created.id,
      actorId: creatorId,
      payload: created,
    });

    return created;
  }

  /**
   * Lists tasks in a project, optionally filtered by status, priority, assignee, label, or search.
   */
  async findAll(projectId: string, query: ListTasksQueryDto) {
    return this.tasksRepository.findAllByProject(projectId, query);
  }

  /**
   * Finds a single task and ensures it belongs to the specified project.
   */
  async findOne(projectId: string, taskId: string) {
    const task = await this.tasksRepository.findById(taskId);

    if (!task || task.projectId !== projectId) {
      throw new NotFoundException('Task not found in this project');
    }

    return task;
  }

  /**
   * Updates an existing task after checking project ownership, assignee membership, and labels.
   */
  async update(
    projectId: string,
    taskId: string,
    actorId: string,
    dto: UpdateTaskDto,
  ) {
    const existing = await this.findOne(projectId, taskId);

    let trimmedTitle: string | undefined;
    if (dto.title !== undefined) {
      trimmedTitle = dto.title.trim();
      if (!trimmedTitle) {
        throw new BadRequestException('Task title cannot be empty');
      }
    }

    const resolvedAssignees = await this.resolveAssigneeIds(projectId, dto);

    const uniqueLabelIds =
      dto.labelIds !== undefined
        ? await this.validateLabelsBelongToProject(projectId, dto.labelIds)
        : undefined;

    const prevAssigneeIds = new Set(this.getTaskAssigneeIds(existing));

    const updatedBase = await this.tasksRepository.updateTaskWithLabels(
      taskId,
      {
        ...(trimmedTitle !== undefined && { title: trimmedTitle }),
        ...(dto.description !== undefined && {
          description:
            dto.description === null ? null : dto.description.trim(),
        }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.priority !== undefined && { priority: dto.priority }),
        ...(dto.dueDate !== undefined && {
          dueDate: dto.dueDate === null ? null : new Date(dto.dueDate),
        }),
        ...(resolvedAssignees !== undefined && {
          assigneeId: resolvedAssignees[0] ?? null,
        }),
        ...(dto.position !== undefined && { position: dto.position }),
      },
      uniqueLabelIds,
    );

    const updated =
      resolvedAssignees !== undefined
        ? await this.tasksRepository.replaceTaskAssignees(
            taskId,
            resolvedAssignees,
          )
        : updatedBase;

    await this.recordUpdateActivities(
      existing,
      updated,
      actorId,
      dto,
      trimmedTitle,
      uniqueLabelIds,
      resolvedAssignees,
    );

    if (resolvedAssignees !== undefined) {
      for (const assigneeUserId of resolvedAssignees) {
        if (!prevAssigneeIds.has(assigneeUserId) && assigneeUserId !== actorId) {
          await this.notificationsService?.notifyUser({
            userId: assigneeUserId,
            type: NotificationType.TASK_ASSIGNED,
            message: `You were assigned to task "${updated.title}"`,
            projectId,
            taskId: updated.id,
          });
        }
      }
    }

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'task.updated',
      taskId: updated.id,
      actorId,
      payload: updated,
    });

    return updated;
  }

  /**
   * Deletes a task belonging to the project.
   */
  async delete(projectId: string, taskId: string, actorId?: string) {
    await this.findOne(projectId, taskId);
    await this.tasksRepository.delete(taskId);

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'task.deleted',
      taskId,
      actorId,
      payload: { id: taskId, projectId },
    });

    return { message: 'Task deleted successfully' };
  }

  /**
   * Creates a subtask at the end of a task's checklist.
   */
  async createSubtask(
    projectId: string,
    taskId: string,
    actorId: string,
    dto: CreateSubtaskDto,
  ) {
    await this.findOne(projectId, taskId);

    const title = dto.title.trim();
    if (!title) {
      throw new BadRequestException('Subtask title cannot be empty');
    }

    const maxPos = await this.tasksRepository.getMaxSubtaskPosition(taskId);
    const subtask = await this.tasksRepository.createSubtask({
      taskId,
      title,
      position: maxPos + 1000,
    });

    await this.tasksRepository.createActivity({
      action: TaskActivityAction.SUBTASK_ADDED,
      details: `Added subtask "${subtask.title}"`,
      taskId,
      projectId,
      actorId,
    });

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'subtask.changed',
      taskId,
      actorId,
      payload: { action: 'created', subtask },
    });

    return subtask;
  }

  /**
   * Updates a subtask's title or completion status.
   */
  async updateSubtask(
    projectId: string,
    taskId: string,
    subtaskId: string,
    actorId: string,
    dto: UpdateSubtaskDto,
  ) {
    await this.findOne(projectId, taskId);

    const existing = await this.tasksRepository.findSubtaskById(subtaskId);
    if (!existing || existing.taskId !== taskId) {
      throw new NotFoundException('Subtask not found on this task');
    }

    let trimmedTitle: string | undefined;
    if (dto.title !== undefined) {
      trimmedTitle = dto.title.trim();
      if (!trimmedTitle) {
        throw new BadRequestException('Subtask title cannot be empty');
      }
    }

    const updated = await this.tasksRepository.updateSubtask(subtaskId, {
      ...(trimmedTitle !== undefined && { title: trimmedTitle }),
      ...(dto.completed !== undefined && { completed: dto.completed }),
    });

    if (
      dto.completed !== undefined &&
      dto.completed !== existing.completed
    ) {
      await this.tasksRepository.createActivity({
        action: TaskActivityAction.SUBTASK_TOGGLED,
        details: `${updated.completed ? 'Completed' : 'Reopened'} subtask "${updated.title}"`,
        taskId,
        projectId,
        actorId,
      });
    }

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'subtask.changed',
      taskId,
      actorId,
      payload: { action: 'updated', subtask: updated },
    });

    return updated;
  }

  /**
   * Deletes a subtask belonging to the specified task and project.
   */
  async deleteSubtask(
    projectId: string,
    taskId: string,
    subtaskId: string,
    actorId: string,
  ) {
    await this.findOne(projectId, taskId);

    const existing = await this.tasksRepository.findSubtaskById(subtaskId);
    if (!existing || existing.taskId !== taskId) {
      throw new NotFoundException('Subtask not found on this task');
    }

    await this.tasksRepository.deleteSubtask(subtaskId);

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'subtask.changed',
      taskId,
      actorId,
      payload: { action: 'deleted', subtaskId },
    });

    return { message: 'Subtask deleted successfully' };
  }

  private validateAttachmentMeta(mimeType: string, size: number): void {
    if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(mimeType)) {
      throw new BadRequestException(
        `Unsupported attachment MIME type: ${mimeType}`,
      );
    }
    if (size < 1 || size > MAX_ATTACHMENT_SIZE_BYTES) {
      throw new BadRequestException(
        `Attachment size must be between 1 byte and ${MAX_ATTACHMENT_SIZE_BYTES} bytes`,
      );
    }
  }

  private async hydrateCommentAttachments<
    T extends {
      attachments?: Array<{
        id: string;
        fileName: string;
        mimeType: string;
        size: number;
        storageKey: string;
        createdAt: Date;
      }>;
    },
  >(comment: T) {
    if (!comment.attachments) {
      return comment;
    }

    const attachments = await Promise.all(
      comment.attachments.map(async (att) => ({
        id: att.id,
        fileName: att.fileName,
        mimeType: att.mimeType,
        size: att.size,
        storageKey: att.storageKey,
        url:
          (await this.storageService?.createPresignedDownloadUrl(
            att.storageKey,
            att.fileName,
            att.mimeType,
          )) ?? null,
        createdAt: att.createdAt,
      })),
    );

    return {
      ...comment,
      attachments,
    };
  }

  /**
   * Generates a presigned upload URL for a task comment attachment.
   */
  async presignCommentAttachment(
    projectId: string,
    taskId: string,
    dto: PresignCommentAttachmentDto,
  ) {
    await this.findOne(projectId, taskId);
    this.validateAttachmentMeta(dto.mimeType, dto.size);

    if (!this.storageService) {
      throw new ServiceUnavailableException('S3 storage is not configured');
    }

    const safeName = dto.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `projects/${projectId}/tasks/${taskId}/comments/${randomUUID()}-${safeName}`;

    return this.storageService.createPresignedUploadUrl({
      key,
      contentType: dto.mimeType,
    });
  }

  /**
   * Lists comments on a task in chronological order.
   */
  async findComments(projectId: string, taskId: string) {
    await this.findOne(projectId, taskId);
    const comments = await this.tasksRepository.findCommentsByTask(taskId);
    return Promise.all(
      comments.map((comment) => this.hydrateCommentAttachments(comment)),
    );
  }

  /**
   * Creates a comment on a task, logs activity, and notifies relevant task participants.
   */
  async createComment(
    projectId: string,
    taskId: string,
    authorId: string,
    dto: CreateCommentDto,
  ) {
    const task = await this.findOne(projectId, taskId);

    const content = (dto.content ?? '').trim();
    const attachments = dto.attachments ?? [];

    if (!content && attachments.length === 0) {
      throw new BadRequestException(
        'Comment must contain text or at least one attachment',
      );
    }

    const expectedPrefix = `projects/${projectId}/tasks/${taskId}/comments/`;
    for (const att of attachments) {
      this.validateAttachmentMeta(att.mimeType, att.size);
      if (!att.storageKey.startsWith(expectedPrefix)) {
        throw new BadRequestException('Invalid attachment storage key');
      }
      if (this.storageService?.isConfigured()) {
        const stored = await this.storageService.getObjectMetadata(
          att.storageKey,
        );
        if (!stored) {
          throw new BadRequestException(
            `Uploaded attachment not found in storage: ${att.fileName}`,
          );
        }
        // The declared size was range-checked above, so matching it also enforces the limit.
        if (stored.size !== att.size) {
          throw new BadRequestException(
            `Uploaded attachment size does not match: ${att.fileName}`,
          );
        }
        if (stored.contentType !== att.mimeType) {
          throw new BadRequestException(
            `Uploaded attachment type does not match: ${att.fileName}`,
          );
        }
      }
    }

    const rawComment = await this.tasksRepository.createComment({
      taskId,
      authorId,
      content,
      ...(attachments.length > 0 ? { attachments } : {}),
    });

    const comment = await this.hydrateCommentAttachments(rawComment);

    await this.tasksRepository.createActivity({
      action: TaskActivityAction.COMMENT_ADDED,
      details: 'Added a comment',
      taskId,
      projectId,
      actorId: authorId,
    });

    const recipientIds = [
      ...new Set(
        [task.creatorId, task.assigneeId].filter(
          (id): id is string => Boolean(id) && id !== authorId,
        ),
      ),
    ];

    for (const recipientId of recipientIds) {
      await this.notificationsService?.notifyUser({
        userId: recipientId,
        type: NotificationType.TASK_COMMENTED,
        message: `New comment on task "${task.title}"`,
        projectId,
        taskId,
      });
    }

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'comment.changed',
      taskId,
      actorId: authorId,
      payload: { action: 'created', comment },
    });

    return comment;
  }

  /**
   * Updates a comment if the requesting user is the comment author.
   */
  async updateComment(
    projectId: string,
    taskId: string,
    commentId: string,
    actorId: string,
    dto: UpdateCommentDto,
  ) {
    await this.findOne(projectId, taskId);

    const existing = await this.tasksRepository.findCommentById(commentId);
    if (!existing || existing.taskId !== taskId) {
      throw new NotFoundException('Comment not found on this task');
    }

    if (existing.authorId !== actorId) {
      throw new ForbiddenException('You can only edit your own comments');
    }

    const content = dto.content.trim();
    if (!content) {
      throw new BadRequestException('Comment content cannot be empty');
    }

    const rawUpdated = await this.tasksRepository.updateComment(
      commentId,
      content,
    );
    const updated = await this.hydrateCommentAttachments(rawUpdated);

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'comment.changed',
      taskId,
      actorId,
      payload: { action: 'updated', comment: updated },
    });

    return updated;
  }

  /**
   * Deletes a comment if the user is its author or holds OWNER/ADMIN role in the project.
   */
  async deleteComment(
    projectId: string,
    taskId: string,
    commentId: string,
    actorId: string,
    memberRole: ProjectRole,
  ) {
    await this.findOne(projectId, taskId);

    const existing = await this.tasksRepository.findCommentById(commentId);
    if (!existing || existing.taskId !== taskId) {
      throw new NotFoundException('Comment not found on this task');
    }

    const isAuthor = existing.authorId === actorId;
    const isModerator =
      memberRole === ProjectRole.OWNER || memberRole === ProjectRole.ADMIN;

    if (!isAuthor && !isModerator) {
      throw new ForbiddenException(
        'You do not have permission to delete this comment',
      );
    }

    const attachmentsToDelete: Array<{ storageKey: string }> = Array.isArray(
      existing.attachments,
    )
      ? existing.attachments
      : [];

    await this.tasksRepository.deleteComment(commentId);

    if (attachmentsToDelete.length > 0 && this.storageService) {
      await Promise.all(
        attachmentsToDelete.map((att) =>
          this.storageService!.deleteObject(att.storageKey),
        ),
      );
    }

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'comment.changed',
      taskId,
      actorId,
      payload: { action: 'deleted', commentId },
    });

    return { message: 'Comment deleted successfully' };
  }

  /**
   * Lists paginated activity entries for a task (10 by default).
   */
  async findActivities(
    projectId: string,
    taskId: string,
    skip = 0,
    take = 10,
  ) {
    await this.findOne(projectId, taskId);
    return this.tasksRepository.findActivitiesByTask(taskId, take, skip);
  }
}

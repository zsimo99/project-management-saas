import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TasksService } from './tasks.service.js';
import { TasksRepository } from './tasks.repository.js';
import { ProjectsRepository } from '../projects/projects.repository.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { StorageService } from '../storage/storage.service.js';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  NotificationType,
  ProjectRole,
  TaskActivityAction,
  TaskPriority,
  TaskStatus,
} from '../generated/prisma/client.js';

describe('TasksService', () => {
  let service: TasksService;
  let getMaxPositionMock: ReturnType<typeof vi.fn>;
  let findProjectLabelsByIdsMock: ReturnType<typeof vi.fn>;
  let findGroupMemberIdsMock: ReturnType<typeof vi.fn>;
  let createTaskWithRelationsMock: ReturnType<typeof vi.fn>;
  let findAllByProjectMock: ReturnType<typeof vi.fn>;
  let findByIdMock: ReturnType<typeof vi.fn>;
  let updateTaskWithLabelsMock: ReturnType<typeof vi.fn>;
  let replaceTaskAssigneesMock: ReturnType<typeof vi.fn>;
  let deleteMock: ReturnType<typeof vi.fn>;
  let getMaxSubtaskPositionMock: ReturnType<typeof vi.fn>;
  let createSubtaskMock: ReturnType<typeof vi.fn>;
  let findSubtaskByIdMock: ReturnType<typeof vi.fn>;
  let updateSubtaskMock: ReturnType<typeof vi.fn>;
  let deleteSubtaskMock: ReturnType<typeof vi.fn>;
  let findCommentsByTaskMock: ReturnType<typeof vi.fn>;
  let createCommentMock: ReturnType<typeof vi.fn>;
  let findCommentByIdMock: ReturnType<typeof vi.fn>;
  let updateCommentMock: ReturnType<typeof vi.fn>;
  let deleteCommentMock: ReturnType<typeof vi.fn>;
  let createActivityMock: ReturnType<typeof vi.fn>;
  let findActivitiesByTaskMock: ReturnType<typeof vi.fn>;

  let findMemberMock: ReturnType<typeof vi.fn>;
  let notifyUserMock: ReturnType<typeof vi.fn>;
  let emitProjectEventMock: ReturnType<typeof vi.fn>;
  let isConfiguredMock: ReturnType<typeof vi.fn>;
  let createPresignedUploadUrlMock: ReturnType<typeof vi.fn>;
  let createPresignedDownloadUrlMock: ReturnType<typeof vi.fn>;
  let getObjectMetadataMock: ReturnType<typeof vi.fn>;
  let deleteObjectMock: ReturnType<typeof vi.fn>;

  const mockTask = {
    id: 'task-1',
    title: 'Design API',
    description: 'Create endpoints for tasks',
    status: TaskStatus.TODO,
    priority: TaskPriority.HIGH,
    dueDate: null,
    position: 1000,
    projectId: 'proj-1',
    creatorId: 'user-1',
    assigneeId: null as string | null,
    creator: { id: 'user-1', name: 'Alice', email: 'alice@example.com' },
    assignee: null as { id: string; name: string; email: string } | null,
    assignees: [] as Array<{ id: string; name: string; email: string }>,
    subtasks: [],
    labels: [] as Array<{
      id: string;
      name: string;
      color: string;
      projectId: string;
      createdAt: Date;
    }>,
    commentCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    getMaxPositionMock = vi.fn().mockResolvedValue(0);
    findProjectLabelsByIdsMock = vi.fn().mockResolvedValue([]);
    findGroupMemberIdsMock = vi.fn().mockResolvedValue([]);
    createTaskWithRelationsMock = vi.fn();
    findAllByProjectMock = vi.fn();
    findByIdMock = vi.fn();
    updateTaskWithLabelsMock = vi.fn();
    replaceTaskAssigneesMock = vi.fn();
    deleteMock = vi.fn();
    getMaxSubtaskPositionMock = vi.fn().mockResolvedValue(0);
    createSubtaskMock = vi.fn();
    findSubtaskByIdMock = vi.fn();
    updateSubtaskMock = vi.fn();
    deleteSubtaskMock = vi.fn();
    findCommentsByTaskMock = vi.fn();
    createCommentMock = vi.fn();
    findCommentByIdMock = vi.fn();
    updateCommentMock = vi.fn();
    deleteCommentMock = vi.fn();
    createActivityMock = vi.fn().mockResolvedValue({});
    findActivitiesByTaskMock = vi.fn();

    findMemberMock = vi.fn();
    notifyUserMock = vi.fn().mockResolvedValue({});
    emitProjectEventMock = vi.fn();
    isConfiguredMock = vi.fn().mockReturnValue(true);
    createPresignedUploadUrlMock = vi.fn();
    createPresignedDownloadUrlMock = vi.fn().mockResolvedValue('https://s3.local/download');
    getObjectMetadataMock = vi
      .fn()
      .mockResolvedValue({ size: 100, contentType: 'image/png' });
    deleteObjectMock = vi.fn().mockResolvedValue(undefined);

    const tasksRepository = {
      getMaxPosition: getMaxPositionMock,
      findProjectLabelsByIds: findProjectLabelsByIdsMock,
      findGroupMemberIds: findGroupMemberIdsMock,
      createTaskWithRelations: createTaskWithRelationsMock,
      findAllByProject: findAllByProjectMock,
      findById: findByIdMock,
      updateTaskWithLabels: updateTaskWithLabelsMock,
      replaceTaskAssignees: replaceTaskAssigneesMock,
      delete: deleteMock,
      getMaxSubtaskPosition: getMaxSubtaskPositionMock,
      createSubtask: createSubtaskMock,
      findSubtaskById: findSubtaskByIdMock,
      updateSubtask: updateSubtaskMock,
      deleteSubtask: deleteSubtaskMock,
      findCommentsByTask: findCommentsByTaskMock,
      createComment: createCommentMock,
      findCommentById: findCommentByIdMock,
      updateComment: updateCommentMock,
      deleteComment: deleteCommentMock,
      createActivity: createActivityMock,
      findActivitiesByTask: findActivitiesByTaskMock,
    } as unknown as TasksRepository;

    const projectsRepository = {
      findMember: findMemberMock,
    } as unknown as ProjectsRepository;

    const notificationsService = {
      notifyUser: notifyUserMock,
    } as unknown as NotificationsService;

    const realtimeService = {
      emitProjectEvent: emitProjectEventMock,
    } as unknown as RealtimeService;

    const storageService = {
      isConfigured: isConfiguredMock,
      createPresignedUploadUrl: createPresignedUploadUrlMock,
      createPresignedDownloadUrl: createPresignedDownloadUrlMock,
      getObjectMetadata: getObjectMetadataMock,
      deleteObject: deleteObjectMock,
    } as unknown as StorageService;

    service = new TasksService(
      tasksRepository,
      projectsRepository,
      notificationsService,
      realtimeService,
      storageService,
    );
  });

  describe('create', () => {
    it('should create a task with trimmed title, computed position, activity, and SSE event', async () => {
      getMaxPositionMock.mockResolvedValueOnce(2000);
      createTaskWithRelationsMock.mockResolvedValueOnce({
        ...mockTask,
        position: 3000,
      });

      const result = await service.create('proj-1', 'user-1', {
        title: '  Design API  ',
        description: '  Create endpoints for tasks  ',
        priority: TaskPriority.HIGH,
      });

      expect(createTaskWithRelationsMock).toHaveBeenCalledWith({
        title: 'Design API',
        description: 'Create endpoints for tasks',
        status: undefined,
        priority: TaskPriority.HIGH,
        dueDate: undefined,
        position: 3000,
        projectId: 'proj-1',
        creatorId: 'user-1',
        assigneeId: null,
        assigneeIds: [],
        labelIds: undefined,
      });
      expect(createActivityMock).toHaveBeenCalledWith(
        expect.objectContaining({
          action: TaskActivityAction.CREATED,
          taskId: 'task-1',
          projectId: 'proj-1',
          actorId: 'user-1',
        }),
      );
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({
          type: 'task.created',
          taskId: 'task-1',
          actorId: 'user-1',
        }),
      );
      expect(notifyUserMock).not.toHaveBeenCalled();
      expect(result.position).toBe(3000);
    });

    it('should throw BadRequestException if title is only whitespace', async () => {
      await expect(
        service.create('proj-1', 'user-1', { title: '   ' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if assignee is not a project member', async () => {
      findMemberMock.mockResolvedValueOnce(null);

      await expect(
        service.create('proj-1', 'user-1', {
          title: 'Design API',
          assigneeId: 'outsider-user',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if any labelId does not belong to the project', async () => {
      findProjectLabelsByIdsMock.mockResolvedValueOnce([{ id: 'label-1' }]);

      await expect(
        service.create('proj-1', 'user-1', {
          title: 'Design API',
          labelIds: ['label-1', 'foreign-label'],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should notify assignee when assigning to another project member on creation', async () => {
      findMemberMock.mockResolvedValueOnce({ id: 'mem-1', userId: 'user-2' });
      createTaskWithRelationsMock.mockResolvedValueOnce({
        ...mockTask,
        assigneeId: 'user-2',
      });

      const result = await service.create('proj-1', 'user-1', {
        title: 'Design API',
        assigneeId: 'user-2',
      });

      expect(findMemberMock).toHaveBeenCalledWith('proj-1', 'user-2');
      expect(notifyUserMock).toHaveBeenCalledWith({
        userId: 'user-2',
        type: NotificationType.TASK_ASSIGNED,
        message: 'You were assigned to task "Design API"',
        projectId: 'proj-1',
        taskId: 'task-1',
      });
      expect(result.assigneeId).toBe('user-2');
    });

    it('should merge deduplicated assigneeIds and groupIds on creation and notify non-creator assignees', async () => {
      findGroupMemberIdsMock.mockResolvedValueOnce(['user-2', 'user-3']);
      findMemberMock.mockResolvedValue({ id: 'mem', userId: 'ok' });
      createTaskWithRelationsMock.mockResolvedValueOnce({
        ...mockTask,
        assigneeId: 'user-1',
        assignees: [
          { id: 'user-1', name: 'Alice', email: 'alice@example.com' },
          { id: 'user-2', name: 'Bob', email: 'bob@example.com' },
          { id: 'user-3', name: 'Carol', email: 'carol@example.com' },
        ],
      });

      const result = await service.create('proj-1', 'user-1', {
        title: 'Group Task',
        assigneeIds: ['user-1', 'user-2'],
        groupIds: ['group-1'],
      });

      expect(findGroupMemberIdsMock).toHaveBeenCalledWith('proj-1', ['group-1']);
      expect(createTaskWithRelationsMock).toHaveBeenCalledWith(
        expect.objectContaining({
          assigneeId: 'user-1',
          assigneeIds: ['user-1', 'user-2', 'user-3'],
        }),
      );
      expect(notifyUserMock).toHaveBeenCalledTimes(2);
      expect(notifyUserMock).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-2' }),
      );
      expect(notifyUserMock).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-3' }),
      );
      expect(result.assignees).toHaveLength(3);
    });
  });

  describe('findAll', () => {
    it('should list tasks in project with filters', async () => {
      findAllByProjectMock.mockResolvedValueOnce([mockTask]);

      const result = await service.findAll('proj-1', {
        status: TaskStatus.TODO,
        search: 'api',
      });

      expect(findAllByProjectMock).toHaveBeenCalledWith('proj-1', {
        status: TaskStatus.TODO,
        search: 'api',
      });
      expect(result).toEqual([mockTask]);
    });
  });

  describe('findOne', () => {
    it('should return task when it belongs to the project', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);

      const result = await service.findOne('proj-1', 'task-1');

      expect(result).toEqual(mockTask);
    });

    it('should throw NotFoundException if task does not exist', async () => {
      findByIdMock.mockResolvedValueOnce(null);

      await expect(service.findOne('proj-1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException if task belongs to a different project', async () => {
      findByIdMock.mockResolvedValueOnce({
        ...mockTask,
        projectId: 'other-proj',
      });

      await expect(service.findOne('proj-1', 'task-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('should update task status, unassign assignee with null, and record status/assignee activities', async () => {
      findByIdMock.mockResolvedValueOnce({
        ...mockTask,
        assigneeId: 'user-2',
      });
      const updatedTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        assigneeId: null,
        assignee: null,
        assignees: [],
      };
      updateTaskWithLabelsMock.mockResolvedValueOnce(updatedTask);
      replaceTaskAssigneesMock.mockResolvedValueOnce(updatedTask);

      const result = await service.update('proj-1', 'task-1', 'user-1', {
        status: TaskStatus.IN_PROGRESS,
        assigneeId: null,
      });

      expect(updateTaskWithLabelsMock).toHaveBeenCalledWith(
        'task-1',
        {
          status: TaskStatus.IN_PROGRESS,
          assigneeId: null,
        },
        undefined,
      );
      expect(replaceTaskAssigneesMock).toHaveBeenCalledWith('task-1', []);
      expect(createActivityMock).toHaveBeenCalledWith(
        expect.objectContaining({ action: TaskActivityAction.STATUS_CHANGED }),
      );
      expect(createActivityMock).toHaveBeenCalledWith(
        expect.objectContaining({
          action: TaskActivityAction.ASSIGNEE_CHANGED,
        }),
      );
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({ type: 'task.updated', taskId: 'task-1' }),
      );
      expect(result.status).toBe(TaskStatus.IN_PROGRESS);
    });

    it('should skip activity logging when only position changes during reorder', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);
      updateTaskWithLabelsMock.mockResolvedValueOnce({
        ...mockTask,
        position: 500,
      });

      await service.update('proj-1', 'task-1', 'user-1', { position: 500 });

      expect(createActivityMock).not.toHaveBeenCalled();
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({ type: 'task.updated' }),
      );
    });

    it('should validate assignee membership and labels when updating', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);
      findMemberMock.mockResolvedValueOnce(null);

      await expect(
        service.update('proj-1', 'task-1', 'user-1', {
          assigneeId: 'outsider',
        }),
      ).rejects.toThrow(BadRequestException);

      findByIdMock.mockResolvedValueOnce(mockTask);
      findProjectLabelsByIdsMock.mockResolvedValueOnce([]);

      await expect(
        service.update('proj-1', 'task-1', 'user-1', {
          labelIds: ['foreign-label'],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should notify newly assigned user when assignee changes to another member', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);
      findMemberMock.mockResolvedValueOnce({ id: 'mem-2', userId: 'user-2' });
      const updatedTask = {
        ...mockTask,
        assigneeId: 'user-2',
        assignee: { id: 'user-2', name: 'Bob', email: 'bob@example.com' },
        assignees: [{ id: 'user-2', name: 'Bob', email: 'bob@example.com' }],
      };
      updateTaskWithLabelsMock.mockResolvedValueOnce(updatedTask);
      replaceTaskAssigneesMock.mockResolvedValueOnce(updatedTask);

      await service.update('proj-1', 'task-1', 'user-1', {
        assigneeId: 'user-2',
      });

      expect(notifyUserMock).toHaveBeenCalledWith({
        userId: 'user-2',
        type: NotificationType.TASK_ASSIGNED,
        message: 'You were assigned to task "Design API"',
        projectId: 'proj-1',
        taskId: 'task-1',
      });
    });

    it('should notify only newly added assignees when updating assigneeIds', async () => {
      findByIdMock.mockResolvedValueOnce({
        ...mockTask,
        assigneeId: 'user-2',
        assignees: [{ id: 'user-2', name: 'Bob', email: 'bob@example.com' }],
      });
      findMemberMock.mockResolvedValue({ id: 'mem', userId: 'ok' });
      const updatedTask = {
        ...mockTask,
        assigneeId: 'user-2',
        assignees: [
          { id: 'user-2', name: 'Bob', email: 'bob@example.com' },
          { id: 'user-3', name: 'Carol', email: 'carol@example.com' },
        ],
      };
      updateTaskWithLabelsMock.mockResolvedValueOnce(updatedTask);
      replaceTaskAssigneesMock.mockResolvedValueOnce(updatedTask);

      await service.update('proj-1', 'task-1', 'user-1', {
        assigneeIds: ['user-2', 'user-3'],
      });

      expect(replaceTaskAssigneesMock).toHaveBeenCalledWith('task-1', [
        'user-2',
        'user-3',
      ]);
      expect(notifyUserMock).toHaveBeenCalledTimes(1);
      expect(notifyUserMock).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-3' }),
      );
      expect(createActivityMock).toHaveBeenCalledWith(
        expect.objectContaining({
          action: TaskActivityAction.ASSIGNEE_CHANGED,
          details: 'Assigned task to Bob, Carol',
        }),
      );
    });
  });

  describe('delete', () => {
    it('should delete task belonging to the project and emit task.deleted', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);
      deleteMock.mockResolvedValueOnce(mockTask);

      const result = await service.delete('proj-1', 'task-1', 'user-1');

      expect(deleteMock).toHaveBeenCalledWith('task-1');
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({
          type: 'task.deleted',
          taskId: 'task-1',
          actorId: 'user-1',
        }),
      );
      expect(result).toEqual({ message: 'Task deleted successfully' });
    });
  });

  describe('subtasks', () => {
    const mockSubtask = {
      id: 'sub-1',
      title: 'Write unit tests',
      completed: false,
      position: 1000,
      taskId: 'task-1',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('should create a subtask at the end, log SUBTASK_ADDED, and emit SSE', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);
      getMaxSubtaskPositionMock.mockResolvedValueOnce(1000);
      createSubtaskMock.mockResolvedValueOnce({
        ...mockSubtask,
        position: 2000,
      });

      const result = await service.createSubtask('proj-1', 'task-1', 'user-1', {
        title: '  Write unit tests  ',
      });

      expect(createSubtaskMock).toHaveBeenCalledWith({
        taskId: 'task-1',
        title: 'Write unit tests',
        position: 2000,
      });
      expect(createActivityMock).toHaveBeenCalledWith(
        expect.objectContaining({ action: TaskActivityAction.SUBTASK_ADDED }),
      );
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({
          type: 'subtask.changed',
          taskId: 'task-1',
        }),
      );
      expect(result.position).toBe(2000);
    });

    it('should toggle subtask completion, log SUBTASK_TOGGLED, and throw NotFoundException for wrong task', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);
      findSubtaskByIdMock.mockResolvedValueOnce({
        ...mockSubtask,
        taskId: 'other-task',
      });

      await expect(
        service.updateSubtask('proj-1', 'task-1', 'sub-1', 'user-1', {
          completed: true,
        }),
      ).rejects.toThrow(NotFoundException);

      findByIdMock.mockResolvedValueOnce(mockTask);
      findSubtaskByIdMock.mockResolvedValueOnce(mockSubtask);
      updateSubtaskMock.mockResolvedValueOnce({
        ...mockSubtask,
        completed: true,
      });

      const updated = await service.updateSubtask(
        'proj-1',
        'task-1',
        'sub-1',
        'user-1',
        { completed: true },
      );

      expect(createActivityMock).toHaveBeenCalledWith(
        expect.objectContaining({ action: TaskActivityAction.SUBTASK_TOGGLED }),
      );
      expect(updated.completed).toBe(true);
    });

    it('should delete a subtask and emit subtask.changed', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);
      findSubtaskByIdMock.mockResolvedValueOnce(mockSubtask);
      deleteSubtaskMock.mockResolvedValueOnce(mockSubtask);

      const result = await service.deleteSubtask(
        'proj-1',
        'task-1',
        'sub-1',
        'user-1',
      );

      expect(deleteSubtaskMock).toHaveBeenCalledWith('sub-1');
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({
          type: 'subtask.changed',
          taskId: 'task-1',
        }),
      );
      expect(result).toEqual({ message: 'Subtask deleted successfully' });
    });
  });

  describe('comments', () => {
    const mockComment = {
      id: 'comment-1',
      content: 'Looks good!',
      taskId: 'task-1',
      authorId: 'user-2',
      author: { id: 'user-2', name: 'Bob', email: 'bob@example.com' },
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('should create a comment, log COMMENT_ADDED, and notify creator & assignee excluding author', async () => {
      findByIdMock.mockResolvedValueOnce({
        ...mockTask,
        creatorId: 'user-1',
        assigneeId: 'user-3',
      });
      createCommentMock.mockResolvedValueOnce(mockComment);

      const result = await service.createComment('proj-1', 'task-1', 'user-2', {
        content: '  Looks good!  ',
      });

      expect(createCommentMock).toHaveBeenCalledWith({
        taskId: 'task-1',
        authorId: 'user-2',
        content: 'Looks good!',
      });
      expect(createActivityMock).toHaveBeenCalledWith(
        expect.objectContaining({ action: TaskActivityAction.COMMENT_ADDED }),
      );
      expect(notifyUserMock).toHaveBeenCalledTimes(2);
      expect(notifyUserMock).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          type: NotificationType.TASK_COMMENTED,
        }),
      );
      expect(notifyUserMock).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-3',
          type: NotificationType.TASK_COMMENTED,
        }),
      );
      expect(result).toEqual(mockComment);
    });

    it('should allow comment author to edit and forbid non-author from editing', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);
      findCommentByIdMock.mockResolvedValueOnce(mockComment);

      await expect(
        service.updateComment('proj-1', 'task-1', 'comment-1', 'user-1', {
          content: 'Edited by someone else',
        }),
      ).rejects.toThrow(ForbiddenException);

      findByIdMock.mockResolvedValueOnce(mockTask);
      findCommentByIdMock.mockResolvedValueOnce(mockComment);
      updateCommentMock.mockResolvedValueOnce({
        ...mockComment,
        content: 'Updated comment',
      });

      const updated = await service.updateComment(
        'proj-1',
        'task-1',
        'comment-1',
        'user-2',
        { content: '  Updated comment  ' },
      );

      expect(updateCommentMock).toHaveBeenCalledWith(
        'comment-1',
        'Updated comment',
      );
      expect(updated.content).toBe('Updated comment');
    });

    it('should allow author, OWNER, or ADMIN to delete comment, and forbid other MEMBERs', async () => {
      // Non-author MEMBER -> Forbidden
      findByIdMock.mockResolvedValueOnce(mockTask);
      findCommentByIdMock.mockResolvedValueOnce(mockComment);

      await expect(
        service.deleteComment(
          'proj-1',
          'task-1',
          'comment-1',
          'user-3',
          ProjectRole.MEMBER,
        ),
      ).rejects.toThrow(ForbiddenException);

      // Non-author ADMIN -> Allowed
      findByIdMock.mockResolvedValueOnce(mockTask);
      findCommentByIdMock.mockResolvedValueOnce(mockComment);
      deleteCommentMock.mockResolvedValueOnce(mockComment);

      const resAdmin = await service.deleteComment(
        'proj-1',
        'task-1',
        'comment-1',
        'user-1',
        ProjectRole.ADMIN,
      );
      expect(resAdmin).toEqual({ message: 'Comment deleted successfully' });

      // Author MEMBER -> Allowed
      findByIdMock.mockResolvedValueOnce(mockTask);
      findCommentByIdMock.mockResolvedValueOnce(mockComment);
      deleteCommentMock.mockResolvedValueOnce(mockComment);

      const resAuthor = await service.deleteComment(
        'proj-1',
        'task-1',
        'comment-1',
        'user-2',
        ProjectRole.MEMBER,
      );
      expect(resAuthor).toEqual({ message: 'Comment deleted successfully' });
    });

    it('should validate attachment MIME & size and presign sanitized storage key', async () => {
      findByIdMock.mockResolvedValue(mockTask);

      await expect(
        service.presignCommentAttachment('proj-1', 'task-1', {
          fileName: 'xss.svg',
          mimeType: 'image/svg+xml',
          size: 1024,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.presignCommentAttachment('proj-1', 'task-1', {
          fileName: 'huge.png',
          mimeType: 'image/png',
          size: 11 * 1024 * 1024,
        }),
      ).rejects.toThrow(BadRequestException);

      createPresignedUploadUrlMock.mockResolvedValueOnce({
        uploadUrl: 'https://s3.local/put',
        storageKey: 'projects/proj-1/tasks/task-1/comments/uuid-my_photo.png',
      });

      const presigned = await service.presignCommentAttachment(
        'proj-1',
        'task-1',
        {
          fileName: 'my photo (1).png',
          mimeType: 'image/png',
          size: 2048,
        },
      );

      expect(createPresignedUploadUrlMock).toHaveBeenCalledWith({
        key: expect.stringMatching(
          /^projects\/proj-1\/tasks\/task-1\/comments\/[0-9a-f-]+-my_photo__1_.png$/,
        ),
        contentType: 'image/png',
      });
      expect(presigned.uploadUrl).toBe('https://s3.local/put');
    });

    it('should create attachment-only comments, validate key & S3 existence, and hydrate download URLs', async () => {
      findByIdMock.mockResolvedValue(mockTask);

      await expect(
        service.createComment('proj-1', 'task-1', 'user-2', { content: '   ' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createComment('proj-1', 'task-1', 'user-2', {
          attachments: [
            {
              fileName: 'photo.png',
              mimeType: 'image/png',
              size: 100,
              storageKey: 'projects/other-proj/tasks/task-1/comments/1-photo.png',
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);

      getObjectMetadataMock.mockResolvedValueOnce(null);
      await expect(
        service.createComment('proj-1', 'task-1', 'user-2', {
          attachments: [
            {
              fileName: 'photo.png',
              mimeType: 'image/png',
              size: 100,
              storageKey: 'projects/proj-1/tasks/task-1/comments/1-photo.png',
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);

      const attKey = 'projects/proj-1/tasks/task-1/comments/1-photo.png';
      const now = new Date();
      createCommentMock.mockResolvedValueOnce({
        ...mockComment,
        content: '',
        attachments: [
          {
            id: 'att-1',
            fileName: 'photo.png',
            mimeType: 'image/png',
            size: 100,
            storageKey: attKey,
            createdAt: now,
          },
        ],
      });

      const created = await service.createComment('proj-1', 'task-1', 'user-2', {
        attachments: [
          {
            fileName: 'photo.png',
            mimeType: 'image/png',
            size: 100,
            storageKey: attKey,
          },
        ],
      });

      expect(created.content).toBe('');
      expect(created.attachments).toEqual([
        {
          id: 'att-1',
          fileName: 'photo.png',
          mimeType: 'image/png',
          size: 100,
          storageKey: attKey,
          url: 'https://s3.local/download',
          createdAt: now,
        },
      ]);
    });

    it.each([
      [
        'larger than the 10 MB limit',
        { size: 50 * 1024 * 1024, contentType: 'image/png' },
        'size does not match',
      ],
      [
        'smaller than declared',
        { size: 99, contentType: 'image/png' },
        'size does not match',
      ],
      [
        'a different type than declared',
        { size: 100, contentType: 'text/html' },
        'type does not match',
      ],
    ])(
      'should reject an uploaded file that is %s without saving or deleting anything',
      async (_case, stored, message) => {
        findByIdMock.mockResolvedValue(mockTask);
        getObjectMetadataMock.mockResolvedValueOnce(stored);

        await expect(
          service.createComment('proj-1', 'task-1', 'user-2', {
            attachments: [
              {
                fileName: 'photo.png',
                mimeType: 'image/png',
                size: 100,
                storageKey: 'projects/proj-1/tasks/task-1/comments/1-photo.png',
              },
            ],
          }),
        ).rejects.toThrow(message);

        expect(createCommentMock).not.toHaveBeenCalled();
        expect(deleteObjectMock).not.toHaveBeenCalled();
      },
    );

    it('should delete S3 objects when deleting a comment with attachments', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);
      findCommentByIdMock.mockResolvedValueOnce({
        ...mockComment,
        attachments: [
          {
            id: 'att-1',
            fileName: 'photo.png',
            mimeType: 'image/png',
            size: 100,
            storageKey: 'projects/proj-1/tasks/task-1/comments/1-photo.png',
            createdAt: new Date(),
          },
        ],
      });
      deleteCommentMock.mockResolvedValueOnce(mockComment);

      await service.deleteComment(
        'proj-1',
        'task-1',
        'comment-1',
        'user-2',
        ProjectRole.MEMBER,
      );

      expect(deleteObjectMock).toHaveBeenCalledWith(
        'projects/proj-1/tasks/task-1/comments/1-photo.png',
      );
    });
  });

  describe('activities', () => {
    it('should list latest 10 activities for a task by default', async () => {
      findByIdMock.mockResolvedValueOnce(mockTask);
      findActivitiesByTaskMock.mockResolvedValueOnce([{ id: 'act-1' }]);

      const result = await service.findActivities('proj-1', 'task-1');

      expect(findActivitiesByTaskMock).toHaveBeenCalledWith('task-1', 10, 0);
      expect(result).toEqual([{ id: 'act-1' }]);
    });
  });
});

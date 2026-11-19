import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TasksService } from './tasks.service.js';
import { CreateTaskDto } from './dto/create-task.dto.js';
import { UpdateTaskDto } from './dto/update-task.dto.js';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto.js';
import { CreateSubtaskDto } from './dto/create-subtask.dto.js';
import { UpdateSubtaskDto } from './dto/update-subtask.dto.js';
import { CreateCommentDto } from './dto/create-comment.dto.js';
import { UpdateCommentDto } from './dto/update-comment.dto.js';
import { PresignCommentAttachmentDto } from './dto/presign-comment-attachment.dto.js';
import { TaskActivityQueryDto } from './dto/task-activity-query.dto.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard.js';
import { RequirePermission } from '../projects/decorators/require-permission.decorator.js';
import { ProjectPermission } from '../projects/permissions/project-permissions.js';
import { ProjectRole } from '../generated/prisma/client.js';

interface RequestWithProjectMember {
  projectMember: {
    role: ProjectRole;
  };
}

@UseGuards(AuthGuard, ProjectPermissionsGuard)
@Controller('projects/:projectId/tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  /**
   * POST /projects/:projectId/tasks
   * Creates a new task inside the project. Requires TASK_CREATE permission.
   */
  @RequirePermission(ProjectPermission.TASK_CREATE)
  @Post()
  create(
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateTaskDto,
  ) {
    return this.tasksService.create(projectId, userId, dto);
  }

  /**
   * GET /projects/:projectId/tasks
   * Lists tasks in the project (supports ?status=...&priority=...&assigneeId=...&labelId=...&search=...).
   * Requires TASK_VIEW permission.
   */
  @RequirePermission(ProjectPermission.TASK_VIEW)
  @Get()
  findAll(
    @Param('projectId') projectId: string,
    @Query() query: ListTasksQueryDto,
  ) {
    return this.tasksService.findAll(projectId, query);
  }

  /**
   * GET /projects/:projectId/tasks/:taskId
   * Retrieves a single task in the project. Requires TASK_VIEW permission.
   */
  @RequirePermission(ProjectPermission.TASK_VIEW)
  @Get(':taskId')
  findOne(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
  ) {
    return this.tasksService.findOne(projectId, taskId);
  }

  /**
   * PATCH /projects/:projectId/tasks/:taskId
   * Updates a task (status, priority, assignee, labels, position, title, etc.). Requires TASK_UPDATE permission.
   */
  @RequirePermission(ProjectPermission.TASK_UPDATE)
  @Patch(':taskId')
  update(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasksService.update(projectId, taskId, actorId, dto);
  }

  /**
   * DELETE /projects/:projectId/tasks/:taskId
   * Deletes a task. Requires TASK_DELETE permission.
   */
  @RequirePermission(ProjectPermission.TASK_DELETE)
  @Delete(':taskId')
  delete(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @CurrentUser('id') actorId: string,
  ) {
    return this.tasksService.delete(projectId, taskId, actorId);
  }

  // ==========================================
  // Subtask Endpoints
  // ==========================================

  /**
   * POST /projects/:projectId/tasks/:taskId/subtasks
   * Adds a subtask to a task. Requires TASK_UPDATE permission.
   */
  @RequirePermission(ProjectPermission.TASK_UPDATE)
  @Post(':taskId/subtasks')
  createSubtask(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateSubtaskDto,
  ) {
    return this.tasksService.createSubtask(projectId, taskId, actorId, dto);
  }

  /**
   * PATCH /projects/:projectId/tasks/:taskId/subtasks/:subtaskId
   * Updates a subtask's title or completed status. Requires TASK_UPDATE permission.
   */
  @RequirePermission(ProjectPermission.TASK_UPDATE)
  @Patch(':taskId/subtasks/:subtaskId')
  updateSubtask(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Param('subtaskId') subtaskId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: UpdateSubtaskDto,
  ) {
    return this.tasksService.updateSubtask(
      projectId,
      taskId,
      subtaskId,
      actorId,
      dto,
    );
  }

  /**
   * DELETE /projects/:projectId/tasks/:taskId/subtasks/:subtaskId
   * Deletes a subtask from a task. Requires TASK_UPDATE permission.
   */
  @RequirePermission(ProjectPermission.TASK_UPDATE)
  @Delete(':taskId/subtasks/:subtaskId')
  deleteSubtask(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Param('subtaskId') subtaskId: string,
    @CurrentUser('id') actorId: string,
  ) {
    return this.tasksService.deleteSubtask(
      projectId,
      taskId,
      subtaskId,
      actorId,
    );
  }

  // ==========================================
  // Comment Endpoints
  // ==========================================

  /**
   * GET /projects/:projectId/tasks/:taskId/comments
   * Lists comments on a task. Requires TASK_VIEW permission.
   */
  @RequirePermission(ProjectPermission.TASK_VIEW)
  @Get(':taskId/comments')
  findComments(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
  ) {
    return this.tasksService.findComments(projectId, taskId);
  }

  /**
   * POST /projects/:projectId/tasks/:taskId/comments/attachments/presign
   * Generates a presigned S3 upload URL for a comment attachment. Requires TASK_COMMENT permission.
   */
  @RequirePermission(ProjectPermission.TASK_COMMENT)
  @Post(':taskId/comments/attachments/presign')
  presignCommentAttachment(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Body() dto: PresignCommentAttachmentDto,
  ) {
    return this.tasksService.presignCommentAttachment(projectId, taskId, dto);
  }

  /**
   * POST /projects/:projectId/tasks/:taskId/comments
   * Adds a comment to a task. Requires TASK_COMMENT permission.
   */
  @RequirePermission(ProjectPermission.TASK_COMMENT)
  @Post(':taskId/comments')
  createComment(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @CurrentUser('id') authorId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.tasksService.createComment(projectId, taskId, authorId, dto);
  }

  /**
   * PATCH /projects/:projectId/tasks/:taskId/comments/:commentId
   * Edits a comment (author only). Requires TASK_COMMENT permission.
   */
  @RequirePermission(ProjectPermission.TASK_COMMENT)
  @Patch(':taskId/comments/:commentId')
  updateComment(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Param('commentId') commentId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: UpdateCommentDto,
  ) {
    return this.tasksService.updateComment(
      projectId,
      taskId,
      commentId,
      actorId,
      dto,
    );
  }

  /**
   * DELETE /projects/:projectId/tasks/:taskId/comments/:commentId
   * Deletes a comment (author, OWNER, or ADMIN). Requires TASK_COMMENT permission.
   */
  @RequirePermission(ProjectPermission.TASK_COMMENT)
  @Delete(':taskId/comments/:commentId')
  deleteComment(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Param('commentId') commentId: string,
    @CurrentUser('id') actorId: string,
    @Req() req: RequestWithProjectMember,
  ) {
    return this.tasksService.deleteComment(
      projectId,
      taskId,
      commentId,
      actorId,
      req.projectMember.role,
    );
  }

  // ==========================================
  // Activity Endpoints
  // ==========================================

  /**
   * GET /projects/:projectId/tasks/:taskId/activities
   * Lists paginated activity records for a task (10 by default). Requires TASK_VIEW permission.
   */
  @RequirePermission(ProjectPermission.TASK_VIEW)
  @Get(':taskId/activities')
  findActivities(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Query() query: TaskActivityQueryDto,
  ) {
    return this.tasksService.findActivities(
      projectId,
      taskId,
      query.skip ?? 0,
      query.take ?? 10,
    );
  }
}

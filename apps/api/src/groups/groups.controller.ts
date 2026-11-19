import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { GroupsService } from './groups.service.js';
import { CreateGroupDto } from './dto/create-group.dto.js';
import { UpdateGroupDto } from './dto/update-group.dto.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard.js';
import { RequirePermission } from '../projects/decorators/require-permission.decorator.js';
import { ProjectPermission } from '../projects/permissions/project-permissions.js';

@UseGuards(AuthGuard, ProjectPermissionsGuard)
@Controller('projects/:projectId/groups')
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  /**
   * GET /projects/:projectId/groups
   * Lists member groups in a project sorted by name. Requires MEMBER_VIEW permission.
   */
  @RequirePermission(ProjectPermission.MEMBER_VIEW)
  @Get()
  findAll(@Param('projectId') projectId: string) {
    return this.groupsService.findAllByProject(projectId);
  }

  /**
   * POST /projects/:projectId/groups
   * Creates a new member group inside the project. Requires TASK_UPDATE permission.
   */
  @RequirePermission(ProjectPermission.TASK_UPDATE)
  @Post()
  create(
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateGroupDto,
  ) {
    return this.groupsService.create(projectId, dto, userId);
  }

  /**
   * PATCH /projects/:projectId/groups/:groupId
   * Updates a member group in the project. Requires TASK_UPDATE permission.
   */
  @RequirePermission(ProjectPermission.TASK_UPDATE)
  @Patch(':groupId')
  update(
    @Param('projectId') projectId: string,
    @Param('groupId') groupId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateGroupDto,
  ) {
    return this.groupsService.update(projectId, groupId, dto, userId);
  }

  /**
   * DELETE /projects/:projectId/groups/:groupId
   * Deletes a member group from the project. Requires TASK_UPDATE permission.
   */
  @RequirePermission(ProjectPermission.TASK_UPDATE)
  @Delete(':groupId')
  delete(
    @Param('projectId') projectId: string,
    @Param('groupId') groupId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.groupsService.delete(projectId, groupId, userId);
  }
}

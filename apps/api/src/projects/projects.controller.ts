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
import { ProjectsService } from './projects.service.js';
import { CreateProjectDto } from './dto/create-project.dto.js';
import { UpdateProjectDto } from './dto/update-project.dto.js';
import { AddMemberDto } from './dto/add-member.dto.js';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { ProjectPermissionsGuard } from './guards/project-permissions.guard.js';
import { RequirePermission } from './decorators/require-permission.decorator.js';
import { ProjectPermission } from './permissions/project-permissions.js';

@UseGuards(AuthGuard, ProjectPermissionsGuard)
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) { }

  /**
   * POST /projects
   * Creates a new project and sets the creator as OWNER.
   */
  @Post()
  create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateProjectDto,
  ) {
    return this.projectsService.create(userId, dto);
  }

  /**
   * GET /projects
   * Lists all projects the logged-in user belongs to (as owner or member).
   */
  @Get()
  findAll(@CurrentUser('id') userId: string) {
    return this.projectsService.findAll(userId);
  }

  /**
   * GET /projects/:id
   * Views project details. Requires PROJECT_VIEW permission.
   */
  @RequirePermission(ProjectPermission.PROJECT_VIEW)
  @Get(':id')
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.projectsService.findOne(userId, id);
  }

  /**
   * PATCH /projects/:id
   * Updates project details. Requires PROJECT_UPDATE permission (OWNER or ADMIN).
   */
  @RequirePermission(ProjectPermission.PROJECT_UPDATE)
  @Patch(':id')
  update(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.projectsService.update(userId, id, dto);
  }

  /**
   * DELETE /projects/:id
   * Deletes a project. Requires PROJECT_DELETE permission (OWNER only).
   */
  @RequirePermission(ProjectPermission.PROJECT_DELETE)
  @Delete(':id')
  delete(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.projectsService.delete(userId, id);
  }

  // ==========================================
  // Project Members Endpoints
  // ==========================================

  /**
   * GET /projects/:projectId/members
   * Lists all members of a project. Requires MEMBER_VIEW permission.
   */
  @RequirePermission(ProjectPermission.MEMBER_VIEW)
  @Get(':projectId/members')
  findAllMembers(@Param('projectId') projectId: string) {
    return this.projectsService.findAllMembers(projectId);
  }

  /**
   * POST /projects/:projectId/members
   * Invites/adds a member by email. Requires MEMBER_ADD permission (OWNER or ADMIN).
   */
  @RequirePermission(ProjectPermission.MEMBER_ADD)
  @Post(':projectId/members')
  addMember(
    @Param('projectId') projectId: string,
    @Body() dto: AddMemberDto,
  ) {
    return this.projectsService.addMember(projectId, dto);
  }

  /**
   * PATCH /projects/:projectId/members/:memberId
   * Updates a member's role. Requires MEMBER_UPDATE_ROLE permission (OWNER or ADMIN).
   */
  @RequirePermission(ProjectPermission.MEMBER_UPDATE_ROLE)
  @Patch(':projectId/members/:memberId')
  updateMemberRole(
    @Param('projectId') projectId: string,
    @Param('memberId') memberId: string,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    return this.projectsService.updateMemberRole(projectId, memberId, dto);
  }

  /**
   * DELETE /projects/:projectId/members/:memberId
   * Removes a member from the project. Requires MEMBER_REMOVE permission (OWNER or ADMIN).
   */
  @RequirePermission(ProjectPermission.MEMBER_REMOVE)
  @Delete(':projectId/members/:memberId')
  removeMember(
    @Param('projectId') projectId: string,
    @Param('memberId') memberId: string,
  ) {
    return this.projectsService.removeMember(projectId, memberId);
  }
}

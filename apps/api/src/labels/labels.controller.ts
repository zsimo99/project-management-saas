import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { LabelsService } from './labels.service.js';
import { CreateLabelDto } from './dto/create-label.dto.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard.js';
import { RequirePermission } from '../projects/decorators/require-permission.decorator.js';
import { ProjectPermission } from '../projects/permissions/project-permissions.js';

@UseGuards(AuthGuard, ProjectPermissionsGuard)
@Controller('projects/:projectId/labels')
export class LabelsController {
  constructor(private readonly labelsService: LabelsService) {}

  /**
   * GET /projects/:projectId/labels
   * Lists labels in a project sorted by name. Requires TASK_VIEW permission.
   */
  @RequirePermission(ProjectPermission.TASK_VIEW)
  @Get()
  findAll(@Param('projectId') projectId: string) {
    return this.labelsService.findAllByProject(projectId);
  }

  /**
   * POST /projects/:projectId/labels
   * Creates a new label inside the project. Requires TASK_UPDATE permission.
   */
  @RequirePermission(ProjectPermission.TASK_UPDATE)
  @Post()
  create(
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateLabelDto,
  ) {
    return this.labelsService.create(projectId, dto, userId);
  }

  /**
   * DELETE /projects/:projectId/labels/:labelId
   * Deletes a label from the project. Requires TASK_UPDATE permission.
   */
  @RequirePermission(ProjectPermission.TASK_UPDATE)
  @Delete(':labelId')
  delete(
    @Param('projectId') projectId: string,
    @Param('labelId') labelId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.labelsService.delete(projectId, labelId, userId);
  }
}


import {
  Controller,
  Param,
  Sse,
  UseGuards,
  type MessageEvent,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { RealtimeService } from './realtime.service.js';
import { AuthGuard, type AuthenticatedUser } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard.js';
import { RequirePermission } from '../projects/decorators/require-permission.decorator.js';
import { ProjectPermission } from '../projects/permissions/project-permissions.js';
import { UsersRepository } from '../users/users.repository.js';

@UseGuards(AuthGuard, ProjectPermissionsGuard)
@Controller()
export class RealtimeController {
  constructor(
    private readonly realtimeService: RealtimeService,
    private readonly usersRepository: UsersRepository,
  ) {}

  /**
   * GET /projects/:projectId/events (SSE)
   * Streams live task, subtask, comment, label, presence, and heartbeat events for a project.
   */
  @RequirePermission(ProjectPermission.TASK_VIEW)
  @Sse('projects/:projectId/events')
  async streamProjectEvents(
    @Param('projectId') projectId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Observable<MessageEvent>> {
    const dbUser = await this.usersRepository.findSafeById(user.id);

    return this.realtimeService.streamProjectEvents(projectId, {
      id: user.id,
      name: dbUser?.name ?? user.email,
      email: dbUser?.email ?? user.email,
      avatarVersion: dbUser?.avatarVersion ?? null,
    }, user.sessionId);
  }
}


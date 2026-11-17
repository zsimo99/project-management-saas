import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../decorators/require-permission.decorator.js';
import {
  hasPermission,
  ProjectPermission,
} from '../permissions/project-permissions.js';
import { ProjectsRepository } from '../projects.repository.js';

/**
 * ProjectPermissionsGuard enforces Role-Based Access Control (RBAC).
 *
 * It checks:
 * 1. Is there a @RequirePermission(...) decorator on the route?
 * 2. Does the requested project exist?
 * 3. Is the logged-in user a member of the project?
 * 4. Does their role (OWNER, ADMIN, MEMBER, VIEWER) have the required permission?
 */
@Injectable()
export class ProjectPermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly projectsRepository: ProjectsRepository,
  ) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // 1. Read required permission metadata from the route handler
    const requiredPermission = this.reflector.get<ProjectPermission>(
      PERMISSION_KEY,
      context.getHandler(),
    );

    // If no permission is required, allow request through
    if (!requiredPermission) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const userId: string | undefined = request.user?.id;

    if (!userId) {
      throw new ForbiddenException('User is not authenticated');
    }

    // 2. Extract projectId from route params (:id or :projectId)
    const projectId: string | undefined =
      request.params.projectId || request.params.id;

    if (!projectId) {
      throw new ForbiddenException(
        'Project ID not specified in request parameters',
      );
    }

    // 3. Ensure the project exists in the database
    const project = await this.projectsRepository.findById(projectId);
    if (!project) {
      throw new NotFoundException('Project not found');
    }

    // 4. Look up user's membership in this project
    const member = await this.projectsRepository.findMember(projectId, userId);

    if (!member) {
      throw new ForbiddenException('You are not a member of this project');
    }

    // 5. Check if member's role has the required permission
    const authorized = hasPermission(member.role, requiredPermission);

    if (!authorized) {
      throw new ForbiddenException(
        `Your role (${member.role}) does not have permission to perform ${requiredPermission}`,
      );
    }

    // Attach membership to request for controllers if needed
    request.projectMember = member;

    return true;
  }
}


import { SetMetadata } from '@nestjs/common';
import { ProjectPermission } from '../permissions/project-permissions.js';

export const PERMISSION_KEY = 'project_permission';

/**
 * @RequirePermission(ProjectPermission.XYZ)
 * Decorates a route handler with the permission required to execute it.
 */
export const RequirePermission = (permission: ProjectPermission) =>
  SetMetadata(PERMISSION_KEY, permission);


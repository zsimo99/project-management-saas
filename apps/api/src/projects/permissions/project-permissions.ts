import { ProjectRole } from '../../generated/prisma/client.js';

/**
 * Granular permissions for actions within a project.
 */
export enum ProjectPermission {
  // Project settings
  PROJECT_VIEW = 'PROJECT_VIEW',
  PROJECT_UPDATE = 'PROJECT_UPDATE',
  PROJECT_DELETE = 'PROJECT_DELETE',

  // Member management
  MEMBER_VIEW = 'MEMBER_VIEW',
  MEMBER_ADD = 'MEMBER_ADD',
  MEMBER_UPDATE_ROLE = 'MEMBER_UPDATE_ROLE',
  MEMBER_REMOVE = 'MEMBER_REMOVE',

  // Task management
  TASK_VIEW = 'TASK_VIEW',
  TASK_CREATE = 'TASK_CREATE',
  TASK_UPDATE = 'TASK_UPDATE',
  TASK_DELETE = 'TASK_DELETE',
  TASK_COMMENT = 'TASK_COMMENT',

  // Chat
  CHAT_VIEW = 'CHAT_VIEW',
  CHAT_SEND = 'CHAT_SEND',
  CHAT_MODERATE = 'CHAT_MODERATE',
}

/**
 * Role-to-Permissions Matrix.
 * Maps each ProjectRole to the exact set of actions they are authorized to perform.
 */
export const ROLE_PERMISSIONS: Record<ProjectRole, ProjectPermission[]> = {
  [ProjectRole.OWNER]: [
    ProjectPermission.PROJECT_VIEW,
    ProjectPermission.PROJECT_UPDATE,
    ProjectPermission.PROJECT_DELETE,
    ProjectPermission.MEMBER_VIEW,
    ProjectPermission.MEMBER_ADD,
    ProjectPermission.MEMBER_UPDATE_ROLE,
    ProjectPermission.MEMBER_REMOVE,
    ProjectPermission.TASK_VIEW,
    ProjectPermission.TASK_CREATE,
    ProjectPermission.TASK_UPDATE,
    ProjectPermission.TASK_DELETE,
    ProjectPermission.TASK_COMMENT,
    ProjectPermission.CHAT_VIEW,
    ProjectPermission.CHAT_SEND,
    ProjectPermission.CHAT_MODERATE,
  ],
  [ProjectRole.ADMIN]: [
    ProjectPermission.PROJECT_VIEW,
    ProjectPermission.PROJECT_UPDATE,
    // PROJECT_DELETE is reserved for the OWNER only
    ProjectPermission.MEMBER_VIEW,
    ProjectPermission.MEMBER_ADD,
    ProjectPermission.MEMBER_UPDATE_ROLE,
    ProjectPermission.MEMBER_REMOVE,
    ProjectPermission.TASK_VIEW,
    ProjectPermission.TASK_CREATE,
    ProjectPermission.TASK_UPDATE,
    ProjectPermission.TASK_DELETE,
    ProjectPermission.TASK_COMMENT,
    ProjectPermission.CHAT_VIEW,
    ProjectPermission.CHAT_SEND,
    ProjectPermission.CHAT_MODERATE,
  ],
  [ProjectRole.MEMBER]: [
    ProjectPermission.PROJECT_VIEW,
    ProjectPermission.MEMBER_VIEW,
    ProjectPermission.TASK_VIEW,
    ProjectPermission.TASK_CREATE,
    ProjectPermission.TASK_UPDATE,
    ProjectPermission.TASK_DELETE,
    ProjectPermission.TASK_COMMENT,
    ProjectPermission.CHAT_VIEW,
    ProjectPermission.CHAT_SEND,
  ],
  [ProjectRole.VIEWER]: [
    ProjectPermission.PROJECT_VIEW,
    ProjectPermission.MEMBER_VIEW,
    ProjectPermission.TASK_VIEW,
    ProjectPermission.CHAT_VIEW,
  ],
};

/**
 * Helper to check whether a role has a specific permission.
 */
export function hasPermission(
  role: ProjectRole,
  permission: ProjectPermission,
): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}


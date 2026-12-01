import type { ProjectRole, TaskPriority, TaskStatus } from './types';

export type ProjectPermission =
  | 'PROJECT_VIEW'
  | 'PROJECT_UPDATE'
  | 'PROJECT_DELETE'
  | 'MEMBER_VIEW'
  | 'MEMBER_ADD'
  | 'MEMBER_UPDATE_ROLE'
  | 'MEMBER_REMOVE'
  | 'TASK_VIEW'
  | 'TASK_CREATE'
  | 'TASK_UPDATE'
  | 'TASK_DELETE'
  | 'TASK_COMMENT'
  | 'CHAT_VIEW'
  | 'CHAT_SEND'
  | 'CHAT_MODERATE';

export const ROLE_PERMISSIONS: Record<ProjectRole, readonly ProjectPermission[]> = {
  OWNER: [
    'PROJECT_VIEW',
    'PROJECT_UPDATE',
    'PROJECT_DELETE',
    'MEMBER_VIEW',
    'MEMBER_ADD',
    'MEMBER_UPDATE_ROLE',
    'MEMBER_REMOVE',
    'TASK_VIEW',
    'TASK_CREATE',
    'TASK_UPDATE',
    'TASK_DELETE',
    'TASK_COMMENT',
    'CHAT_VIEW',
    'CHAT_SEND',
    'CHAT_MODERATE',
  ],
  ADMIN: [
    'PROJECT_VIEW',
    'PROJECT_UPDATE',
    'MEMBER_VIEW',
    'MEMBER_ADD',
    'MEMBER_UPDATE_ROLE',
    'MEMBER_REMOVE',
    'TASK_VIEW',
    'TASK_CREATE',
    'TASK_UPDATE',
    'TASK_DELETE',
    'TASK_COMMENT',
    'CHAT_VIEW',
    'CHAT_SEND',
    'CHAT_MODERATE',
  ],
  MEMBER: [
    'PROJECT_VIEW',
    'MEMBER_VIEW',
    'TASK_VIEW',
    'TASK_CREATE',
    'TASK_UPDATE',
    'TASK_DELETE',
    'TASK_COMMENT',
    'CHAT_VIEW',
    'CHAT_SEND',
  ],
  VIEWER: ['PROJECT_VIEW', 'MEMBER_VIEW', 'TASK_VIEW', 'CHAT_VIEW'],
};

export function hasProjectPermission(
  role: ProjectRole | undefined,
  permission: ProjectPermission,
): boolean {
  if (!role) {
    return false;
  }
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const ROLE_META: Record<
  ProjectRole,
  { label: string; badgeClass: string }
> = {
  OWNER: {
    label: 'Owner',
    badgeClass:
      'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700/70 dark:bg-indigo-950/60 dark:text-indigo-200',
  },
  ADMIN: {
    label: 'Admin',
    badgeClass:
      'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700/70 dark:bg-sky-950/60 dark:text-sky-200',
  },
  MEMBER: {
    label: 'Member',
    badgeClass:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-200',
  },
  VIEWER: {
    label: 'Viewer',
    badgeClass:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  },
};

export const TASK_STATUS_COLUMNS: ReadonlyArray<{
  value: TaskStatus;
  label: string;
  accentClass: string;
}> = [
  {
    value: 'TODO',
    label: 'To Do',
    accentClass: 'bg-slate-400 dark:bg-zinc-500',
  },
  {
    value: 'IN_PROGRESS',
    label: 'In Progress',
    accentClass: 'bg-amber-500 dark:bg-amber-400',
  },
  {
    value: 'IN_REVIEW',
    label: 'In Review',
    accentClass: 'bg-sky-500 dark:bg-sky-400',
  },
  {
    value: 'DONE',
    label: 'Done',
    accentClass: 'bg-emerald-500 dark:bg-emerald-400',
  },
];

export const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; badgeClass: string; accentClass: string }
> = {
  TODO: {
    label: 'To Do',
    badgeClass:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
    accentClass: 'bg-slate-400 dark:bg-zinc-500',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200',
    accentClass: 'bg-amber-500 dark:bg-amber-400',
  },
  IN_REVIEW: {
    label: 'In Review',
    badgeClass:
      'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/60 dark:text-sky-200',
    accentClass: 'bg-sky-500 dark:bg-sky-400',
  },
  DONE: {
    label: 'Done',
    badgeClass:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-200',
    accentClass: 'bg-emerald-500 dark:bg-emerald-400',
  },
};

export const TASK_PRIORITY_META: Record<
  TaskPriority,
  { label: string; badgeClass: string; barClass: string }
> = {
  LOW: {
    label: 'Low',
    badgeClass:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
    barClass: 'bg-slate-400 dark:bg-zinc-500',
  },
  MEDIUM: {
    label: 'Medium',
    badgeClass:
      'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/60 dark:text-sky-200',
    barClass: 'bg-sky-500 dark:bg-sky-400',
  },
  HIGH: {
    label: 'High',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200',
    barClass: 'bg-amber-500 dark:bg-amber-400',
  },
  URGENT: {
    label: 'Urgent',
    badgeClass:
      'border-red-300 bg-red-50 text-red-800 dark:border-red-700/70 dark:bg-red-950/60 dark:text-red-200',
    barClass: 'bg-red-500 dark:bg-red-400',
  },
};


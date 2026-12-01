import type { Label, Prisma } from '../generated/prisma/client.js';

export const TASK_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  avatarVersion: true,
} satisfies Prisma.UserSelect;

export const TASK_INCLUDE = {
  creator: { select: TASK_USER_SELECT },
  assignee: { select: TASK_USER_SELECT },
  assignees: {
    include: {
      user: { select: TASK_USER_SELECT },
    },
    orderBy: { assignedAt: 'asc' },
  },
  subtasks: {
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  },
  labels: {
    include: {
      label: true,
    },
    orderBy: {
      label: { name: 'asc' },
    },
  },
  _count: {
    select: {
      comments: true,
    },
  },
} satisfies Prisma.TaskInclude;

export type TaskUserSummary = {
  id: string;
  name: string;
  email: string;
  avatarVersion?: string | null;
};

export type RawTaskWithRelations = {
  assignee?: TaskUserSummary | null;
  assignees?: Array<{ user: TaskUserSummary }>;
  labels: Array<{ label: Label }>;
  _count: { comments: number };
};

/**
 * Flattens Prisma join-table label records, multi-assignees, and comment counts into clean API response fields.
 */
export function mapTask<T extends RawTaskWithRelations>(task: T) {
  const { _count, labels, assignees: rawAssignees, assignee, ...rest } = task;
  const mappedAssignees = (rawAssignees ?? []).map((entry) => entry.user);
  const assignees =
    mappedAssignees.length > 0
      ? mappedAssignees
      : assignee
        ? [assignee]
        : [];

  return {
    ...rest,
    assignee: assignees[0] ?? assignee ?? null,
    assignees,
    labels: labels.map((taskLabel) => taskLabel.label),
    commentCount: _count.comments,
  };
}


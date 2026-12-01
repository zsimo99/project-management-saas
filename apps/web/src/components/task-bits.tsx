'use client';

import { useState } from 'react';
import { avatarUrl } from '@/lib/api';
import { formatDueDate, formatShortDueDate, isTaskOverdue } from '@/lib/date';
import { TASK_PRIORITY_META, TASK_STATUS_META } from '@/lib/permissions';
import type { Label, Task, TaskPriority, TaskStatus, UserSummary } from '@/lib/types';
import {
  getAvatarToneClass,
  getInitials,
  getProjectColor,
} from '@/lib/ui-helpers';
import { Icon } from './ui-icons';

const AVATAR_SIZES = {
  xs: 'h-5 w-5 text-[9px]',
  sm: 'h-6 w-6 text-[10px]',
  md: 'h-8 w-8 text-xs',
  lg: 'h-16 w-16 text-xl',
} as const;

export function Avatar({
  user,
  size = 'sm',
  className = '',
}: {
  user: Pick<UserSummary, 'id' | 'name' | 'email' | 'avatarVersion'>;
  size?: keyof typeof AVATAR_SIZES;
  className?: string;
}) {
  const [failedVersion, setFailedVersion] = useState<string | null>(null);
  const version = user.avatarVersion;

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold ${AVATAR_SIZES[size]} ${getAvatarToneClass(user.email)} ${className}`}
    >
      {getInitials(user.name, user.email)}
      {version && version !== failedVersion ? (
        // Covers the initials, which show again if the photo cannot load
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={version}
          src={avatarUrl(user.id, version)}
          alt=""
          decoding="async"
          onError={() => setFailedVersion(version)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}
    </span>
  );
}

export function AvatarStack({
  users,
  max = 3,
  size = 'sm',
}: {
  users: UserSummary[];
  max?: number;
  size?: keyof typeof AVATAR_SIZES;
}) {
  if (users.length === 0) {
    return null;
  }
  const names = users.map((u) => u.name).join(', ');
  const extra = users.length - Math.min(users.length, max);
  return (
    <span title={names} className="inline-flex shrink-0 -space-x-0.5">
      <span className="sr-only">{names}</span>
      {users.slice(0, max).map((user) => (
        <Avatar
          key={user.id}
          user={user}
          size={size}
          className="ring-2 ring-white dark:ring-zinc-900"
        />
      ))}
      {extra > 0 ? (
        <span
          aria-hidden="true"
          className={`inline-flex items-center justify-center rounded-full bg-slate-200 font-semibold text-slate-700 ring-2 ring-white dark:bg-zinc-700 dark:text-zinc-200 dark:ring-zinc-900 ${AVATAR_SIZES[size]}`}
        >
          +{extra}
        </span>
      ) : null}
    </span>
  );
}

export function ProjectGlyph({
  name,
  className = 'h-5 w-5 rounded-md text-[10px]',
}: {
  name: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: getProjectColor(name) }}
      className={`inline-flex shrink-0 items-center justify-center font-semibold text-white ${className}`}
    >
      {name.trim().charAt(0).toUpperCase() || 'P'}
    </span>
  );
}

const STATUS_COLOR: Record<TaskStatus, string> = {
  TODO: 'text-slate-400 dark:text-zinc-500',
  IN_PROGRESS: 'text-amber-500 dark:text-amber-400',
  IN_REVIEW: 'text-violet-500 dark:text-violet-400',
  DONE: 'text-emerald-600 dark:text-emerald-400',
};

/** Ring that fills as work advances, so the stage reads without relying on color. */
export function StatusIcon({
  status,
  className = 'h-4 w-4',
}: {
  status: TaskStatus;
  className?: string;
}) {
  const fill = status === 'IN_PROGRESS' ? 0.5 : status === 'IN_REVIEW' ? 0.75 : 0;
  const circumference = 2 * Math.PI * 2;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      className={`${className} shrink-0 ${STATUS_COLOR[status]}`}
    >
      {status === 'DONE' ? (
        <>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path
            d="m5 8.2 2.1 2.1L11 6.2"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="stroke-white dark:stroke-zinc-950"
          />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="6.1" stroke="currentColor" strokeWidth="1.7" />
          {fill > 0 ? (
            <circle
              cx="8"
              cy="8"
              r="2"
              stroke="currentColor"
              strokeWidth="4"
              strokeDasharray={`${circumference * fill} ${circumference}`}
              transform="rotate(-90 8 8)"
            />
          ) : null}
        </>
      )}
    </svg>
  );
}

export function StatusLabel({ status }: { status: TaskStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap text-slate-700 dark:text-zinc-300">
      <StatusIcon status={status} className="h-3.5 w-3.5" />
      {TASK_STATUS_META[status].label}
    </span>
  );
}

const PRIORITY_BARS: Record<TaskPriority, { level: number; color: string }> = {
  LOW: { level: 1, color: 'text-slate-500 dark:text-zinc-400' },
  MEDIUM: { level: 2, color: 'text-slate-600 dark:text-zinc-300' },
  HIGH: { level: 3, color: 'text-amber-600 dark:text-amber-400' },
  URGENT: { level: 4, color: 'text-red-600 dark:text-red-400' },
};

export function PriorityIcon({
  priority,
  showLabel = false,
}: {
  priority: TaskPriority;
  showLabel?: boolean;
}) {
  const { level, color } = PRIORITY_BARS[priority];
  const { label } = TASK_PRIORITY_META[priority];
  return (
    <span
      title={showLabel ? undefined : `${label} priority`}
      className="inline-flex items-center gap-1.5 align-middle text-xs font-medium whitespace-nowrap text-slate-700 dark:text-zinc-300"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="currentColor"
        className={`h-4 w-4 shrink-0 ${color}`}
      >
        {level === 4 ? (
          <path d="M4 1.5h8A2.5 2.5 0 0 1 14.5 4v8a2.5 2.5 0 0 1-2.5 2.5H4A2.5 2.5 0 0 1 1.5 12V4A2.5 2.5 0 0 1 4 1.5Zm3.2 2.75.2 4.75h1.2l.2-4.75H7.2ZM8 10.1a.95.95 0 1 0 0 1.9.95.95 0 0 0 0-1.9Z" />
        ) : (
          [0, 1, 2].map((i) => (
            <rect
              key={i}
              x={2 + i * 4.4}
              y={9.5 - i * 3.5}
              width="3.2"
              height={4 + i * 3.5}
              rx="0.9"
              opacity={i < level ? 1 : 0.28}
            />
          ))
        )}
      </svg>
      <span className={showLabel ? undefined : 'sr-only'}>
        {showLabel ? label : `${label} priority`}
      </span>
    </span>
  );
}

export function LabelTag({ label }: { label: Label }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-zinc-400">
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: label.color }}
      />
      <span className="truncate">{label.name}</span>
    </span>
  );
}

export function DueDate({ task }: { task: Pick<Task, 'dueDate' | 'status'> }) {
  if (!task.dueDate) {
    return null;
  }
  const overdue = isTaskOverdue(task.dueDate, task.status);
  return (
    <span
      title={`Due ${formatDueDate(task.dueDate)}`}
      className={`inline-flex items-center gap-1 align-middle text-xs whitespace-nowrap tabular-nums ${
        overdue
          ? 'font-medium text-red-700 dark:text-red-400'
          : 'text-slate-600 dark:text-zinc-400'
      }`}
    >
      <Icon name={overdue ? 'alert' : 'calendar'} className="h-3.5 w-3.5" />
      {formatShortDueDate(task.dueDate)}
      {overdue ? <span className="sr-only"> Overdue</span> : null}
    </span>
  );
}

export function TaskCounts({
  task,
}: {
  task: Pick<Task, 'subtasks'> & { commentCount?: number };
}) {
  const total = task.subtasks?.length ?? 0;
  const done = task.subtasks?.filter((s) => s.completed).length ?? 0;
  const comments = task.commentCount ?? 0;
  return (
    <>
      {total > 0 ? (
        <span
          className={`inline-flex items-center gap-1 text-xs tabular-nums ${
            done === total
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-slate-600 dark:text-zinc-400'
          }`}
        >
          <Icon name="checklist" className="h-3.5 w-3.5" />
          <span aria-hidden="true">
            {done}/{total}
          </span>
          <span className="sr-only">
            {done} of {total} subtasks completed
          </span>
        </span>
      ) : null}
      {comments > 0 ? (
        <span className="inline-flex items-center gap-1 text-xs text-slate-600 tabular-nums dark:text-zinc-400">
          <Icon name="chat" className="h-3.5 w-3.5" />
          <span aria-hidden="true">{comments}</span>
          <span className="sr-only">
            {comments} {comments === 1 ? 'comment' : 'comments'}
          </span>
        </span>
      ) : null}
    </>
  );
}

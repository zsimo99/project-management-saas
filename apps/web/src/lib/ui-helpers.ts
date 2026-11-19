import type { CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import type { ProjectMember, Task, UserSummary } from './types';

const AVATAR_TONES = [
  'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200',
  'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200',
  'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200',
] as const;

export const LABEL_COLOR_PRESETS = [
  { hex: '#6366f1', name: 'Indigo' },
  { hex: '#0ea5e9', name: 'Sky' },
  { hex: '#10b981', name: 'Emerald' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#ef4444', name: 'Red' },
  { hex: '#ec4899', name: 'Pink' },
  { hex: '#8b5cf6', name: 'Violet' },
  { hex: '#64748b', name: 'Slate' },
] as const;

export function getInitials(
  name?: string | null,
  email?: string | null,
): string {
  const cleaned = name?.trim();
  if (cleaned) {
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  }
  const fallback = email?.trim();
  return fallback ? fallback[0].toUpperCase() : '?';
}

export function getAvatarToneClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function getLabelChipStyle(hexColor: string): CSSProperties {
  return {
    backgroundColor: `color-mix(in srgb, ${hexColor} 14%, transparent)`,
    borderColor: `color-mix(in srgb, ${hexColor} 38%, transparent)`,
  };
}

/**
 * Picks high-contrast foreground color (#0f172a or #ffffff) against a solid 6-digit hex swatch.
 */
export function getContrastTextForHex(hexColor: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hexColor.trim());
  if (!match) {
    return '#ffffff';
  }
  const value = parseInt(match[1], 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const luminance =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.35 ? '#0f172a' : '#ffffff';
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => unknown;
};

export function runWithViewTransition(update: () => void): void {
  if (typeof document === 'undefined') {
    update();
    return;
  }
  const doc = document as DocumentWithViewTransition;
  if (typeof doc.startViewTransition === 'function') {
    doc.startViewTransition(() => {
      flushSync(update);
    });
    return;
  }
  update();
}

export function resolveTaskAssignees(
  task: Pick<Task, 'assignees' | 'assignee' | 'assigneeId'>,
  members: ProjectMember[] = [],
): UserSummary[] {
  if (task.assignees && task.assignees.length > 0) {
    return task.assignees;
  }
  if (task.assignee) {
    return [task.assignee];
  }
  if (task.assigneeId) {
    const matched = members.find((m) => m.userId === task.assigneeId);
    if (matched) {
      return [matched.user];
    }
  }
  return [];
}

function getShortAssigneeName(user: UserSummary): string {
  const trimmed = user.name?.trim();
  if (trimmed) {
    return trimmed.split(/\s+/)[0];
  }
  return user.email;
}

export function formatAssigneesLabel(assignees: UserSummary[]): string {
  if (assignees.length === 0) {
    return 'Unassigned';
  }
  if (assignees.length === 1) {
    return assignees[0].name || assignees[0].email;
  }
  if (assignees.length === 2) {
    return `${getShortAssigneeName(assignees[0])}, ${getShortAssigneeName(assignees[1])}`;
  }
  return `${getShortAssigneeName(assignees[0])} +${assignees.length - 1}`;
}

export function dispatchOpenTaskEvent(
  projectId: string,
  taskId: string,
): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.dispatchEvent(
    new CustomEvent('app:open-task', { detail: { projectId, taskId } }),
  );
}


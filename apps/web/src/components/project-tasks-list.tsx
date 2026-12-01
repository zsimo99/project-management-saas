'use client';

import { useId, useMemo, useState } from 'react';
import {
  TASK_STATUS_COLUMNS,
} from '@/lib/permissions';
import type {
  ProjectMember,
  Task,
  TaskPriority,
  TaskStatus,
} from '@/lib/types';
import {
  formatAssigneesLabel,
  resolveTaskAssignees,
} from '@/lib/ui-helpers';
import {
  AvatarStack,
  DueDate,
  LabelTag,
  PriorityIcon,
  StatusIcon,
  StatusLabel,
  TaskCounts,
} from './task-bits';
import { Icon, SpinnerIcon } from './ui-icons';

type SortKey = 'title' | 'status' | 'priority' | 'assignee' | 'dueDate';
type SortDirection = 'ascending' | 'descending';

interface ProjectTasksListProps {
  tasks: Task[];
  members: ProjectMember[];
  canCreateTask: boolean;
  canUpdateTask: boolean;
  canDeleteTask: boolean;
  updatingTaskId: string | null;
  hasFilters: boolean;
  onResetFilters: () => void;
  onOpenCreateTask: (status?: TaskStatus) => void;
  onOpenTaskDetail: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onChangeTaskStatus: (task: Task, status: TaskStatus) => void;
}

const TEXT_COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

const STATUS_RANK: Record<TaskStatus, number> = {
  TODO: 0,
  IN_PROGRESS: 1,
  IN_REVIEW: 2,
  DONE: 3,
};

const PRIORITY_RANK: Record<TaskPriority, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  URGENT: 3,
};

const SORTABLE_COLUMNS: ReadonlyArray<{ key: SortKey; label: string }> = [
  { key: 'title', label: 'Title' },
  { key: 'status', label: 'Status' },
  { key: 'priority', label: 'Priority' },
  { key: 'assignee', label: 'Assignee' },
  { key: 'dueDate', label: 'Due Date' },
];

function SortArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="currentColor"
      className="sort-icon h-3.5 w-3.5 shrink-0"
    >
      <path
        fillRule="evenodd"
        d="M8 3.22a.75.75 0 0 1 .53.22l3.75 3.75a.75.75 0 1 1-1.06 1.06L8 5.03 4.78 8.25a.75.75 0 0 1-1.06-1.06l3.75-3.75A.75.75 0 0 1 8 3.22Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function ProjectTasksList({
  tasks,
  members,
  canCreateTask,
  canUpdateTask,
  canDeleteTask,
  updatingTaskId,
  hasFilters,
  onResetFilters,
  onOpenCreateTask,
  onOpenTaskDetail,
  onDeleteTask,
  onChangeTaskStatus,
}: ProjectTasksListProps) {
  const captionId = useId();
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>('ascending');
  const [sortAnnouncement, setSortAnnouncement] = useState('');

  const sortedTasks = useMemo(() => {
    const base = [...tasks];
    if (!sortKey) {
      return base.sort((a, b) => a.position - b.position);
    }

    const factor = sortDirection === 'ascending' ? 1 : -1;

    return base.sort((a, b) => {
      if (sortKey === 'title') {
        return factor * TEXT_COLLATOR.compare(a.title, b.title);
      }

      if (sortKey === 'status') {
        return factor * (STATUS_RANK[a.status] - STATUS_RANK[b.status]);
      }

      if (sortKey === 'priority') {
        return factor * (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
      }

      if (sortKey === 'assignee') {
        const aAssignees = resolveTaskAssignees(a, members);
        const bAssignees = resolveTaskAssignees(b, members);
        const aName = aAssignees.length > 0 ? formatAssigneesLabel(aAssignees) : '';
        const bName = bAssignees.length > 0 ? formatAssigneesLabel(bAssignees) : '';
        if (!aName && !bName) return 0;
        if (!aName) return 1;
        if (!bName) return -1;
        return factor * TEXT_COLLATOR.compare(aName, bName);
      }

      // sortKey === 'dueDate'
      const aTime = a.dueDate ? Date.parse(a.dueDate) : Number.NaN;
      const bTime = b.dueDate ? Date.parse(b.dueDate) : Number.NaN;
      const aInvalid = Number.isNaN(aTime);
      const bInvalid = Number.isNaN(bTime);
      if (aInvalid && bInvalid) return 0;
      if (aInvalid) return 1;
      if (bInvalid) return -1;
      return factor * (aTime - bTime);
    });
  }, [tasks, members, sortKey, sortDirection]);

  const handleSort = (key: SortKey, label: string) => {
    const nextDirection: SortDirection =
      sortKey === key && sortDirection === 'ascending'
        ? 'descending'
        : 'ascending';
    setSortKey(key);
    setSortDirection(nextDirection);
    setSortAnnouncement(
      `Sorted by ${label}, ${nextDirection}, ${sortedTasks.length} ${
        sortedTasks.length === 1 ? 'task' : 'tasks'
      }`,
    );
  };

  if (tasks.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-10 text-center dark:border-zinc-700 dark:bg-zinc-900/50">
        <p role="status" className="visually-hidden">
          {sortAnnouncement}
        </p>
        <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
          {hasFilters ? 'No tasks match these filters' : 'No tasks yet'}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
          {hasFilters
            ? 'Try adjusting your search query or filters.'
            : 'Create your first task to start tracking work in this project.'}
        </p>
        {hasFilters ? (
          <button
            type="button"
            onClick={onResetFilters}
            className="btn-interactive mt-4 inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            Reset filters
          </button>
        ) : canCreateTask ? (
          <button
            type="button"
            onClick={() => onOpenCreateTask('TODO')}
            className="btn-interactive mt-4 inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            + Create task
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <p role="status" className="visually-hidden">
        {sortAnnouncement}
      </p>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="sortable-table-wrapper relative overflow-x-auto rounded-xl border border-slate-200 bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-800 dark:bg-zinc-900 dark:focus-visible:outline-indigo-400"
      >
        <table className="text-left text-sm">
          <caption id={captionId} className="visually-hidden">
            Project tasks
          </caption>

          <thead className="border-b border-slate-200 bg-slate-50/95 text-xs font-medium text-slate-600 backdrop-blur-xs dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
            <tr className="border-b border-slate-200 dark:border-zinc-800">
              {SORTABLE_COLUMNS.map((col) => {
                const isSorted = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={isSorted ? sortDirection : undefined}
                    className="border-b border-slate-200 whitespace-nowrap dark:border-zinc-800"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(col.key, col.label)}
                      className="transition-colors hover:bg-slate-100/80 hover:text-slate-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 dark:hover:bg-zinc-900 dark:hover:text-zinc-100 dark:focus-visible:outline-indigo-400"
                    >
                      <span>{col.label}</span>
                      <SortArrowIcon />
                    </button>
                  </th>
                );
              })}
              <th
                scope="col"
                className="border-b border-slate-200 px-4 py-2 whitespace-nowrap dark:border-zinc-800"
              >
                Labels
              </th>
              <th
                scope="col"
                className="border-b border-slate-200 px-4 py-2 text-right whitespace-nowrap dark:border-zinc-800"
              >
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
            {sortedTasks.map((task) => {
              const isUpdating = updatingTaskId === task.id;
              const assignees = resolveTaskAssignees(task, members);
              const assigneesLabel = formatAssigneesLabel(assignees);
              const totalSubtasks = task.subtasks?.length ?? 0;
              const visibleLabels = (task.labels ?? []).slice(0, 2);
              const extraLabelsCount = Math.max(
                0,
                (task.labels?.length ?? 0) - visibleLabels.length,
              );

              return (
                <tr
                  key={task.id}
                  className="transition-colors hover:bg-slate-50/80 dark:hover:bg-zinc-800/35"
                >
                  <td className="max-w-xs px-4 py-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenTaskDetail(task)}
                        className="cursor-pointer rounded-sm text-left font-medium text-slate-900 underline-offset-4 hover:text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-50 dark:hover:text-indigo-300 dark:focus-visible:outline-indigo-400"
                      >
                        {task.title}
                      </button>

                      {totalSubtasks > 0 || task.commentCount > 0 ? (
                        <div className="mt-1 flex flex-wrap items-center gap-2.5">
                          <TaskCounts task={task} />
                        </div>
                      ) : null}
                    </div>
                  </td>

                  <td className="px-4 py-2 whitespace-nowrap">
                    {canUpdateTask ? (
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor={`list-status-${task.id}`}
                          className="visually-hidden"
                        >
                          Status for {task.title}
                        </label>
                        <StatusIcon status={task.status} className="h-3.5 w-3.5" />
                        <select
                          id={`list-status-${task.id}`}
                          value={task.status}
                          disabled={isUpdating}
                          onChange={(e) =>
                            onChangeTaskStatus(
                              task,
                              e.target.value as TaskStatus,
                            )
                          }
                          className="select-quiet -ml-1.5 min-h-8 cursor-pointer rounded-lg text-xs font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:min-h-11 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          {TASK_STATUS_COLUMNS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        {isUpdating ? (
                          <SpinnerIcon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        ) : null}
                      </div>
                    ) : (
                      <StatusLabel status={task.status} />
                    )}
                  </td>

                  <td className="px-4 py-2 whitespace-nowrap">
                    <PriorityIcon priority={task.priority} showLabel />
                  </td>

                  <td className="px-4 py-2 whitespace-nowrap">
                    {assignees.length > 0 ? (
                      <div
                        title={assignees.map((u) => u.name).join(', ')}
                        className="inline-flex items-center gap-2"
                      >
                        <AvatarStack users={assignees} />
                        <span className="text-xs font-medium text-slate-700 dark:text-zinc-200">
                          {assigneesLabel}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 dark:text-zinc-500">
                        Unassigned
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-2 whitespace-nowrap">
                    {task.dueDate ? (
                      <DueDate task={task} />
                    ) : (
                      <span className="text-xs text-slate-400 dark:text-zinc-500">
                        —
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-2">
                    {visibleLabels.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        {visibleLabels.map((label) => (
                          <LabelTag key={label.id} label={label} />
                        ))}
                        {extraLabelsCount > 0 ? (
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                            +{extraLabelsCount}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 dark:text-zinc-500">
                        —
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenTaskDetail(task)}
                        aria-label={`${canUpdateTask ? 'Edit' : 'View'} "${task.title}"`}
                        className="inline-flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 pointer-coarse:h-11 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                      >
                        {canUpdateTask ? 'Edit' : 'View'}
                      </button>
                      {canDeleteTask ? (
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task)}
                          aria-label={`Delete "${task.title}"`}
                          title="Delete task"
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-600 pointer-coarse:h-11 pointer-coarse:w-11 dark:text-zinc-400 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                        >
                          <Icon name="trash" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}


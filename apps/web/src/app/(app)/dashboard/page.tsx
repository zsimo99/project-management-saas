'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ApiError, dashboardApi } from '@/lib/api';
import {
  formatRelativeTime,
  formatTimestampDate,
  isTaskOverdue,
} from '@/lib/date';
import {
  TASK_PRIORITY_META,
  TASK_STATUS_COLUMNS,
  TASK_STATUS_META,
} from '@/lib/permissions';
import type { DashboardResponse, TaskPriority } from '@/lib/types';
import { formatActivityDetails, resolveTaskAssignees } from '@/lib/ui-helpers';
import { useAuthStore } from '@/store/auth-store';
import {
  Avatar,
  AvatarStack,
  DueDate,
  LabelTag,
  PriorityIcon,
  ProjectGlyph,
  StatusIcon,
} from '@/components/task-bits';
import { ErrorIcon, SpinnerIcon } from '@/components/ui-icons';

type MyTasksFilter = 'all' | 'active' | 'overdue' | 'done';

const PRIORITY_BREAKDOWN_ORDER: readonly TaskPriority[] = [
  'URGENT',
  'HIGH',
  'MEDIUM',
  'LOW',
];

function greeting(name?: string): string {
  const hour = new Date().getHours();
  const part =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = name?.trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

function focusSummary(overdue: number, dueSoon: number): string {
  const tasks = (n: number) => `${n} ${n === 1 ? 'task' : 'tasks'}`;
  if (overdue > 0 && dueSoon > 0) {
    return `You have ${tasks(overdue)} overdue and ${dueSoon} due in the next 7 days.`;
  }
  if (overdue > 0) {
    return `You have ${tasks(overdue)} overdue.`;
  }
  if (dueSoon > 0) {
    return `You have ${tasks(dueSoon)} due in the next 7 days.`;
  }
  return 'Nothing is due in the next 7 days.';
}

function Breakdown({
  title,
  rows,
}: {
  title: string;
  rows: Array<{
    key: string;
    label: string;
    count: number;
    fill: string;
    icon: ReactNode;
  }>;
}) {
  const headingId = useId();
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section aria-labelledby={headingId}>
      <h2
        id={headingId}
        className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-zinc-50"
      >
        {title}
      </h2>
      <dl className="space-y-1.5">
        {rows.map((row) => (
          <div
            key={row.key}
            className="grid grid-cols-[6.75rem_1fr_1.5rem] items-center gap-2 text-xs"
          >
            <dt className="flex items-center gap-2 text-slate-700 dark:text-zinc-300">
              {/* The label beside it says the same thing */}
              <span aria-hidden="true" className="inline-flex">
                {row.icon}
              </span>
              {row.label}
            </dt>
            <dd aria-hidden="true" className="h-2">
              <div
                className={`h-full rounded-r ${row.fill}`}
                style={{ width: `${(row.count / max) * 100}%` }}
              />
            </dd>
            <dd className="text-right text-slate-700 tabular-nums dark:text-zinc-300">
              {row.count}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function DashboardContent() {
  const user = useAuthStore((s) => s.user);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tasksFilter, setTasksFilter] = useState<MyTasksFilter>('all');
  const [isLoadingMoreActivity, setIsLoadingMoreActivity] = useState(false);
  const [activityLoadError, setActivityLoadError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const controller = new AbortController();

    async function loadDashboard() {
      try {
        const res = await dashboardApi.get(controller.signal);
        if (!controller.signal.aborted) {
          setData(res);
          setError(null);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : 'Failed to load your dashboard.',
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadDashboard();

    return () => {
      controller.abort();
    };
  }, []);

  const handleRetry = async () => {
    setIsLoading(true);
    setError(null);
    setActivityLoadError(null);
    try {
      const res = await dashboardApi.get();
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to load your dashboard.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadMoreActivity = async () => {
    if (!data || isLoadingMoreActivity) {
      return;
    }
    setIsLoadingMoreActivity(true);
    setActivityLoadError(null);
    try {
      const page = await dashboardApi.listActivity(
        data.recentActivity.length,
        10,
      );
      setData((prev) => {
        if (!prev) {
          return prev;
        }
        const existingIds = new Set(prev.recentActivity.map((a) => a.id));
        const nextItems = page.items.filter((a) => !existingIds.has(a.id));
        return {
          ...prev,
          recentActivity: [...prev.recentActivity, ...nextItems],
          recentActivityHasMore: page.hasMore,
        };
      });
    } catch (err) {
      setActivityLoadError(
        err instanceof ApiError
          ? err.message
          : 'Failed to load more activity.',
      );
    } finally {
      setIsLoadingMoreActivity(false);
    }
  };

  if (isLoading) {
    return (
      <main className="w-full flex-1 px-4 py-6 sm:px-6">
        <div
          aria-live="polite"
          className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-zinc-400"
        >
          <SpinnerIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>Loading your dashboard...</span>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-300 bg-red-50 p-5 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <ErrorIcon />
            <span>{error || 'Dashboard data unavailable.'}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleRetry()}
            className="inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-sm font-medium text-red-800 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-red-700 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  const { summary, myTasks, recentActivity } = data;

  const activeTasksCount = myTasks.filter((t) => t.status !== 'DONE').length;
  const overdueTasksList = myTasks.filter((t) =>
    isTaskOverdue(t.dueDate, t.status),
  );
  const doneTasksCount = myTasks.filter((t) => t.status === 'DONE').length;

  // Open work first; finished tasks keep their order below it
  const orderedTasks = [...myTasks].sort(
    (a, b) => Number(a.status === 'DONE') - Number(b.status === 'DONE'),
  );
  const filteredMyTasks = orderedTasks.filter((task) => {
    if (tasksFilter === 'active') {
      return task.status !== 'DONE';
    }
    if (tasksFilter === 'overdue') {
      return isTaskOverdue(task.dueDate, task.status);
    }
    if (tasksFilter === 'done') {
      return task.status === 'DONE';
    }
    return true;
  });

  const filterTabs: ReadonlyArray<{
    key: MyTasksFilter;
    label: string;
    count: number;
  }> = [
    { key: 'all', label: 'All', count: myTasks.length },
    { key: 'active', label: 'Active', count: activeTasksCount },
    { key: 'overdue', label: 'Overdue', count: overdueTasksList.length },
    { key: 'done', label: 'Done', count: doneTasksCount },
  ];

  return (
    <main className="w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
      <div className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
          {greeting(user?.name)}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
          {focusSummary(summary.overdueTasks, summary.dueSoonTasks)}
        </p>
      </div>

      <section aria-label="Workspace summary" className="mb-8">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-800">
          {(
            [
              ['Assigned to me', summary.totalAssignedTasks, ''],
              [
                'Overdue',
                summary.overdueTasks,
                summary.overdueTasks > 0
                  ? 'text-red-700 dark:text-red-400'
                  : '',
              ],
              ['Due in 7 days', summary.dueSoonTasks, ''],
              ['Completed', summary.completedAssignedTasks, ''],
            ] as const
          ).map(([label, value, tone]) => (
            <div
              key={label}
              className="flex flex-col bg-white px-4 py-3 dark:bg-zinc-900"
            >
              <dt className="order-2 text-xs text-slate-600 dark:text-zinc-400">
                {label}
              </dt>
              <dd
                className={`text-2xl font-semibold tracking-tight ${tone || 'text-slate-900 dark:text-zinc-50'}`}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="my-tasks-heading" className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <h2
              id="my-tasks-heading"
              className="text-sm font-semibold text-slate-900 dark:text-zinc-50"
            >
              My Tasks
            </h2>

            <div
              role="group"
              aria-label="Filter assigned tasks"
              className="inline-flex flex-wrap gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-zinc-950"
            >
              {filterTabs.map((tab) => {
                const active = tasksFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTasksFilter(tab.key)}
                    className={`inline-flex min-h-7 pointer-coarse:min-h-10 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                        : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="tabular-nums text-slate-500 dark:text-zinc-400">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredMyTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center dark:border-zinc-800">
              <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">
                {myTasks.length === 0
                  ? 'No tasks assigned to you yet'
                  : `No ${tasksFilter} tasks`}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {myTasks.length === 0
                  ? 'Tasks assigned to you in any project will appear here.'
                  : 'Switch filter tabs above to view your other tasks.'}
              </p>
            </div>
          ) : (
            <ul
              role="list"
              className="divide-y divide-slate-200 border-y border-slate-200 dark:divide-zinc-800 dark:border-zinc-800"
            >
              {filteredMyTasks.map((task) => (
                <li
                  key={task.id}
                  className="relative -mx-2 flex items-center gap-3 px-2 py-2.5 hover:bg-slate-50 dark:hover:bg-zinc-800/50"
                >
                  <span
                    title={TASK_STATUS_META[task.status].label}
                    className="inline-flex"
                  >
                    <StatusIcon status={task.status} />
                    <span className="sr-only">
                      {TASK_STATUS_META[task.status].label}
                    </span>
                  </span>

                  <div className="min-w-0 flex-1 gap-x-3 sm:flex sm:items-center">
                    <Link
                      href={`/projects/${encodeURIComponent(task.projectId)}?task=${encodeURIComponent(task.id)}`}
                      className={`block min-w-0 truncate text-[13px] font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-indigo-600 ${
                        task.status === 'DONE'
                          ? 'text-slate-500 dark:text-zinc-400'
                          : 'text-slate-900 dark:text-zinc-50'
                      }`}
                    >
                      {task.title}
                    </Link>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-slate-500 sm:mt-0 sm:shrink-0 dark:text-zinc-400">
                      <ProjectGlyph
                        name={task.project.name}
                        className="h-4 w-4 rounded text-[9px]"
                      />
                      <span className="truncate">{task.project.name}</span>
                    </span>
                  </div>

                  <div className="hidden items-center gap-3 md:flex">
                    {(task.labels ?? []).slice(0, 2).map((label) => (
                      <LabelTag key={label.id} label={label} />
                    ))}
                  </div>
                  <PriorityIcon priority={task.priority} />
                  <span className="flex w-16 justify-end">
                    <DueDate task={task} />
                  </span>
                  <span className="hidden w-14 justify-end sm:flex">
                    <AvatarStack
                      users={resolveTaskAssignees(task)}
                      max={2}
                      size="xs"
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-8">
          <Breakdown
            title="Workspace Tasks by Status"
            rows={TASK_STATUS_COLUMNS.map((col) => ({
              key: col.value,
              label: col.label,
              count: summary.workspaceByStatus[col.value] ?? 0,
              fill: col.accentClass,
              icon: <StatusIcon status={col.value} className="h-3.5 w-3.5" />,
            }))}
          />
          <Breakdown
            title="My Tasks by Priority"
            rows={PRIORITY_BREAKDOWN_ORDER.map((priority) => ({
              key: priority,
              label: TASK_PRIORITY_META[priority].label,
              count: summary.assignedByPriority[priority] ?? 0,
              fill: 'bg-indigo-600 dark:bg-indigo-500',
              icon: <PriorityIcon priority={priority} />,
            }))}
          />

        <section aria-labelledby="recent-activity-heading">
          <h2
            id="recent-activity-heading"
            className="mb-3 text-sm font-semibold text-slate-900 dark:text-zinc-50"
          >
            Recent Activity
          </h2>

          {recentActivity.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              No recent activity across your projects yet.
            </p>
          ) : (
            <div className="space-y-4">
              <ol role="list" className="space-y-3.5">
                {recentActivity.map((item) => (
                  <li key={item.id} className="flex items-start gap-2.5">
                    <Avatar user={item.actor} className="mt-0.5" />

                    <div className="min-w-0 flex-1">
                      <p className="text-xs leading-snug text-slate-700 dark:text-zinc-300">
                        <span className="font-semibold text-slate-900 dark:text-zinc-100">
                          {item.actor.name}
                        </span>{' '}
                        {formatActivityDetails(item.details)}{' '}
                        <span className="text-slate-500 dark:text-zinc-400">
                          on
                        </span>{' '}
                        <Link
                          href={`/projects/${encodeURIComponent(item.projectId)}?task=${encodeURIComponent(item.taskId)}`}
                          className="rounded-sm font-medium text-slate-900 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-100"
                        >
                          {item.task.title}
                        </Link>
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                        <span className="truncate font-medium text-slate-600 dark:text-zinc-300">
                          {item.project.name}
                        </span>
                        <span aria-hidden="true">•</span>
                        <span title={formatTimestampDate(item.createdAt)}>
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>

              {activityLoadError ? (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {activityLoadError}
                </p>
              ) : null}

              {data.recentActivityHasMore ? (
                <button
                  type="button"
                  disabled={isLoadingMoreActivity}
                  onClick={() => void handleLoadMoreActivity()}
                  className="btn-interactive inline-flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  {isLoadingMoreActivity ? (
                    <SpinnerIcon className="h-3.5 w-3.5" />
                  ) : null}
                  <span>
                    {isLoadingMoreActivity ? 'Loading...' : 'Load more'}
                  </span>
                </button>
              ) : null}
            </div>
          )}
        </section>
        </div>
      </div>
    </main>
  );
}

export default function DashboardPage() {
  return (
    <DashboardContent />
  );
}


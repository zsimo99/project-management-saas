'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError, dashboardApi } from '@/lib/api';
import {
  formatDueDate,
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
import {
  getAvatarToneClass,
  getInitials,
  getLabelChipStyle,
  resolveTaskAssignees,
} from '@/lib/ui-helpers';
import { RequireAuth } from '@/components/require-auth';
import { ErrorIcon, SpinnerIcon } from '@/components/ui-icons';

type MyTasksFilter = 'all' | 'active' | 'overdue' | 'done';

const PRIORITY_BREAKDOWN_ORDER: readonly TaskPriority[] = [
  'URGENT',
  'HIGH',
  'MEDIUM',
  'LOW',
];

function DashboardContent() {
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
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
        <div
          aria-live="polite"
          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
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
            className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-sm font-medium text-red-800 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-red-700 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  const { summary, myTasks, recentActivity } = data;

  const totalWorkspaceTasks = Object.values(summary.workspaceByStatus).reduce(
    (sum, n) => sum + n,
    0,
  );
  const totalPriorityTasks = Object.values(summary.assignedByPriority).reduce(
    (sum, n) => sum + n,
    0,
  );

  const activeTasksCount = myTasks.filter((t) => t.status !== 'DONE').length;
  const overdueTasksList = myTasks.filter((t) =>
    isTaskOverdue(t.dueDate, t.status),
  );
  const doneTasksCount = myTasks.filter((t) => t.status === 'DONE').length;

  const filteredMyTasks = myTasks.filter((task) => {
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
    <main className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-zinc-50">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
            Track your assigned tasks, deadlines, and activity across projects.
          </p>
        </div>

        <Link
          href="/projects"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-xs transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-indigo-400"
        >
          <span>Browse projects</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      {/* Summary KPI Cards */}
      <section
        aria-label="Workspace summary"
        className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5"
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-zinc-400">
            Active Projects
          </p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900 dark:text-zinc-50">
            {summary.totalProjects}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-zinc-400">
            My Tasks
          </p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
            {summary.totalAssignedTasks}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-zinc-400">
            Completed
          </p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.completedAssignedTasks}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-xs ${
            summary.overdueTasks > 0
              ? 'border-red-200 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/30'
              : 'border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
          }`}
        >
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-zinc-400">
            Overdue
          </p>
          <p
            className={`mt-2 text-3xl font-semibold tabular-nums ${
              summary.overdueTasks > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-slate-900 dark:text-zinc-50'
            }`}
          >
            {summary.overdueTasks}
          </p>
        </div>

        <div
          className={`col-span-2 rounded-2xl border p-4 shadow-xs sm:col-span-1 ${
            summary.dueSoonTasks > 0
              ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/25'
              : 'border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
          }`}
        >
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-zinc-400">
            Due in 7 Days
          </p>
          <p
            className={`mt-2 text-3xl font-semibold tabular-nums ${
              summary.dueSoonTasks > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-slate-900 dark:text-zinc-50'
            }`}
          >
            {summary.dueSoonTasks}
          </p>
        </div>
      </section>

      {/* Analytics Breakdown Cards */}
      <section
        aria-label="Task analytics"
        className="grid gap-6 lg:grid-cols-2"
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-50">
              Workspace Tasks by Status
            </h2>
            <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-zinc-400">
              {totalWorkspaceTasks} total
            </span>
          </div>

          <div className="space-y-3.5">
            {TASK_STATUS_COLUMNS.map((col) => {
              const count = summary.workspaceByStatus[col.value] ?? 0;
              const pct =
                totalWorkspaceTasks > 0
                  ? Math.round((count / totalWorkspaceTasks) * 100)
                  : 0;
              return (
                <div key={col.value} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-zinc-300">
                      {col.label}
                    </span>
                    <span className="tabular-nums text-slate-500 dark:text-zinc-400">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800"
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${col.accentClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-50">
              My Tasks by Priority
            </h2>
            <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-zinc-400">
              {totalPriorityTasks} assigned
            </span>
          </div>

          <div className="space-y-3.5">
            {PRIORITY_BREAKDOWN_ORDER.map((priority) => {
              const meta = TASK_PRIORITY_META[priority];
              const count = summary.assignedByPriority[priority] ?? 0;
              const pct =
                totalPriorityTasks > 0
                  ? Math.round((count / totalPriorityTasks) * 100)
                  : 0;
              return (
                <div key={priority} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-zinc-300">
                      {meta.label}
                    </span>
                    <span className="tabular-nums text-slate-500 dark:text-zinc-400">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800"
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${meta.barClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* My Tasks + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section
          aria-labelledby="my-tasks-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2
              id="my-tasks-heading"
              className="text-base font-semibold text-slate-900 dark:text-zinc-50"
            >
              My Tasks
            </h2>

            <div
              role="group"
              aria-label="Filter assigned tasks"
              className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-zinc-800 dark:bg-zinc-950"
            >
              {filterTabs.map((tab) => {
                const active = tasksFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTasksFilter(tab.key)}
                    className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                        : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="rounded-full bg-slate-200/70 px-1.5 py-0.25 text-[10px] tabular-nums text-slate-700 dark:bg-zinc-700 dark:text-zinc-200">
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
            <ul role="list" className="divide-y divide-slate-100 dark:divide-zinc-800/80">
              {filteredMyTasks.map((task) => {
                const statusMeta = TASK_STATUS_META[task.status];
                const priorityMeta = TASK_PRIORITY_META[task.priority];
                const overdue = isTaskOverdue(task.dueDate, task.status);
                const totalSubtasks = task.subtasks?.length ?? 0;
                const completedSubtasks =
                  task.subtasks?.filter((st) => st.completed).length ?? 0;
                const assignees = resolveTaskAssignees(task);
                const visibleAssignees = assignees.slice(0, 3);
                const extraAssignees = Math.max(
                  0,
                  assignees.length - visibleAssignees.length,
                );
                const visibleLabels = (task.labels ?? []).slice(0, 3);
                const extraLabels = Math.max(
                  0,
                  (task.labels?.length ?? 0) - visibleLabels.length,
                );

                return (
                  <li
                    key={task.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3.5 first:pt-1 last:pb-1"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/projects/${encodeURIComponent(task.projectId)}?task=${encodeURIComponent(task.id)}`}
                          className="rounded-sm text-sm font-semibold text-slate-900 underline-offset-4 hover:text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-50 dark:hover:text-indigo-300"
                        >
                          {task.title}
                        </Link>
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                          {task.project.name}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityMeta.badgeClass}`}
                        >
                          {priorityMeta.label}
                        </span>

                        {visibleLabels.map((label) => (
                          <span
                            key={label.id}
                            style={getLabelChipStyle(label.color)}
                            className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium text-slate-900 dark:text-zinc-100"
                          >
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: label.color }}
                            />
                            <span>{label.name}</span>
                          </span>
                        ))}
                        {extraLabels > 0 ? (
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                            +{extraLabels}
                          </span>
                        ) : null}

                        {totalSubtasks > 0 ? (
                          <span className="text-[11px] font-medium tabular-nums text-slate-500 dark:text-zinc-400">
                            ☑ {completedSubtasks}/{totalSubtasks}
                          </span>
                        ) : null}

                        {assignees.length > 1 ? (
                          <span
                            title={`Shared with: ${assignees.map((u) => u.name).join(', ')}`}
                            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-0.25 pr-2 pl-1 text-[11px] font-medium text-slate-600 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300"
                          >
                            <span className="flex -space-x-1">
                              {visibleAssignees.map((assignee) => (
                                <span
                                  key={assignee.id}
                                  aria-hidden="true"
                                  className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-bold ring-1 ring-white dark:ring-zinc-900 ${getAvatarToneClass(
                                    assignee.id,
                                  )}`}
                                >
                                  {getInitials(assignee.name, assignee.email)}
                                </span>
                              ))}
                              {extraAssignees > 0 ? (
                                <span
                                  aria-hidden="true"
                                  className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[8px] font-bold text-slate-700 ring-1 ring-white dark:bg-zinc-700 dark:text-zinc-200 dark:ring-zinc-900"
                                >
                                  +{extraAssignees}
                                </span>
                              ) : null}
                            </span>
                            <span>{assignees.length} assignees</span>
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1 text-xs">
                      {task.dueDate ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                            overdue
                              ? 'border border-red-300 bg-red-50 text-red-700 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300'
                          }`}
                        >
                          <span>{formatDueDate(task.dueDate)}</span>
                          {overdue ? (
                            <span className="font-semibold">• Overdue</span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-zinc-500">
                          No due date
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="recent-activity-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
        >
          <h2
            id="recent-activity-heading"
            className="mb-4 text-base font-semibold text-slate-900 dark:text-zinc-50"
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
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${getAvatarToneClass(
                        item.actorId,
                      )}`}
                    >
                      {getInitials(item.actor.name, item.actor.email)}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs leading-snug text-slate-700 dark:text-zinc-300">
                        <span className="font-semibold text-slate-900 dark:text-zinc-100">
                          {item.actor.name}
                        </span>{' '}
                        {item.details}{' '}
                        <span className="text-slate-500 dark:text-zinc-400">
                          on
                        </span>{' '}
                        <Link
                          href={`/projects/${encodeURIComponent(item.projectId)}?task=${encodeURIComponent(item.taskId)}`}
                          className="rounded-sm font-medium text-indigo-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-indigo-400"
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
    </main>
  );
}

export default function DashboardPage() {
  return (
    <RequireAuth>
      <DashboardContent />
    </RequireAuth>
  );
}


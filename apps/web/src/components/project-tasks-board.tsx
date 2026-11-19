'use client';

import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { formatDueDate, isTaskOverdue } from '@/lib/date';
import { TASK_PRIORITY_META, TASK_STATUS_COLUMNS } from '@/lib/permissions';
import type {
  Label,
  ProjectMember,
  Task,
  TaskPriority,
  TaskStatus,
} from '@/lib/types';
import {
  formatAssigneesLabel,
  getAvatarToneClass,
  getInitials,
  getLabelChipStyle,
  resolveTaskAssignees,
} from '@/lib/ui-helpers';
import { SpinnerIcon } from './ui-icons';

export type TaskViewMode = 'board' | 'list';

interface ProjectTasksToolbarProps {
  members: ProjectMember[];
  labels: Label[];
  isFiltering: boolean;
  searchQuery: string;
  priorityFilter: TaskPriority | '';
  assigneeFilter: string;
  labelFilter: string;
  viewMode: TaskViewMode;
  canUpdateTask: boolean;
  hasTasks: boolean;
  onChangeSearchQuery: (query: string) => void;
  onChangePriorityFilter: (priority: TaskPriority | '') => void;
  onChangeAssigneeFilter: (assigneeId: string) => void;
  onChangeLabelFilter: (labelId: string) => void;
  onChangeViewMode: (mode: TaskViewMode) => void;
  onResetFilters: () => void;
}

interface ProjectTasksBoardProps {
  tasks: Task[];
  members: ProjectMember[];
  hasFilters: boolean;
  canCreateTask: boolean;
  canUpdateTask: boolean;
  canDeleteTask: boolean;
  updatingTaskId: string | null;
  onResetFilters: () => void;
  onOpenCreateTask: (status?: TaskStatus) => void;
  onOpenTaskDetail: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onMoveTask: (task: Task, status: TaskStatus, position: number) => void;
}

interface DragSession {
  task: Task;
  pointerId: number;
  startX: number;
  startY: number;
  originColumn: TaskStatus;
  handleEl: HTMLButtonElement;
}

interface DragVisualState {
  taskId: string;
  offsetX: number;
  offsetY: number;
  hoveredStatus: TaskStatus | null;
  insertIndex: number | null;
  originStatus: TaskStatus;
  isNoOp: boolean;
}

interface DropTargetResult {
  status: TaskStatus;
  insertIndex: number;
  remaining: Task[];
  isNoOp: boolean;
}

type TaskCardStyle = CSSProperties & {
  viewTransitionName?: string;
};

function groupTasksByStatus(tasks: Task[]): Record<TaskStatus, Task[]> {
  const grouped: Record<TaskStatus, Task[]> = {
    TODO: [],
    IN_PROGRESS: [],
    IN_REVIEW: [],
    DONE: [],
  };
  for (const task of tasks) {
    grouped[task.status].push(task);
  }
  for (const col of TASK_STATUS_COLUMNS) {
    grouped[col.value].sort((a, b) => {
      if (a.position !== b.position) {
        return a.position - b.position;
      }
      return a.createdAt.localeCompare(b.createdAt);
    });
  }
  return grouped;
}

function getColumnLabel(status: TaskStatus): string {
  return (
    TASK_STATUS_COLUMNS.find((col) => col.value === status)?.label ?? status
  );
}

function isTaskStatus(value: string | undefined): value is TaskStatus {
  return (
    value === 'TODO' ||
    value === 'IN_PROGRESS' ||
    value === 'IN_REVIEW' ||
    value === 'DONE'
  );
}

function computeFractionalPosition(
  remaining: Task[],
  insertIndex: number,
): number {
  if (remaining.length === 0) {
    return 1000;
  }
  if (insertIndex <= 0) {
    return remaining[0].position - 1000;
  }
  if (insertIndex >= remaining.length) {
    return remaining[remaining.length - 1].position + 1000;
  }
  return (
    (remaining[insertIndex - 1].position + remaining[insertIndex].position) / 2
  );
}

function findDropTargetAtPoint(
  clientX: number,
  clientY: number,
  draggedTask: Task,
  grouped: Record<TaskStatus, Task[]>,
): DropTargetResult | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const hit = document.elementFromPoint(clientX, clientY);
  const columnEl = hit?.closest<HTMLElement>('[data-status-column]');
  const status = columnEl?.dataset.statusColumn;
  if (!columnEl || !isTaskStatus(status)) {
    return null;
  }

  const columnTasks = grouped[status];
  const remaining = columnTasks.filter((t) => t.id !== draggedTask.id);
  const cardNodes = Array.from(
    columnEl.querySelectorAll<HTMLElement>('[data-task-card-id]'),
  ).filter((el) => el.dataset.taskCardId !== draggedTask.id);

  let insertIndex = cardNodes.length;
  for (let i = 0; i < cardNodes.length; i += 1) {
    const rect = cardNodes[i].getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    if (clientY < midpoint) {
      insertIndex = i;
      break;
    }
  }

  const originIndex =
    status === draggedTask.status
      ? columnTasks.findIndex((t) => t.id === draggedTask.id)
      : -1;
  const isNoOp =
    status === draggedTask.status &&
    originIndex !== -1 &&
    insertIndex === originIndex;

  return {
    status,
    insertIndex,
    remaining,
    isNoOp,
  };
}

function releaseDragCapture(session: DragSession): void {
  try {
    if (session.handleEl.hasPointerCapture?.(session.pointerId)) {
      session.handleEl.releasePointerCapture(session.pointerId);
    }
  } catch {
    // Ignore errors if capture was already released or element detached
  }
}

function InsertionBar() {
  return (
    <li
      aria-hidden="true"
      className="pointer-events-none relative -my-1.5 h-0 overflow-visible"
    >
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-indigo-500 shadow-[0_0_0_3px_rgba(99,102,241,0.2)] dark:bg-indigo-400 dark:shadow-[0_0_0_3px_rgba(129,140,248,0.22)]" />
    </li>
  );
}

export function ProjectTasksToolbar({
  members,
  labels,
  isFiltering,
  searchQuery,
  priorityFilter,
  assigneeFilter,
  labelFilter,
  viewMode,
  canUpdateTask,
  hasTasks,
  onChangeSearchQuery,
  onChangePriorityFilter,
  onChangeAssigneeFilter,
  onChangeLabelFilter,
  onChangeViewMode,
  onResetFilters,
}: ProjectTasksToolbarProps) {
  const searchInputId = useId();
  const prioritySelectId = useId();
  const assigneeSelectId = useId();
  const labelSelectId = useId();

  const hasFilters = Boolean(
    searchQuery.trim() || priorityFilter || assigneeFilter || labelFilter,
  );

  return (
    <search
      aria-label="Filter tasks"
      className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900/90"
    >
      <div className="flex flex-1 flex-wrap items-end gap-3">
        <div className="min-w-52 flex-1 sm:max-w-64">
          <label
            htmlFor={searchInputId}
            className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-zinc-400"
          >
            Search
          </label>
          <div className="relative flex items-center">
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400 dark:text-zinc-500"
            >
              <path
                fillRule="evenodd"
                d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
                clipRule="evenodd"
              />
            </svg>
            <input
              id={searchInputId}
              type="search"
              placeholder="Filter by title or notes..."
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              className="min-h-10 w-full rounded-xl border border-slate-300 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:hover:border-zinc-600 dark:focus-visible:outline-indigo-400"
            />
          </div>
        </div>

        <div className="min-w-36">
          <label
            htmlFor={prioritySelectId}
            className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-zinc-400"
          >
            Priority
          </label>
          <select
            id={prioritySelectId}
            value={priorityFilter}
            onChange={(e) =>
              onChangePriorityFilter(e.target.value as TaskPriority | '')
            }
            className="min-h-10 w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 transition-colors hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:hover:border-zinc-600 dark:focus-visible:outline-indigo-400"
          >
            <option value="">All priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>

        <div className="min-w-44">
          <label
            htmlFor={assigneeSelectId}
            className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-zinc-400"
          >
            Assignee
          </label>
          <select
            id={assigneeSelectId}
            value={assigneeFilter}
            onChange={(e) => onChangeAssigneeFilter(e.target.value)}
            className="min-h-10 w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 transition-colors hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:hover:border-zinc-600 dark:focus-visible:outline-indigo-400"
          >
            <option value="">All assignees</option>
            {members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.user.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-40">
          <label
            htmlFor={labelSelectId}
            className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-zinc-400"
          >
            Label
          </label>
          <select
            id={labelSelectId}
            value={labelFilter}
            onChange={(e) => onChangeLabelFilter(e.target.value)}
            className="min-h-10 w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 transition-colors hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:hover:border-zinc-600 dark:focus-visible:outline-indigo-400"
          >
            <option value="">All labels</option>
            {labels.map((label) => (
              <option key={label.id} value={label.id}>
                {label.name}
              </option>
            ))}
          </select>
        </div>

        {hasFilters ? (
          <button
            type="button"
            onClick={onResetFilters}
            className="btn-interactive min-h-10 cursor-pointer rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {isFiltering ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs text-indigo-700 dark:border-indigo-900/70 dark:bg-indigo-950/60 dark:text-indigo-300">
            <SpinnerIcon className="h-3.5 w-3.5" />
            <span>Updating...</span>
          </div>
        ) : viewMode === 'board' && canUpdateTask && hasTasks ? (
          <div className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 xl:inline-flex dark:border-zinc-800 dark:bg-zinc-950/70 dark:text-zinc-400">
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="currentColor"
              className="h-3.5 w-3.5 text-slate-400 dark:text-zinc-500"
            >
              <circle cx="5.5" cy="3.5" r="1.25" />
              <circle cx="10.5" cy="3.5" r="1.25" />
              <circle cx="5.5" cy="8" r="1.25" />
              <circle cx="10.5" cy="8" r="1.25" />
              <circle cx="5.5" cy="12.5" r="1.25" />
              <circle cx="10.5" cy="12.5" r="1.25" />
            </svg>
            <span>Drag handle to reorder or move columns</span>
          </div>
        ) : null}

        <div
          role="group"
          aria-label="View mode"
          className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'board'}
            onClick={() => onChangeViewMode('board')}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
              viewMode === 'board'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="currentColor"
              className="h-3.5 w-3.5"
            >
              <rect x="1.5" y="2" width="3.5" height="12" rx="1" />
              <rect x="6.25" y="2" width="3.5" height="9" rx="1" />
              <rect x="11" y="2" width="3.5" height="10.5" rx="1" />
            </svg>
            <span>Board</span>
          </button>

          <button
            type="button"
            aria-pressed={viewMode === 'list'}
            onClick={() => onChangeViewMode('list')}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
              viewMode === 'list'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="currentColor"
              className="h-3.5 w-3.5"
            >
              <path
                fillRule="evenodd"
                d="M2 3.75A.75.75 0 0 1 2.75 3h10.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 3.75ZM2 8a.75.75 0 0 1 .75-.75h10.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 8Zm0 4.25a.75.75 0 0 1 .75-.75h10.5a.75.75 0 0 1 0 1.5H2.75a.75.75 0 0 1-.75-.75Z"
                clipRule="evenodd"
              />
            </svg>
            <span>List</span>
          </button>
        </div>
      </div>
    </search>
  );
}

export function ProjectTasksBoard({
  tasks,
  members,
  hasFilters,
  canCreateTask,
  canUpdateTask,
  canDeleteTask,
  updatingTaskId,
  onResetFilters,
  onOpenCreateTask,
  onOpenTaskDetail,
  onDeleteTask,
  onMoveTask,
}: ProjectTasksBoardProps) {
  const dragSessionRef = useRef<DragSession | null>(null);
  const groupedRef = useRef<Record<TaskStatus, Task[]>>({
    TODO: [],
    IN_PROGRESS: [],
    IN_REVIEW: [],
    DONE: [],
  });
  const [dragVisual, setDragVisual] = useState<DragVisualState | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const grouped = useMemo(() => groupTasksByStatus(tasks), [tasks]);

  useEffect(() => {
    groupedRef.current = grouped;
  }, [grouped]);

  const activeDraggedTaskId = dragVisual?.taskId ?? null;

  useEffect(() => {
    return () => {
      document.documentElement.classList.remove('is-dragging-task');
    };
  }, []);

  useEffect(() => {
    if (!activeDraggedTaskId) {
      return;
    }

    const handleWindowPointerMove = (event: globalThis.PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || event.pointerId !== session.pointerId) {
        return;
      }
      const offsetX = event.clientX - session.startX;
      const offsetY = event.clientY - session.startY;
      const target = findDropTargetAtPoint(
        event.clientX,
        event.clientY,
        session.task,
        groupedRef.current,
      );

      setDragVisual({
        taskId: session.task.id,
        offsetX,
        offsetY,
        hoveredStatus: target?.status ?? null,
        insertIndex: target?.insertIndex ?? null,
        originStatus: session.originColumn,
        isNoOp: target?.isNoOp ?? true,
      });
    };

    const finishDrag = (
      event: globalThis.PointerEvent,
      commitDrop: boolean,
    ) => {
      const session = dragSessionRef.current;
      if (!session || event.pointerId !== session.pointerId) {
        return;
      }
      dragSessionRef.current = null;
      releaseDragCapture(session);
      document.documentElement.classList.remove('is-dragging-task');

      const target = commitDrop
        ? findDropTargetAtPoint(
            event.clientX,
            event.clientY,
            session.task,
            groupedRef.current,
          )
        : null;

      setDragVisual(null);

      if (commitDrop && target && !target.isNoOp) {
        const nextPosition = computeFractionalPosition(
          target.remaining,
          target.insertIndex,
        );
        if (target.status !== session.task.status) {
          setLiveAnnouncement(
            `Moved task "${session.task.title}" to ${getColumnLabel(target.status)}.`,
          );
        } else {
          setLiveAnnouncement(
            `Reordered task "${session.task.title}" to position ${target.insertIndex + 1} in ${getColumnLabel(target.status)}.`,
          );
        }
        onMoveTask(session.task, target.status, nextPosition);
      } else if (!commitDrop) {
        setLiveAnnouncement(`Cancelled moving task "${session.task.title}".`);
      }
    };

    const handleWindowPointerUp = (event: globalThis.PointerEvent) => {
      finishDrag(event, true);
    };

    const handleWindowPointerCancel = (event: globalThis.PointerEvent) => {
      finishDrag(event, false);
    };

    const handleWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      const session = dragSessionRef.current;
      if (!session) {
        return;
      }
      event.preventDefault();
      dragSessionRef.current = null;
      releaseDragCapture(session);
      document.documentElement.classList.remove('is-dragging-task');
      setDragVisual(null);
      setLiveAnnouncement(`Cancelled moving task "${session.task.title}".`);
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerCancel);
    window.addEventListener('keydown', handleWindowKeyDown);

    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerCancel);
      window.removeEventListener('keydown', handleWindowKeyDown);
    };
  }, [activeDraggedTaskId, onMoveTask]);

  const handleGripPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    task: Task,
  ) => {
    if (!canUpdateTask || updatingTaskId === task.id) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (dragSessionRef.current !== null) {
      return;
    }

    event.preventDefault();
    const handleEl = event.currentTarget;
    try {
      handleEl.setPointerCapture(event.pointerId);
    } catch {
      // Ignore if synthetic pointer cannot be captured
    }

    const originIndex = grouped[task.status].findIndex(
      (item) => item.id === task.id,
    );

    dragSessionRef.current = {
      task,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originColumn: task.status,
      handleEl,
    };

    document.documentElement.classList.add('is-dragging-task');

    setDragVisual({
      taskId: task.id,
      offsetX: 0,
      offsetY: 0,
      hoveredStatus: task.status,
      insertIndex: originIndex === -1 ? 0 : originIndex,
      originStatus: task.status,
      isNoOp: true,
    });
  };

  const handleGripPointerMove = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    const session = dragSessionRef.current;
    if (!session || event.pointerId !== session.pointerId) {
      return;
    }
    const offsetX = event.clientX - session.startX;
    const offsetY = event.clientY - session.startY;
    const target = findDropTargetAtPoint(
      event.clientX,
      event.clientY,
      session.task,
      groupedRef.current,
    );

    setDragVisual({
      taskId: session.task.id,
      offsetX,
      offsetY,
      hoveredStatus: target?.status ?? null,
      insertIndex: target?.insertIndex ?? null,
      originStatus: session.originColumn,
      isNoOp: target?.isNoOp ?? true,
    });
  };

  const handleGripPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const session = dragSessionRef.current;
    if (!session || event.pointerId !== session.pointerId) {
      return;
    }
    dragSessionRef.current = null;
    releaseDragCapture(session);
    document.documentElement.classList.remove('is-dragging-task');

    const target = findDropTargetAtPoint(
      event.clientX,
      event.clientY,
      session.task,
      groupedRef.current,
    );
    setDragVisual(null);

    if (target && !target.isNoOp) {
      const nextPosition = computeFractionalPosition(
        target.remaining,
        target.insertIndex,
      );
      if (target.status !== session.task.status) {
        setLiveAnnouncement(
          `Moved task "${session.task.title}" to ${getColumnLabel(target.status)}.`,
        );
      } else {
        setLiveAnnouncement(
          `Reordered task "${session.task.title}" to position ${target.insertIndex + 1} in ${getColumnLabel(target.status)}.`,
        );
      }
      onMoveTask(session.task, target.status, nextPosition);
    }
  };

  const handleGripPointerCancel = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    const session = dragSessionRef.current;
    if (!session || event.pointerId !== session.pointerId) {
      return;
    }
    dragSessionRef.current = null;
    releaseDragCapture(session);
    document.documentElement.classList.remove('is-dragging-task');
    setDragVisual(null);
    setLiveAnnouncement(`Cancelled moving task "${session.task.title}".`);
  };

  const handleGripLostPointerCapture = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    const session = dragSessionRef.current;
    if (!session || event.pointerId !== session.pointerId) {
      return;
    }
    dragSessionRef.current = null;
    document.documentElement.classList.remove('is-dragging-task');
    setDragVisual(null);
  };

  const handleGripKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    task: Task,
  ) => {
    if (!canUpdateTask || updatingTaskId === task.id) {
      return;
    }

    const handleEl = event.currentTarget;

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const currentColIndex = TASK_STATUS_COLUMNS.findIndex(
        (column) => column.value === task.status,
      );
      if (currentColIndex === -1) {
        return;
      }
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const nextColumn = TASK_STATUS_COLUMNS[currentColIndex + delta];
      if (!nextColumn) {
        return;
      }
      event.preventDefault();
      const targetTasks = grouped[nextColumn.value];
      const nextPosition = computeFractionalPosition(
        targetTasks,
        targetTasks.length,
      );
      setLiveAnnouncement(
        `Moved task "${task.title}" to ${nextColumn.label}.`,
      );
      onMoveTask(task, nextColumn.value, nextPosition);
      requestAnimationFrame(() => handleEl.focus({ preventScroll: true }));
      return;
    }

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const columnTasks = grouped[task.status];
      const originIndex = columnTasks.findIndex((item) => item.id === task.id);
      if (originIndex === -1) {
        return;
      }
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const targetIndex = originIndex + delta;
      if (targetIndex < 0 || targetIndex >= columnTasks.length) {
        return;
      }
      event.preventDefault();
      const remaining = columnTasks.filter((item) => item.id !== task.id);
      const nextPosition = computeFractionalPosition(remaining, targetIndex);
      setLiveAnnouncement(
        `Moved task "${task.title}" to position ${targetIndex + 1} in ${getColumnLabel(task.status)}.`,
      );
      onMoveTask(task, task.status, nextPosition);
      requestAnimationFrame(() => handleEl.focus({ preventScroll: true }));
    }
  };

  if (tasks.length === 0 && hasFilters) {
    return (
      <div>
        <div aria-live="polite" className="visually-hidden">
          {liveAnnouncement}
        </div>
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-10 text-center dark:border-zinc-700 dark:bg-zinc-900/50">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            No tasks match these filters
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
            Try choosing another search term, priority, assignee, or label
            filter.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="btn-interactive mt-4 inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            Reset filters
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div aria-live="polite" className="visually-hidden">
        {liveAnnouncement}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {TASK_STATUS_COLUMNS.map((column) => {
          const columnTasks = grouped[column.value];
          const remainingInColumn = activeDraggedTaskId
            ? columnTasks.filter((t) => t.id !== activeDraggedTaskId)
            : columnTasks;
          const isOriginColumn = dragVisual?.originStatus === column.value;
          const isHoveredColumn =
            dragVisual !== null && dragVisual.hoveredStatus === column.value;
          const isCrossColumnDropTarget =
            isHoveredColumn && dragVisual?.originStatus !== column.value;
          const showInsertionBar =
            isHoveredColumn &&
            dragVisual !== null &&
            dragVisual.insertIndex !== null &&
            !dragVisual.isNoOp;

          return (
            <section
              key={column.value}
              data-status-column={column.value}
              aria-labelledby={`column-heading-${column.value}`}
              className={`flex min-h-72 flex-col rounded-2xl border p-3.5 transition-colors duration-150 ${
                isOriginColumn ? 'relative z-30' : ''
              } ${
                isCrossColumnDropTarget
                  ? 'border-indigo-500 bg-indigo-50/75 ring-2 ring-indigo-500/25 dark:border-indigo-400 dark:bg-indigo-950/35 dark:ring-indigo-400/25'
                  : 'border-slate-200/90 bg-slate-50/85 dark:border-zinc-800 dark:bg-zinc-900/55'
              }`}
            >
              <div className="mb-3.5 flex items-center justify-between gap-2 px-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${column.accentClass}`}
                  />
                  <h2
                    id={`column-heading-${column.value}`}
                    className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100"
                  >
                    {column.label}
                  </h2>
                  <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                    {columnTasks.length}
                  </span>
                </div>

                {canCreateTask ? (
                  <button
                    type="button"
                    onClick={() => onOpenCreateTask(column.value)}
                    aria-label={`Add task in ${column.label}`}
                    title={`Add task in ${column.label}`}
                    className="btn-interactive inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-slate-500 hover:border-slate-200 hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      className="h-4 w-4"
                    >
                      <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
                    </svg>
                  </button>
                ) : null}
              </div>

              {columnTasks.length === 0 ? (
                <div
                  className={`flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed px-4 py-8 text-center transition-colors ${
                    isCrossColumnDropTarget
                      ? 'border-indigo-400 bg-white/80 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/40 dark:text-indigo-200'
                      : 'border-slate-300/80 text-slate-500 dark:border-zinc-700/80 dark:text-zinc-500'
                  }`}
                >
                  <p className="text-xs font-medium">
                    {isCrossColumnDropTarget
                      ? `Drop to move to ${column.label}`
                      : `No tasks in ${column.label}`}
                  </p>
                  {canCreateTask && !isCrossColumnDropTarget ? (
                    <button
                      type="button"
                      onClick={() => onOpenCreateTask(column.value)}
                      className="mt-2.5 cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-indigo-400 dark:hover:bg-indigo-950/50 dark:hover:text-indigo-300"
                    >
                      + Create task
                    </button>
                  ) : null}
                </div>
              ) : (
                <ul role="list" className="flex flex-1 flex-col gap-3">
                  {columnTasks.map((task) => {
                    const priorityMeta = TASK_PRIORITY_META[task.priority];
                    const isUpdating = updatingTaskId === task.id;
                    const isDraggingThis = dragVisual?.taskId === task.id;
                    const nonDraggedIndex = remainingInColumn.findIndex(
                      (item) => item.id === task.id,
                    );
                    const renderBarBefore =
                      showInsertionBar &&
                      !isDraggingThis &&
                      nonDraggedIndex !== -1 &&
                      dragVisual.insertIndex === nonDraggedIndex;

                    const assignees = resolveTaskAssignees(task, members);
                    const visibleAssignees = assignees.slice(0, 3);
                    const overflowAssigneesCount = Math.max(
                      0,
                      assignees.length - visibleAssignees.length,
                    );
                    const assigneesLabel = formatAssigneesLabel(assignees);

                    const visibleLabels = (task.labels ?? []).slice(0, 3);
                    const overflowLabelsCount = Math.max(
                      0,
                      (task.labels?.length ?? 0) - visibleLabels.length,
                    );
                    const totalSubtasks = task.subtasks?.length ?? 0;
                    const completedSubtasks =
                      task.subtasks?.filter((st) => st.completed).length ?? 0;
                    const overdue = isTaskOverdue(task.dueDate, task.status);

                    const cardStyle: TaskCardStyle = isDraggingThis
                      ? {
                          transform: `translate3d(${dragVisual.offsetX}px, ${dragVisual.offsetY}px, 0) rotate(1deg) scale(1.02)`,
                          pointerEvents: 'none',
                          position: 'relative',
                          zIndex: 40,
                          viewTransitionName: `task-${task.id}`,
                        }
                      : {
                          viewTransitionName: `task-${task.id}`,
                        };

                    return (
                      <Fragment key={task.id}>
                        {renderBarBefore ? <InsertionBar /> : null}
                        <li
                          data-task-card-id={task.id}
                          data-dragging={isDraggingThis ? 'true' : undefined}
                          style={cardStyle}
                          className={`task-card task-card-vt group rounded-xl border p-3.5 ${
                            isDraggingThis
                              ? 'border-indigo-500 bg-white shadow-2xl ring-2 ring-indigo-500/40 dark:border-indigo-400 dark:bg-zinc-900 dark:ring-indigo-400/35'
                              : 'border-slate-200/95 bg-white shadow-xs hover:border-slate-300 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700'
                          }`}
                        >
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              {canUpdateTask ? (
                                <button
                                  type="button"
                                  disabled={isUpdating}
                                  onPointerDown={(event) =>
                                    handleGripPointerDown(event, task)
                                  }
                                  onPointerMove={handleGripPointerMove}
                                  onPointerUp={handleGripPointerUp}
                                  onPointerCancel={handleGripPointerCancel}
                                  onLostPointerCapture={
                                    handleGripLostPointerCapture
                                  }
                                  onKeyDown={(event) =>
                                    handleGripKeyDown(event, task)
                                  }
                                  aria-label={`Drag "${task.title}" to reorder or move column, or use arrow keys`}
                                  title="Drag to reorder or move column"
                                  className="drag-handle inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-transparent text-slate-400 transition-colors hover:border-slate-200 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-500 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                                >
                                  <svg
                                    aria-hidden="true"
                                    viewBox="0 0 16 16"
                                    fill="currentColor"
                                    className="h-3.5 w-3.5"
                                  >
                                    <circle cx="5.5" cy="3.5" r="1.25" />
                                    <circle cx="10.5" cy="3.5" r="1.25" />
                                    <circle cx="5.5" cy="8" r="1.25" />
                                    <circle cx="10.5" cy="8" r="1.25" />
                                    <circle cx="5.5" cy="12.5" r="1.25" />
                                    <circle cx="10.5" cy="12.5" r="1.25" />
                                  </svg>
                                </button>
                              ) : null}

                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityMeta.badgeClass}`}
                              >
                                {priorityMeta.label}
                              </span>
                            </div>

                            {canUpdateTask || canDeleteTask ? (
                              <div className="task-card-actions flex items-center gap-1">
                                {canUpdateTask ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenTaskDetail(task)}
                                    className="btn-interactive inline-flex h-7 cursor-pointer items-center rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                                  >
                                    Edit
                                  </button>
                                ) : null}
                                {canDeleteTask ? (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteTask(task)}
                                    className="btn-interactive inline-flex h-7 cursor-pointer items-center rounded-lg px-2 text-xs font-medium text-red-600 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-red-400 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                                  >
                                    Delete
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </div>

                          {visibleLabels.length > 0 ? (
                            <div className="mb-2 flex flex-wrap items-center gap-1.5">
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
                              {overflowLabelsCount > 0 ? (
                                <span className="rounded-full border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                                  +{overflowLabelsCount}
                                </span>
                              ) : null}
                            </div>
                          ) : null}

                          <h3 className="text-sm font-semibold leading-snug text-slate-900 dark:text-zinc-50">
                            <button
                              type="button"
                              onClick={() => onOpenTaskDetail(task)}
                              className="cursor-pointer rounded-sm text-left underline-offset-4 hover:text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:hover:text-indigo-300 dark:focus-visible:outline-indigo-400"
                            >
                              {task.title}
                            </button>
                          </h3>

                          {task.description ? (
                            <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                              {task.description}
                            </p>
                          ) : null}

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                            {assignees.length > 0 ? (
                              <div
                                title={assignees.map((u) => u.name).join(', ')}
                                className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-slate-100/90 py-0.5 pr-2.5 pl-1 text-slate-700 dark:bg-zinc-800/90 dark:text-zinc-300"
                              >
                                <div className="flex -space-x-1.5">
                                  {visibleAssignees.map((user) => (
                                    <span
                                      key={user.id}
                                      aria-hidden="true"
                                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ring-1 ring-white dark:ring-zinc-900 ${getAvatarToneClass(
                                        user.id,
                                      )}`}
                                    >
                                      {getInitials(user.name, user.email)}
                                    </span>
                                  ))}
                                  {overflowAssigneesCount > 0 ? (
                                    <span
                                      aria-hidden="true"
                                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[9px] font-bold text-slate-700 ring-1 ring-white dark:bg-zinc-700 dark:text-zinc-200 dark:ring-zinc-900"
                                    >
                                      +{overflowAssigneesCount}
                                    </span>
                                  ) : null}
                                </div>
                                <span className="truncate font-medium">
                                  {assigneesLabel}
                                </span>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-slate-200 px-2 py-0.5 text-slate-500 dark:border-zinc-700 dark:text-zinc-500">
                                Unassigned
                              </span>
                            )}

                            {task.dueDate ? (
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                                  overdue
                                    ? 'border border-red-300 bg-red-50 text-red-700 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-zinc-800/80 dark:text-zinc-300'
                                }`}
                              >
                                <svg
                                  aria-hidden="true"
                                  viewBox="0 0 16 16"
                                  fill="currentColor"
                                  className={`h-3 w-3 ${
                                    overdue
                                      ? 'text-red-500 dark:text-red-400'
                                      : 'text-slate-400 dark:text-zinc-500'
                                  }`}
                                >
                                  <path d="M5.75 1a.75.75 0 0 0-1.5 0v1H3.5A1.5 1.5 0 0 0 2 3.5v9A1.5 1.5 0 0 0 3.5 14h9a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 12.5 2h-.75V1a.75.75 0 0 0-1.5 0v1h-4.5V1ZM3.5 6h9v6.5h-9V6Z" />
                                </svg>
                                <span>{formatDueDate(task.dueDate)}</span>
                                {overdue ? (
                                  <span className="ml-0.5 font-semibold">
                                    • Overdue
                                  </span>
                                ) : null}
                              </span>
                            ) : null}
                          </div>

                          {totalSubtasks > 0 || task.commentCount > 0 ? (
                            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                              {totalSubtasks > 0 ? (
                                <span
                                  aria-label={`${completedSubtasks} of ${totalSubtasks} subtasks completed`}
                                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 tabular-nums ${
                                    completedSubtasks === totalSubtasks
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                      : 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300'
                                  }`}
                                >
                                  <svg
                                    aria-hidden="true"
                                    viewBox="0 0 16 16"
                                    fill="currentColor"
                                    className="h-3 w-3"
                                  >
                                    <path
                                      fillRule="evenodd"
                                      d="M3 2.5A1.5 1.5 0 0 0 1.5 4v8A1.5 1.5 0 0 0 3 13.5h10a1.5 1.5 0 0 0 1.5-1.5V4A1.5 1.5 0 0 0 13 2.5H3Zm8.53 3.72a.75.75 0 0 0-1.06-1.06L7.25 8.38 5.53 6.66a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.06 0l3.75-3.75Z"
                                      clipRule="evenodd"
                                    />
                                  </svg>
                                  <span>
                                    {completedSubtasks}/{totalSubtasks}
                                  </span>
                                </span>
                              ) : null}

                              {task.commentCount > 0 ? (
                                <span
                                  aria-label={`${task.commentCount} ${
                                    task.commentCount === 1
                                      ? 'comment'
                                      : 'comments'
                                  }`}
                                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 tabular-nums text-slate-600 dark:bg-zinc-800 dark:text-zinc-300"
                                >
                                  <svg
                                    aria-hidden="true"
                                    viewBox="0 0 16 16"
                                    fill="currentColor"
                                    className="h-3 w-3"
                                  >
                                    <path
                                      fillRule="evenodd"
                                      d="M2 4.75A2.75 2.75 0 0 1 4.75 2h6.5A2.75 2.75 0 0 1 14 4.75v4.5A2.75 2.75 0 0 1 11.25 12H7.06l-2.78 2.085A.75.75 0 0 1 3 13.485V11.83A2.751 2.751 0 0 1 2 9.25v-4.5Z"
                                      clipRule="evenodd"
                                    />
                                  </svg>
                                  <span>{task.commentCount}</span>
                                </span>
                              ) : null}
                            </div>
                          ) : null}

                          {isUpdating ? (
                            <div className="mt-2.5 flex items-center border-t border-slate-100 pt-2 dark:border-zinc-800">
                              <span
                                aria-label="Saving task status"
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400"
                              >
                                <SpinnerIcon className="h-3.5 w-3.5" />
                                <span>Saving</span>
                              </span>
                            </div>
                          ) : null}
                        </li>
                      </Fragment>
                    );
                  })}
                  {showInsertionBar &&
                  dragVisual.insertIndex !== null &&
                  dragVisual.insertIndex >= remainingInColumn.length ? (
                    <InsertionBar />
                  ) : null}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

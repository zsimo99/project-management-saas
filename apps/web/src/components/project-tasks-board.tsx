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
import { TASK_STATUS_COLUMNS } from '@/lib/permissions';
import type {
  Label,
  ProjectMember,
  Task,
  TaskPriority,
  TaskStatus,
} from '@/lib/types';
import { resolveTaskAssignees } from '@/lib/ui-helpers';
import {
  AvatarStack,
  DueDate,
  LabelTag,
  PriorityIcon,
  StatusIcon,
  TaskCounts,
} from './task-bits';
import { Icon, SpinnerIcon } from './ui-icons';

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
      className="pointer-events-none relative -my-1 h-0 overflow-visible"
    >
      <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-indigo-500 dark:bg-indigo-400" />
    </li>
  );
}

function filterSelectClass(isSet: boolean): string {
  return `select-quiet min-h-8 max-w-44 cursor-pointer rounded-lg border text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 pointer-coarse:min-h-11 dark:focus-visible:outline-indigo-400 ${
    isSet
      ? 'border-indigo-600 bg-indigo-50 font-medium text-indigo-800 dark:border-indigo-400 dark:bg-indigo-950 dark:text-indigo-200'
      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600'
  }`;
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
      className="flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex flex-1 basis-full flex-wrap items-center gap-2 lg:basis-auto">
        <div className="relative flex w-full items-center sm:w-56">
          <label htmlFor={searchInputId} className="sr-only">
            Search
          </label>
          <Icon
            name="search"
            className="pointer-events-none absolute left-2.5 h-4 w-4 text-slate-400 dark:text-zinc-500"
          />
          <input
            id={searchInputId}
            type="search"
            placeholder="Filter by title or notes..."
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            className="min-h-8 w-full rounded-lg border border-slate-200 bg-white py-1 pr-2 pl-8 text-[13px] text-slate-900 placeholder:text-slate-500 transition-colors hover:border-slate-300 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 pointer-coarse:min-h-11 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:hover:border-zinc-600 dark:focus-visible:outline-indigo-400"
          />
        </div>

        <label htmlFor={prioritySelectId} className="sr-only">
          Priority
        </label>
        <select
          id={prioritySelectId}
          value={priorityFilter}
          onChange={(e) =>
            onChangePriorityFilter(e.target.value as TaskPriority | '')
          }
          className={filterSelectClass(Boolean(priorityFilter))}
        >
          <option value="">All priorities</option>
          <option value="URGENT">Urgent</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>

        <label htmlFor={assigneeSelectId} className="sr-only">
          Assignee
        </label>
        <select
          id={assigneeSelectId}
          value={assigneeFilter}
          onChange={(e) => onChangeAssigneeFilter(e.target.value)}
          className={filterSelectClass(Boolean(assigneeFilter))}
        >
          <option value="">All assignees</option>
          {members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.user.name}
            </option>
          ))}
        </select>

        <label htmlFor={labelSelectId} className="sr-only">
          Label
        </label>
        <select
          id={labelSelectId}
          value={labelFilter}
          onChange={(e) => onChangeLabelFilter(e.target.value)}
          className={filterSelectClass(Boolean(labelFilter))}
        >
          <option value="">All labels</option>
          {labels.map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </select>

        {hasFilters ? (
          <button
            type="button"
            onClick={onResetFilters}
            className="min-h-8 cursor-pointer rounded-lg px-2 text-[13px] font-medium text-indigo-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 pointer-coarse:min-h-11 dark:text-indigo-300 dark:hover:bg-indigo-950/60"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {isFiltering ? (
          <div className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
            <SpinnerIcon className="h-3.5 w-3.5" />
            <span>Updating...</span>
          </div>
        ) : null}

        <div
          role="group"
          aria-label="View mode"
          className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-zinc-950"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'board'}
            onClick={() => onChangeViewMode('board')}
            className={`inline-flex min-h-7 pointer-coarse:min-h-10 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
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
            className={`inline-flex min-h-7 pointer-coarse:min-h-10 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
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
            className="btn-interactive mt-4 inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
              className={`flex min-h-64 flex-col rounded-xl p-2 transition-colors duration-150 ${
                isOriginColumn ? 'relative z-30' : ''
              } ${
                isCrossColumnDropTarget
                  ? 'bg-indigo-50 ring-2 ring-indigo-500/60 ring-inset dark:bg-indigo-950/70 dark:ring-indigo-400/60'
                  : 'bg-slate-100/80 dark:bg-zinc-950/60'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 pl-1.5">
                <div className="flex min-w-0 items-center gap-2">
                  <StatusIcon status={column.value} />
                  <h2
                    id={`column-heading-${column.value}`}
                    className="truncate text-[13px] font-semibold text-slate-900 dark:text-zinc-100"
                  >
                    {column.label}
                  </h2>
                  <span className="text-xs tabular-nums text-slate-500 dark:text-zinc-400">
                    {columnTasks.length}
                  </span>
                </div>

                {canCreateTask ? (
                  <button
                    type="button"
                    onClick={() => onOpenCreateTask(column.value)}
                    aria-label={`Add task in ${column.label}`}
                    title={`Add task in ${column.label}`}
                    className="btn-interactive inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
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
                  className={`flex flex-1 flex-col items-center justify-center rounded-lg px-4 py-8 text-center transition-colors ${
                    isCrossColumnDropTarget
                      ? 'text-indigo-700 dark:text-indigo-200'
                      : 'text-slate-500 dark:text-zinc-400'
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
                <ul role="list" className="flex flex-1 flex-col gap-2">
                  {columnTasks.map((task) => {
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
                    const visibleLabels = (task.labels ?? []).slice(0, 3);
                    const overflowLabelsCount = Math.max(
                      0,
                      (task.labels?.length ?? 0) - visibleLabels.length,
                    );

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
                          className={`task-card task-card-vt group relative rounded-lg border p-2.5 ${
                            isDraggingThis
                              ? 'border-indigo-500 bg-white shadow-2xl dark:border-indigo-400 dark:bg-zinc-800'
                              : 'border-slate-200 bg-white shadow-xs hover:border-slate-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <h3 className="min-w-0 flex-1 text-[13px] leading-snug font-medium text-slate-900 dark:text-zinc-50">
                              {/* Stretched over the card, so a click anywhere opens the task */}
                              <button
                                type="button"
                                onClick={() => onOpenTaskDetail(task)}
                                className="cursor-pointer text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-indigo-600 dark:focus-visible:after:outline-indigo-400"
                              >
                                {task.title}
                              </button>
                            </h3>

                            <div className="task-card-actions relative z-10 -mt-0.5 -mr-1 flex shrink-0 items-center">
                              {canDeleteTask ? (
                                <button
                                  type="button"
                                  onClick={() => onDeleteTask(task)}
                                  aria-label={`Delete "${task.title}"`}
                                  title="Delete task"
                                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-slate-500 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-600 pointer-coarse:h-10 pointer-coarse:w-10 pointer-coarse:opacity-100 dark:text-zinc-400 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                                >
                                  <Icon name="trash" className="h-3.5 w-3.5" />
                                </button>
                              ) : null}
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
                                  className="drag-handle inline-flex h-6 w-5 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed pointer-coarse:h-10 pointer-coarse:w-10 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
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
                            </div>
                          </div>

                          {visibleLabels.length > 0 ? (
                            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              {visibleLabels.map((label) => (
                                <LabelTag key={label.id} label={label} />
                              ))}
                              {overflowLabelsCount > 0 ? (
                                <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                                  +{overflowLabelsCount}
                                </span>
                              ) : null}
                            </div>
                          ) : null}

                          <div className="mt-2.5 flex min-h-6 items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              <PriorityIcon priority={task.priority} />
                              <DueDate task={task} />
                              <TaskCounts task={task} />
                            </div>
                            {assignees.length > 0 ? (
                              <AvatarStack users={assignees} />
                            ) : (
                              <span className="sr-only">Unassigned</span>
                            )}
                          </div>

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

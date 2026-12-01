'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  API_BASE_URL,
  ApiError,
  groupsApi,
  labelsApi,
  projectsApi,
  tasksApi,
} from '@/lib/api';
import { hasProjectPermission, ROLE_META } from '@/lib/permissions';
import type {
  Label,
  MemberGroup,
  PresenceUser,
  Project,
  ProjectMember,
  ProjectRealtimeEvent,
  ProjectRole,
  Task,
  TaskPriority,
  TaskStatus,
} from '@/lib/types';
import {
  getAvatarToneClass,
  getInitials,
  runWithViewTransition,
} from '@/lib/ui-helpers';
import { useAuthStore } from '@/store/auth-store';
import { useChatStore } from '@/store/chat-store';
import { RequireAuth } from '@/components/require-auth';
import {
  ProjectTasksBoard,
  ProjectTasksToolbar,
  type TaskViewMode,
} from '@/components/project-tasks-board';
import { ProjectTasksList } from '@/components/project-tasks-list';
import { ProjectMembersPanel } from '@/components/project-members-panel';
import { ProjectGroupsPanel } from '@/components/project-groups-panel';
import { TaskDialog } from '@/components/task-dialog';
import { TaskDetailDrawer } from '@/components/task-detail-drawer';
import { ProjectFormDialog } from '@/components/project-form-dialog';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ConversationView } from '@/components/conversation-view';
import { ErrorIcon, SpinnerIcon } from '@/components/ui-icons';

type WorkspaceTab = 'tasks' | 'chat' | 'team';

interface ActiveTaskFilters {
  priority: TaskPriority | '';
  assigneeId: string;
  labelId: string;
  search: string;
}

function sortTasksByPosition(list: Task[]): Task[] {
  return [...list].sort((a, b) => {
    if (a.position !== b.position) {
      return a.position - b.position;
    }
    return a.createdAt.localeCompare(b.createdAt);
  });
}

function taskMatchesFilters(task: Task, filters: ActiveTaskFilters): boolean {
  if (filters.priority && task.priority !== filters.priority) {
    return false;
  }
  if (filters.assigneeId) {
    const inAssignees = (task.assignees ?? []).some(
      (u) => u.id === filters.assigneeId,
    );
    if (!inAssignees && task.assigneeId !== filters.assigneeId) {
      return false;
    }
  }
  if (
    filters.labelId &&
    !(task.labels ?? []).some((label) => label.id === filters.labelId)
  ) {
    return false;
  }
  const search = filters.search.trim().toLowerCase();
  if (search) {
    const inTitle = task.title.toLowerCase().includes(search);
    const inDesc = (task.description ?? '').toLowerCase().includes(search);
    if (!inTitle && !inDesc) {
      return false;
    }
  }
  return true;
}

function ProjectWorkspaceContent() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const router = useRouter();
  const user = useAuthStore((s) => s.user);

  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [groups, setGroups] = useState<MemberGroup[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('tasks');
  const [viewMode, setViewMode] = useState<TaskViewMode>('board');
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | ''>('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [labelFilter, setLabelFilter] = useState('');
  const [isFilteringTasks, setIsFilteringTasks] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);

  const [drawerState, setDrawerState] = useState<{
    open: boolean;
    taskId: string | null;
  }>({ open: false, taskId: null });
  const [fallbackTask, setFallbackTask] = useState<Task | null>(null);
  const [drawerRefreshTick, setDrawerRefreshTick] = useState(0);
  const [onlineViewers, setOnlineViewers] = useState<PresenceUser[]>([]);

  const [taskDialogState, setTaskDialogState] = useState<{
    open: boolean;
    defaultStatus: TaskStatus;
  }>({ open: false, defaultStatus: 'TODO' });
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [isEditProjectOpen, setIsEditProjectOpen] = useState(false);
  const [isDeleteProjectOpen, setIsDeleteProjectOpen] = useState(false);

  const tasksTabId = useId();
  const chatTabId = useId();
  const teamTabId = useId();
  const tasksTabRef = useRef<HTMLButtonElement>(null);
  const chatTabRef = useRef<HTMLButtonElement>(null);
  const teamTabRef = useRef<HTMLButtonElement>(null);
  const projectChat = useChatStore((s) =>
    s.conversations.find(
      (c) => c.type === 'PROJECT' && c.project?.id === projectId,
    ),
  );

  const filterAbortRef = useRef<AbortController | null>(null);
  const searchDebounceRef = useRef<number | null>(null);
  const realtimeRefreshTimerRef = useRef<number | null>(null);

  const filtersRef = useRef<ActiveTaskFilters>({
    priority: '',
    assigneeId: '',
    labelId: '',
    search: '',
  });
  const drawerTaskRef = useRef<{ open: boolean; taskId: string | null }>({
    open: false,
    taskId: null,
  });

  useEffect(() => {
    filtersRef.current = {
      priority: priorityFilter,
      assigneeId: assigneeFilter,
      labelId: labelFilter,
      search: searchQuery,
    };
  }, [priorityFilter, assigneeFilter, labelFilter, searchQuery]);

  useEffect(() => {
    drawerTaskRef.current = drawerState;
  }, [drawerState]);

  useEffect(() => {
    return () => {
      filterAbortRef.current?.abort();
      if (searchDebounceRef.current !== null) {
        window.clearTimeout(searchDebounceRef.current);
      }
      if (realtimeRefreshTimerRef.current !== null) {
        window.clearTimeout(realtimeRefreshTimerRef.current);
      }
    };
  }, []);

  // Load workspace data and safely inspect ?task= deep-link on mount
  useEffect(() => {
    const controller = new AbortController();

    async function loadWorkspace() {
      const initialTaskId =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('task')
          : null;

      try {
        const [projectData, membersData, tasksData, labelsData, groupsData] =
          await Promise.all([
            projectsApi.get(projectId, controller.signal),
            projectsApi.listMembers(projectId, controller.signal),
            tasksApi.list(projectId, undefined, controller.signal),
            labelsApi.list(projectId, controller.signal),
            groupsApi.list(projectId, controller.signal),
          ]);

        if (controller.signal.aborted) {
          return;
        }

        setProject(projectData);
        setMembers(membersData);
        setTasks(sortTasksByPosition(tasksData));
        setLabels(labelsData);
        setGroups(groupsData);
        setLoadError(null);

        if (initialTaskId) {
          const existing = tasksData.find((t) => t.id === initialTaskId);
          if (existing) {
            setDrawerState({ open: true, taskId: existing.id });
          } else {
            try {
              const deepLinked = await tasksApi.get(
                projectId,
                initialTaskId,
                controller.signal,
              );
              if (!controller.signal.aborted) {
                setFallbackTask(deepLinked);
                setDrawerState({ open: true, taskId: deepLinked.id });
              }
            } catch {
              // Ignore missing or inaccessible deep-linked task
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!controller.signal.aborted) {
          setLoadError(
            err instanceof ApiError
              ? err.message
              : 'Failed to load project workspace.',
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadWorkspace();

    return () => {
      controller.abort();
    };
  }, [projectId]);

  // Listen for live in-app navigation to a task within this same project
  useEffect(() => {
    const handleOpenTaskEvent = (event: Event) => {
      const custom = event as CustomEvent<{
        projectId?: string;
        taskId?: string;
      }>;
      if (
        custom.detail?.projectId !== projectId ||
        !custom.detail.taskId
      ) {
        return;
      }
      const targetTaskId = custom.detail.taskId;
      setActiveTab('tasks');
      setDrawerState({ open: true, taskId: targetTaskId });

      void tasksApi
        .get(projectId, targetTaskId)
        .then((fetched) => {
          setFallbackTask(fetched);
        })
        .catch(() => {
          // Non-blocking fallback lookup
        });
    };

    window.addEventListener('app:open-task', handleOpenTaskEvent);
    return () => {
      window.removeEventListener('app:open-task', handleOpenTaskEvent);
    };
  }, [projectId]);

  const fetchFilteredTasks = useCallback(
    async (nextFilters: ActiveTaskFilters, silent = false) => {
      filterAbortRef.current?.abort();
      const controller = new AbortController();
      filterAbortRef.current = controller;

      if (!silent) {
        setBoardError(null);
        setIsFilteringTasks(true);
      }

      try {
        const filtered = await tasksApi.list(
          projectId,
          {
            priority: nextFilters.priority || undefined,
            assigneeId: nextFilters.assigneeId || undefined,
            labelId: nextFilters.labelId || undefined,
            search: nextFilters.search.trim() || undefined,
          },
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setTasks(sortTasksByPosition(filtered));
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!controller.signal.aborted && !silent) {
          setBoardError(
            err instanceof ApiError ? err.message : 'Failed to filter tasks.',
          );
        }
      } finally {
        if (!controller.signal.aborted && !silent) {
          setIsFilteringTasks(false);
        }
      }
    },
    [projectId],
  );

  // Project real-time SSE stream for live presence + task/subtask/comment/label sync
  useEffect(() => {
    if (typeof EventSource === 'undefined') {
      return;
    }

    const eventSource = new EventSource(
      `${API_BASE_URL}/projects/${encodeURIComponent(projectId)}/events`,
      { withCredentials: true },
    );

    let pendingLabelRefresh = false;
    let pendingGroupRefresh = false;

    const scheduleRealtimeSync = (
      refreshLabels: boolean,
      refreshGroups: boolean,
    ) => {
      if (refreshLabels) {
        pendingLabelRefresh = true;
      }
      if (refreshGroups) {
        pendingGroupRefresh = true;
      }
      if (realtimeRefreshTimerRef.current !== null) {
        window.clearTimeout(realtimeRefreshTimerRef.current);
      }
      realtimeRefreshTimerRef.current = window.setTimeout(() => {
        realtimeRefreshTimerRef.current = null;
        const shouldRefreshLabels = pendingLabelRefresh;
        const shouldRefreshGroups = pendingGroupRefresh;
        pendingLabelRefresh = false;
        pendingGroupRefresh = false;

        void fetchFilteredTasks(filtersRef.current, true);
        if (shouldRefreshLabels) {
          void labelsApi
            .list(projectId)
            .then((freshLabels) => setLabels(freshLabels))
            .catch(() => {
              // Ignore silent background label refresh error
            });
        }
        if (shouldRefreshGroups) {
          void groupsApi
            .list(projectId)
            .then((freshGroups) => setGroups(freshGroups))
            .catch(() => {
              // Ignore silent background group refresh error
            });
        }
      }, 250);
    };

    eventSource.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as ProjectRealtimeEvent;
        if (parsed.type === 'presence.updated') {
          setOnlineViewers(parsed.viewers);
          return;
        }
        if (parsed.type === 'heartbeat') {
          return;
        }

        const currentDrawer = drawerTaskRef.current;
        if (
          parsed.type === 'task.deleted' &&
          currentDrawer.open &&
          parsed.taskId &&
          parsed.taskId === currentDrawer.taskId
        ) {
          setDrawerState({ open: false, taskId: null });
          setFallbackTask(null);
        } else if (
          currentDrawer.open &&
          currentDrawer.taskId &&
          (parsed.taskId === currentDrawer.taskId ||
            parsed.type === 'label.changed')
        ) {
          setDrawerRefreshTick((prev) => prev + 1);
        }

        scheduleRealtimeSync(
          parsed.type === 'label.changed',
          parsed.type === 'group.changed',
        );
      } catch {
        // Ignore malformed SSE frames
      }
    };

    return () => {
      if (realtimeRefreshTimerRef.current !== null) {
        window.clearTimeout(realtimeRefreshTimerRef.current);
        realtimeRefreshTimerRef.current = null;
      }
      eventSource.close();
    };
  }, [projectId, fetchFilteredTasks]);

  const handleChangeSearchQuery = (nextSearch: string) => {
    setSearchQuery(nextSearch);
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
    }
    const nextFilters: ActiveTaskFilters = {
      priority: priorityFilter,
      assigneeId: assigneeFilter,
      labelId: labelFilter,
      search: nextSearch,
    };
    searchDebounceRef.current = window.setTimeout(() => {
      searchDebounceRef.current = null;
      void fetchFilteredTasks(nextFilters);
    }, 250);
  };

  const handleChangePriorityFilter = (nextPriority: TaskPriority | '') => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    setPriorityFilter(nextPriority);
    void fetchFilteredTasks({
      priority: nextPriority,
      assigneeId: assigneeFilter,
      labelId: labelFilter,
      search: searchQuery,
    });
  };

  const handleChangeAssigneeFilter = (nextAssignee: string) => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    setAssigneeFilter(nextAssignee);
    void fetchFilteredTasks({
      priority: priorityFilter,
      assigneeId: nextAssignee,
      labelId: labelFilter,
      search: searchQuery,
    });
  };

  const handleChangeLabelFilter = (nextLabel: string) => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    setLabelFilter(nextLabel);
    void fetchFilteredTasks({
      priority: priorityFilter,
      assigneeId: assigneeFilter,
      labelId: nextLabel,
      search: searchQuery,
    });
  };

  const handleResetFilters = () => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    setSearchQuery('');
    setPriorityFilter('');
    setAssigneeFilter('');
    setLabelFilter('');
    void fetchFilteredTasks({
      priority: '',
      assigneeId: '',
      labelId: '',
      search: '',
    });
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const order: WorkspaceTab[] = ['tasks', 'chat', 'team'];
    const currentIndex = order.indexOf(activeTab);

    let nextIndex = -1;
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % order.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + order.length) % order.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = order.length - 1;
    }

    if (nextIndex !== -1) {
      event.preventDefault();
      const nextTab = order[nextIndex];
      setActiveTab(nextTab);
      if (nextTab === 'tasks') {
        tasksTabRef.current?.focus();
      } else if (nextTab === 'chat') {
        chatTabRef.current?.focus();
      } else {
        teamTabRef.current?.focus();
      }
    }
  };

  const handleTaskCreated = (created: Task) => {
    const activeFilters = filtersRef.current;
    const matches = taskMatchesFilters(created, activeFilters);

    if (matches) {
      setTasks((prev) => sortTasksByPosition([...prev, created]));
    }
  };

  const handleDrawerTaskUpdated = (updated: Task) => {
    if (fallbackTask?.id === updated.id) {
      setFallbackTask(updated);
    }
    const matches = taskMatchesFilters(updated, filtersRef.current);
    setTasks((prev) => {
      const exists = prev.some((t) => t.id === updated.id);
      if (!matches) {
        return prev.filter((t) => t.id !== updated.id);
      }
      if (exists) {
        return sortTasksByPosition(
          prev.map((t) => (t.id === updated.id ? updated : t)),
        );
      }
      return sortTasksByPosition([...prev, updated]);
    });
  };

  const handleLabelsChanged = (nextLabels: Label[]) => {
    setLabels(nextLabels);
    const validIds = new Set(nextLabels.map((l) => l.id));
    setTasks((prev) =>
      prev.map((t) => ({
        ...t,
        labels: (t.labels ?? []).filter((l) => validIds.has(l.id)),
      })),
    );
    if (labelFilter && !validIds.has(labelFilter)) {
      handleChangeLabelFilter('');
    }
  };

  const handleMoveTask = useCallback(
    async (task: Task, targetStatus: TaskStatus, nextPosition: number) => {
      if (task.status === targetStatus && task.position === nextPosition) {
        return;
      }

      const previousStatus = task.status;
      const previousPosition = task.position;

      setBoardError(null);
      setUpdatingTaskId(task.id);

      runWithViewTransition(() => {
        setTasks((prev) =>
          sortTasksByPosition(
            prev.map((t) =>
              t.id === task.id
                ? { ...t, status: targetStatus, position: nextPosition }
                : t,
            ),
          ),
        );
      });

      try {
        const updated = await tasksApi.update(projectId, task.id, {
          status: targetStatus,
          position: nextPosition,
        });
        setTasks((prev) =>
          sortTasksByPosition(
            prev.map((t) => (t.id === updated.id ? updated : t)),
          ),
        );
        setFallbackTask((prev) => (prev?.id === updated.id ? updated : prev));
      } catch (err) {
        runWithViewTransition(() => {
          setTasks((prev) =>
            sortTasksByPosition(
              prev.map((t) =>
                t.id === task.id
                  ? {
                    ...t,
                    status: previousStatus,
                    position: previousPosition,
                  }
                  : t,
              ),
            ),
          );
        });
        setBoardError(
          err instanceof ApiError ? err.message : 'Failed to move task.',
        );
      } finally {
        setUpdatingTaskId((prev) => (prev === task.id ? null : prev));
      }
    },
    [projectId],
  );

  const handleChangeTaskStatus = (task: Task, nextStatus: TaskStatus) => {
    if (task.status === nextStatus) {
      return;
    }
    const targetColumnTasks = tasks.filter(
      (t) => t.status === nextStatus && t.id !== task.id,
    );
    const maxPos = targetColumnTasks.reduce(
      (max, item) => Math.max(max, item.position),
      0,
    );
    const nextPosition = targetColumnTasks.length > 0 ? maxPos + 1000 : 1000;
    void handleMoveTask(task, nextStatus, nextPosition);
  };

  const handleConfirmDeleteTask = async () => {
    if (!taskToDelete) {
      return;
    }
    const deletingId = taskToDelete.id;
    await tasksApi.remove(projectId, deletingId);
    setTasks((prev) => prev.filter((t) => t.id !== deletingId));
    if (drawerState.taskId === deletingId) {
      setDrawerState({ open: false, taskId: null });
    }
    if (fallbackTask?.id === deletingId) {
      setFallbackTask(null);
    }
  };

  const handleConfirmDeleteProject = async () => {
    await projectsApi.remove(projectId);
    router.replace('/projects');
  };

  const currentMember = members.find((m) => m.userId === user?.id);
  const currentRole: ProjectRole | undefined =
    currentMember?.role ??
    (project && user && project.ownerId === user.id ? 'OWNER' : undefined);

  const canUpdateProject = hasProjectPermission(currentRole, 'PROJECT_UPDATE');
  const canDeleteProject = hasProjectPermission(currentRole, 'PROJECT_DELETE');
  const canCreateTask = hasProjectPermission(currentRole, 'TASK_CREATE');
  const canUpdateTask = hasProjectPermission(currentRole, 'TASK_UPDATE');
  const canDeleteTask = hasProjectPermission(currentRole, 'TASK_DELETE');
  const canComment = hasProjectPermission(currentRole, 'TASK_COMMENT');
  const canAddMember = hasProjectPermission(currentRole, 'MEMBER_ADD');
  const canUpdateRole = hasProjectPermission(
    currentRole,
    'MEMBER_UPDATE_ROLE',
  );
  const canRemoveMember = hasProjectPermission(currentRole, 'MEMBER_REMOVE');

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
          <SpinnerIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>Loading project workspace...</span>
        </div>
      </main>
    );
  }

  if (loadError || !project) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 p-6 text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <ErrorIcon />
            <div>
              <h1 className="text-base font-semibold">
                Unable to open project
              </h1>
              <p className="mt-1 text-sm">
                {loadError || 'Project not found or access denied.'}
              </p>
            </div>
          </div>
          <Link
            href="/projects"
            className="mt-4 inline-flex min-h-10 items-center rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-100 dark:border-red-700 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900"
          >
            Back to projects
          </Link>
        </div>
      </main>
    );
  }

  const roleStyle = currentRole ? ROLE_META[currentRole] : null;
  const hasActiveFilters = Boolean(
    searchQuery.trim() || priorityFilter || assigneeFilter || labelFilter,
  );
  const doneTaskCount = tasks.filter((t) => t.status === 'DONE').length;
  const completionPct =
    tasks.length > 0 ? Math.round((doneTaskCount / tasks.length) * 100) : 0;

  const selectedTask = drawerState.taskId
    ? (tasks.find((t) => t.id === drawerState.taskId) ??
      (fallbackTask?.id === drawerState.taskId ? fallbackTask : null))
    : null;

  const visibleViewers = onlineViewers.slice(0, 4);
  const extraViewersCount = Math.max(
    0,
    onlineViewers.length - visibleViewers.length,
  );

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
      <nav aria-label="Breadcrumb" className="mb-4">
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <span aria-hidden="true">←</span>
          <span>All projects</span>
        </Link>
      </nav>

      <header className="mb-6 rounded-2xl border border-slate-200/90 bg-white/90 p-5 shadow-xs sm:p-6 dark:border-zinc-800 dark:bg-zinc-900/85">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="truncate text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-zinc-50">
                {project.name}
              </h1>
              {roleStyle ? (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${roleStyle.badgeClass}`}
                >
                  {roleStyle.label}
                </span>
              ) : null}

              {onlineViewers.length > 0 ? (
                <div
                  aria-label={`Online collaborators: ${onlineViewers
                    .map((v) => v.name)
                    .join(', ')}`}
                  title={`Viewing now: ${onlineViewers
                    .map((v) => v.name)
                    .join(', ')}`}
                  className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/80 py-0.5 pr-2.5 pl-2 dark:border-emerald-900/60 dark:bg-emerald-950/40"
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-emerald-500"
                  />
                  <div className="flex -space-x-1.5">
                    {visibleViewers.map((viewer) => (
                      <span
                        key={viewer.id}
                        aria-hidden="true"
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold ring-2 ring-white dark:ring-zinc-900 ${getAvatarToneClass(
                          viewer.id,
                        )}`}
                      >
                        {getInitials(viewer.name, viewer.email)}
                      </span>
                    ))}
                    {extraViewersCount > 0 ? (
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-200 text-[9px] font-bold text-slate-700 ring-2 ring-white dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-900">
                        +{extraViewersCount}
                      </span>
                    ) : null}
                  </div>
                  <span className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                    {onlineViewers.length} live
                  </span>
                </div>
              ) : null}
            </div>

            {project.description ? (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                {project.description}
              </p>
            ) : null}

            {!hasActiveFilters && tasks.length > 0 ? (
              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-zinc-400">
                <div className="flex items-center gap-2">
                  <div
                    aria-hidden="true"
                    className="h-2 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800"
                  >
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
                      style={{ width: `${completionPct}%` }}
                    />
                  </div>
                  <span className="font-medium text-slate-700 dark:text-zinc-300">
                    {doneTaskCount}/{tasks.length} done ({completionPct}%)
                  </span>
                </div>
                <span
                  aria-hidden="true"
                  className="text-slate-300 dark:text-zinc-700"
                >
                  •
                </span>
                <span>
                  {members.length} {members.length === 1 ? 'member' : 'members'}
                </span>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canCreateTask ? (
              <button
                type="button"
                onClick={() =>
                  setTaskDialogState({
                    open: true,
                    defaultStatus: 'TODO',
                  })
                }
                className="btn-interactive inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="h-4 w-4"
                >
                  <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
                </svg>
                <span>New task</span>
              </button>
            ) : null}

            {canUpdateProject ? (
              <button
                type="button"
                onClick={() => setIsEditProjectOpen(true)}
                className="btn-interactive inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                Edit project
              </button>
            ) : null}

            {canDeleteProject ? (
              <button
                type="button"
                onClick={() => setIsDeleteProjectOpen(true)}
                className="btn-interactive inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-red-200 bg-white px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-red-900/60 dark:bg-zinc-900 dark:text-red-400 dark:hover:bg-red-950/60"
              >
                Delete project
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <div
        role="tablist"
        aria-label="Project sections"
        onKeyDown={handleTabKeyDown}
        className="flex flex-nowrap gap-6 overflow-x-auto border-b border-slate-200 dark:border-zinc-800"
      >
        <button
          ref={tasksTabRef}
          type="button"
          role="tab"
          id={tasksTabId}
          aria-selected={activeTab === 'tasks'}
          tabIndex={activeTab === 'tasks' ? 0 : -1}
          onClick={() => setActiveTab('tasks')}
          className={`workspace-tab min-h-11 shrink-0 cursor-pointer px-1 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${activeTab === 'tasks'
              ? 'text-indigo-700 dark:text-indigo-400'
              : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
        >
          Tasks ({tasks.length})
        </button>

        <button
          ref={chatTabRef}
          type="button"
          role="tab"
          id={chatTabId}
          aria-selected={activeTab === 'chat'}
          tabIndex={activeTab === 'chat' ? 0 : -1}
          onClick={() => setActiveTab('chat')}
          className={`workspace-tab min-h-11 shrink-0 cursor-pointer px-1 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${activeTab === 'chat'
              ? 'text-indigo-700 dark:text-indigo-400'
              : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
        >
          Chat
          {projectChat && projectChat.unreadCount > 0
            ? ` (${projectChat.unreadCount} unread)`
            : ''}
        </button>

        <button
          ref={teamTabRef}
          type="button"
          role="tab"
          id={teamTabId}
          aria-selected={activeTab === 'team'}
          tabIndex={activeTab === 'team' ? 0 : -1}
          onClick={() => setActiveTab('team')}
          className={`workspace-tab min-h-11 shrink-0 cursor-pointer px-1 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${activeTab === 'team'
              ? 'text-indigo-700 dark:text-indigo-400'
              : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
        >
          Team ({members.length})
        </button>
      </div>

      {boardError ? (
        <div
          role="alert"
          className="mt-6 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
        >
          <ErrorIcon />
          <span>{boardError}</span>
        </div>
      ) : null}

      <div
        role="tabpanel"
        aria-labelledby={tasksTabId}
        hidden={activeTab !== 'tasks'}
      >
        <div className="space-y-5 pt-6">
          <ProjectTasksToolbar
            members={members}
            labels={labels}
            isFiltering={isFilteringTasks}
            searchQuery={searchQuery}
            priorityFilter={priorityFilter}
            assigneeFilter={assigneeFilter}
            labelFilter={labelFilter}
            viewMode={viewMode}
            canUpdateTask={canUpdateTask}
            hasTasks={tasks.length > 0}
            onChangeSearchQuery={handleChangeSearchQuery}
            onChangePriorityFilter={handleChangePriorityFilter}
            onChangeAssigneeFilter={handleChangeAssigneeFilter}
            onChangeLabelFilter={handleChangeLabelFilter}
            onChangeViewMode={setViewMode}
            onResetFilters={handleResetFilters}
          />

          {viewMode === 'board' ? (
            <ProjectTasksBoard
              tasks={tasks}
              members={members}
              hasFilters={hasActiveFilters}
              canCreateTask={canCreateTask}
              canUpdateTask={canUpdateTask}
              canDeleteTask={canDeleteTask}
              updatingTaskId={updatingTaskId}
              onResetFilters={handleResetFilters}
              onOpenCreateTask={(status = 'TODO') =>
                setTaskDialogState({
                  open: true,
                  defaultStatus: status,
                })
              }
              onOpenTaskDetail={(task) =>
                setDrawerState({ open: true, taskId: task.id })
              }
              onDeleteTask={(task) => setTaskToDelete(task)}
              onMoveTask={(task, status, position) =>
                void handleMoveTask(task, status, position)
              }
            />
          ) : (
            <ProjectTasksList
              tasks={tasks}
              members={members}
              canCreateTask={canCreateTask}
              canUpdateTask={canUpdateTask}
              canDeleteTask={canDeleteTask}
              updatingTaskId={updatingTaskId}
              hasFilters={hasActiveFilters}
              onResetFilters={handleResetFilters}
              onOpenCreateTask={(status = 'TODO') =>
                setTaskDialogState({
                  open: true,
                  defaultStatus: status,
                })
              }
              onOpenTaskDetail={(task) =>
                setDrawerState({ open: true, taskId: task.id })
              }
              onDeleteTask={(task) => setTaskToDelete(task)}
              onChangeTaskStatus={handleChangeTaskStatus}
            />
          )}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={chatTabId}
        hidden={activeTab !== 'chat'}
      >
        {/* Mounted only while visible, so hidden messages are not marked as read */}
        {activeTab === 'chat' && user ? (
          <div className="pt-6">
            <div className="flex h-[36rem] max-h-[75dvh] overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              {projectChat ? (
                <ConversationView
                  key={projectChat.id}
                  conversation={projectChat}
                  currentUser={user}
                />
              ) : (
                <p className="m-auto text-sm text-slate-600 dark:text-zinc-400">
                  Loading chat...
                </p>
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div
        role="tabpanel"
        aria-labelledby={teamTabId}
        hidden={activeTab !== 'team'}
      >
        <div className="space-y-6 pt-6">
          <ProjectMembersPanel
            projectId={projectId}
            members={members}
            currentUserId={user?.id}
            canAddMember={canAddMember}
            canUpdateRole={canUpdateRole}
            canRemoveMember={canRemoveMember}
            onMemberAdded={(member) => setMembers((prev) => [...prev, member])}
            onMemberUpdated={(updated) =>
              setMembers((prev) =>
                prev.map((m) => (m.id === updated.id ? updated : m)),
              )
            }
            onMemberRemoved={(memberId) =>
              setMembers((prev) => prev.filter((m) => m.id !== memberId))
            }
          />

          <ProjectGroupsPanel
            projectId={projectId}
            groups={groups}
            members={members}
            canManageGroups={canUpdateTask}
            onGroupCreated={(group) =>
              setGroups((prev) =>
                [...prev, group].sort((a, b) => a.name.localeCompare(b.name)),
              )
            }
            onGroupUpdated={(updated) =>
              setGroups((prev) =>
                prev
                  .map((g) => (g.id === updated.id ? updated : g))
                  .sort((a, b) => a.name.localeCompare(b.name)),
              )
            }
            onGroupDeleted={(groupId) =>
              setGroups((prev) => prev.filter((g) => g.id !== groupId))
            }
          />
        </div>
      </div>

      <TaskDetailDrawer
        open={drawerState.open}
        projectId={projectId}
        task={selectedTask}
        members={members}
        groups={groups}
        labels={labels}
        currentUserId={user?.id}
        currentRole={currentRole}
        canUpdateTask={canUpdateTask}
        canDeleteTask={canDeleteTask}
        canComment={canComment}
        refreshTick={drawerRefreshTick}
        onClose={() =>
          setDrawerState((prev) => ({ ...prev, open: false }))
        }
        onDeleteTask={(task) => setTaskToDelete(task)}
        onTaskUpdated={handleDrawerTaskUpdated}
        onLabelsChanged={handleLabelsChanged}
      />

      <TaskDialog
        open={taskDialogState.open}
        projectId={projectId}
        members={members}
        groups={groups}
        labels={labels}
        defaultStatus={taskDialogState.defaultStatus}
        onClose={() =>
          setTaskDialogState((prev) => ({ ...prev, open: false }))
        }
        onCreated={handleTaskCreated}
      />

      <ProjectFormDialog
        open={isEditProjectOpen}
        project={project}
        onClose={() => setIsEditProjectOpen(false)}
        onSaved={(updated) => setProject(updated)}
      />

      <ConfirmDialog
        open={Boolean(taskToDelete)}
        title="Delete task"
        description={
          taskToDelete
            ? `Delete "${taskToDelete.title}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete task"
        onClose={() => setTaskToDelete(null)}
        onConfirm={handleConfirmDeleteTask}
      />

      <ConfirmDialog
        open={isDeleteProjectOpen}
        title="Delete project"
        description={`Permanently delete "${project.name}" along with all of its tasks and member records? This cannot be undone.`}
        confirmLabel="Delete project"
        onClose={() => setIsDeleteProjectOpen(false)}
        onConfirm={handleConfirmDeleteProject}
      />
    </main>
  );
}

export default function ProjectWorkspacePage() {
  return (
    <RequireAuth>
      <ProjectWorkspaceContent />
    </RequireAuth>
  );
}

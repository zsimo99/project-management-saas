'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, searchApi } from '@/lib/api';
import { attachDialogLightDismissFallback } from '@/lib/dialog';
import { TASK_PRIORITY_META, TASK_STATUS_META } from '@/lib/permissions';
import type { Project, SearchResponse, TaskWithProject } from '@/lib/types';
import { dispatchOpenTaskEvent } from '@/lib/ui-helpers';
import { SpinnerIcon } from './ui-icons';

interface CommandPaletteProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}

type PaletteItem =
  | {
      kind: 'project';
      key: string;
      href: string;
      project: Project;
    }
  | {
      kind: 'task';
      key: string;
      href: string;
      task: TaskWithProject;
    };

export function CommandPalette({
  open,
  onOpen,
  onClose,
}: CommandPaletteProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const listboxId = useId();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResponse>({
    projects: [],
    tasks: [],
  });
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const handleGlobalKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (open) {
          onClose();
        } else {
          onOpen();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [open, onOpen, onClose]);

  // Open / close native modal dialog
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari fallback for closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    return attachDialogLightDismissFallback(dialog, () => {
      dialog.close();
    });
  }, []);

  // Debounced search query with AbortController
  useEffect(() => {
    if (!open) {
      return;
    }

    const controller = new AbortController();
    const delayMs = query.trim() ? 180 : 0;

    const timer = window.setTimeout(() => {
      async function runSearch() {
        setIsSearching(true);
        try {
          const data = await searchApi.query(query, controller.signal);
          if (!controller.signal.aborted) {
            setResults(data);
            setSearchError(null);
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          if (!controller.signal.aborted) {
            setSearchError(
              err instanceof ApiError ? err.message : 'Search failed.',
            );
          }
        } finally {
          if (!controller.signal.aborted) {
            setIsSearching(false);
          }
        }
      }

      void runSearch();
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const flatItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [];
    for (const project of results.projects) {
      items.push({
        kind: 'project',
        key: `project-${project.id}`,
        href: `/projects/${encodeURIComponent(project.id)}`,
        project,
      });
    }
    for (const task of results.tasks) {
      items.push({
        kind: 'task',
        key: `task-${task.id}`,
        href: `/projects/${encodeURIComponent(task.projectId)}?task=${encodeURIComponent(task.id)}`,
        task,
      });
    }
    return items;
  }, [results]);

  const safeActiveIndex =
    flatItems.length === 0 ? -1 : Math.min(activeIndex, flatItems.length - 1);

  const handleClose = () => {
    setQuery('');
    setSearchError(null);
    setActiveIndex(0);
    onClose();
  };

  const navigateToItem = (item: PaletteItem) => {
    if (item.kind === 'task') {
      dispatchOpenTaskEvent(item.task.projectId, item.task.id);
    }
    handleClose();
    router.push(item.href);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (flatItems.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => {
        const current = Math.min(prev, flatItems.length - 1);
        return (current + 1) % flatItems.length;
      });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => {
        const current = Math.min(prev, flatItems.length - 1);
        return (current - 1 + flatItems.length) % flatItems.length;
      });
    } else if (event.key === 'Enter' && safeActiveIndex >= 0) {
      event.preventDefault();
      const target = flatItems[safeActiveIndex];
      if (target) {
        navigateToItem(target);
      }
    }
  };

  const projectCount = results.projects.length;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="mx-auto mt-16 mb-auto w-[min(calc(100%-2rem),38rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
    >
      <h2 id={titleId} className="visually-hidden">
        Quick search projects and tasks
      </h2>

      <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-zinc-800">
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="h-5 w-5 shrink-0 text-slate-400 dark:text-zinc-500"
        >
          <path
            fillRule="evenodd"
            d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
            clipRule="evenodd"
          />
        </svg>

        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={true}
          aria-controls={listboxId}
          aria-activedescendant={
            safeActiveIndex >= 0 && flatItems[safeActiveIndex]
              ? `${listboxId}-${flatItems[safeActiveIndex].key}`
              : undefined
          }
          aria-label="Search projects and tasks"
          placeholder="Search projects and tasks..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleInputKeyDown}
          className="min-h-10 flex-1 bg-transparent text-base text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-zinc-50 dark:placeholder:text-zinc-500"
        />

        {isSearching ? (
          <SpinnerIcon className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
        ) : null}

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          className="inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
        >
          Esc
        </button>
      </div>

      <div
        id={listboxId}
        role="listbox"
        aria-label="Search results"
        className="max-h-[min(26rem,65dvh)] overflow-y-auto p-2"
      >
        {searchError ? (
          <div className="rounded-xl px-3 py-4 text-sm text-red-700 dark:text-red-300">
            {searchError}
          </div>
        ) : flatItems.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">
              {isSearching
                ? 'Searching workspace...'
                : query.trim()
                  ? `No projects or tasks matched "${query.trim()}"`
                  : 'No projects or tasks found yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              Use ↑ ↓ arrows to navigate and Enter to open.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {results.projects.length > 0 ? (
              <div>
                <p className="px-2.5 py-1 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-zinc-400">
                  Projects
                </p>
                <div className="space-y-0.5">
                  {results.projects.map((project, index) => {
                    const isActive = safeActiveIndex === index;
                    const item = flatItems[index];
                    return (
                      <button
                        key={project.id}
                        id={`${listboxId}-project-${project.id}`}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => navigateToItem(item)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                          isActive
                            ? 'bg-indigo-50 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100'
                            : 'text-slate-800 hover:bg-slate-100/80 dark:text-zinc-200 dark:hover:bg-zinc-800/70'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {project.name}
                          </p>
                          {project.description ? (
                            <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                              {project.description}
                            </p>
                          ) : null}
                        </div>
                        <span className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                          Project
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {results.tasks.length > 0 ? (
              <div>
                <p className="px-2.5 py-1 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-zinc-400">
                  Tasks
                </p>
                <div className="space-y-0.5">
                  {results.tasks.map((task, idx) => {
                    const flatIndex = projectCount + idx;
                    const isActive = safeActiveIndex === flatIndex;
                    const item = flatItems[flatIndex];
                    const statusMeta = TASK_STATUS_META[task.status];
                    const priorityMeta = TASK_PRIORITY_META[task.priority];

                    return (
                      <button
                        key={task.id}
                        id={`${listboxId}-task-${task.id}`}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(flatIndex)}
                        onClick={() => navigateToItem(item)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                          isActive
                            ? 'bg-indigo-50 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100'
                            : 'text-slate-800 hover:bg-slate-100/80 dark:text-zinc-200 dark:hover:bg-zinc-800/70'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {task.title}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                            {task.project.name}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${priorityMeta.badgeClass}`}
                          >
                            {priorityMeta.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </dialog>
  );
}


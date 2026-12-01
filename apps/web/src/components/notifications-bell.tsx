'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ApiError, notificationsApi } from '@/lib/api';
import { formatRelativeTime } from '@/lib/date';
import type { NotificationItem } from '@/lib/types';
import { dispatchOpenTaskEvent } from '@/lib/ui-helpers';
import { subscribeUserStream } from '@/lib/user-stream';
import { useAuthStore } from '@/store/auth-store';
import { SpinnerIcon } from './ui-icons';

function getNotificationHref(item: NotificationItem): string | null {
  if (item.conversationId) {
    return `/messages?c=${encodeURIComponent(item.conversationId)}`;
  }
  if (!item.projectId) {
    return null;
  }
  if (item.taskId) {
    return `/projects/${encodeURIComponent(item.projectId)}?task=${encodeURIComponent(item.taskId)}`;
  }
  return `/projects/${encodeURIComponent(item.projectId)}`;
}

export function NotificationsBell() {
  const user = useAuthStore((s) => s.user);
  const userId = user?.id;

  const [{ items, unreadCount }, setNotificationsState] = useState<{
    items: NotificationItem[];
    unreadCount: number;
  }>({ items: [], unreadCount: 0 });
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const headingId = useId();

  // Fetch initial notifications and subscribe to live SSE stream when authenticated
  useEffect(() => {
    if (!userId) {
      return;
    }

    const controller = new AbortController();

    async function loadInitialNotifications() {
      setIsLoading(true);
      try {
        const data = await notificationsApi.list(controller.signal);
        if (!controller.signal.aborted) {
          setNotificationsState({
            items: data.items,
            unreadCount: data.unreadCount,
          });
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
              : 'Unable to load notifications.',
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadInitialNotifications();

    const unsubscribe = subscribeUserStream(userId, {
      onEvent: (event) => {
        if (event.type !== 'notification.created') {
          return;
        }
        const incoming = event.notification;
        setNotificationsState((prev) => {
          const exists = prev.items.some((n) => n.id === incoming.id);
          if (exists) {
            return {
              ...prev,
              items: prev.items.map((n) =>
                n.id === incoming.id ? incoming : n,
              ),
            };
          }
          return {
            items: [incoming, ...prev.items].slice(0, 30),
            unreadCount: !incoming.readAt
              ? prev.unreadCount + 1
              : prev.unreadCount,
          };
        });
      },
      onReconnect: () => void loadInitialNotifications(),
    });

    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [userId]);

  // Dismiss dropdown on Escape or outside pointerdown
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handlePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !containerRef.current?.contains(target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleMarkRead = async (notificationId: string) => {
    setNotificationsState((prev) => {
      let decremented = 0;
      const nextItems = prev.items.map((item) => {
        if (item.id === notificationId && !item.readAt) {
          decremented = 1;
          return { ...item, readAt: new Date().toISOString() };
        }
        return item;
      });
      return {
        items: nextItems,
        unreadCount: Math.max(0, prev.unreadCount - decremented),
      };
    });

    try {
      const updated = await notificationsApi.markRead(notificationId);
      setNotificationsState((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === updated.id ? updated : item,
        ),
      }));
    } catch {
      // Revert only if needed by refetching silently
      try {
        const fresh = await notificationsApi.list();
        setNotificationsState({
          items: fresh.items,
          unreadCount: fresh.unreadCount,
        });
      } catch {
        // Ignore silent recovery error
      }
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || isMarkingAll) {
      return;
    }
    setIsMarkingAll(true);
    try {
      await notificationsApi.markAllRead();
      const nowIso = new Date().toISOString();
      setNotificationsState((prev) => ({
        items: prev.items.map((item) =>
          item.readAt ? item : { ...item, readAt: nowIso },
        ),
        unreadCount: 0,
      }));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to mark notifications as read.',
      );
    } finally {
      setIsMarkingAll(false);
    }
  };

  if (!user) {
    return null;
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications'
        }
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative inline-flex h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50 dark:focus-visible:outline-indigo-400"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
        >
          <path d="M10 2.75A4.75 4.75 0 0 0 5.25 7.5c0 3.5-1.5 5.25-1.5 6h12.5c0-.75-1.5-2.5-1.5-6A4.75 4.75 0 0 0 10 2.75ZM8 16.25a2.1 2.1 0 0 0 4 0" />
        </svg>

        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute top-0.5 right-0 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white tabular-nums ring-2 ring-white dark:ring-zinc-900"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {isOpen ? (
        <section
          id={panelId}
          aria-labelledby={headingId}
          className="absolute right-0 z-40 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <h2
                id={headingId}
                className="text-sm font-semibold text-slate-900 dark:text-zinc-50"
              >
                Notifications
              </h2>
              {unreadCount > 0 ? (
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                  {unreadCount} new
                </span>
              ) : null}
            </div>

            <button
              type="button"
              disabled={unreadCount === 0 || isMarkingAll}
              onClick={() => void handleMarkAllRead()}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-45 dark:text-indigo-400 dark:hover:bg-indigo-950/50"
            >
              {isMarkingAll ? <SpinnerIcon className="h-3 w-3" /> : null}
              <span>Mark all read</span>
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800/80">
            {isLoading && items.length === 0 ? (
              <div className="flex items-center gap-2.5 px-4 py-6 text-sm text-slate-600 dark:text-zinc-400">
                <SpinnerIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>Loading notifications...</span>
              </div>
            ) : error ? (
              <div className="px-4 py-5 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">
                  You&apos;re all caught up
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  Task assignments, comments, and project invites appear here.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const href = getNotificationHref(item);
                const isUnread = !item.readAt;

                return (
                  <div
                    key={item.id}
                    className={`flex items-start justify-between gap-3 px-4 py-3 transition-colors ${
                      isUnread
                        ? 'bg-indigo-50/45 dark:bg-indigo-950/20'
                        : 'hover:bg-slate-50 dark:hover:bg-zinc-800/40'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          isUnread
                            ? 'bg-indigo-600 dark:bg-indigo-400'
                            : 'bg-transparent'
                        }`}
                      />

                      <div className="min-w-0 flex-1">
                        {href ? (
                          <Link
                            href={href}
                            onClick={() => {
                              if (isUnread) {
                                void handleMarkRead(item.id);
                              }
                              if (item.projectId && item.taskId) {
                                dispatchOpenTaskEvent(
                                  item.projectId,
                                  item.taskId,
                                );
                              }
                              setIsOpen(false);
                            }}
                            className="block rounded-sm text-sm leading-snug text-slate-900 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-100 dark:hover:text-indigo-300"
                          >
                            {item.message}
                          </Link>
                        ) : (
                          <p className="text-sm leading-snug text-slate-900 dark:text-zinc-100">
                            {item.message}
                          </p>
                        )}

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                          {item.project ? (
                            <span className="truncate font-medium text-slate-600 dark:text-zinc-300">
                              {item.project.name}
                            </span>
                          ) : null}
                          {item.project ? (
                            <span aria-hidden="true">•</span>
                          ) : null}
                          <span>{formatRelativeTime(item.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    {isUnread ? (
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(item.id)}
                        className="shrink-0 cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-indigo-300 dark:hover:bg-indigo-950/60"
                      >
                        Mark read
                      </button>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}


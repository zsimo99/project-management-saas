'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { subscribeUserStream } from '@/lib/user-stream';
import { useAuthStore } from '@/store/auth-store';
import { useChatStore } from '@/store/chat-store';
import { CommandPalette } from './command-palette';
import { NotificationsBell } from './notifications-bell';
import { BrandMark, SpinnerIcon } from './ui-icons';

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const userId = user?.id;
  const loadChats = useChatStore((s) => s.load);
  const applyChatEvent = useChatStore((s) => s.applyEvent);
  const unreadChats = useChatStore((s) =>
    s.ownerId === userId
      ? s.conversations.reduce((total, c) => total + c.unreadCount, 0)
      : 0,
  );

  useEffect(() => {
    if (!userId) {
      return;
    }
    void loadChats(userId);
    return subscribeUserStream(userId, {
      onEvent: (event) => applyChatEvent(event, userId),
      onReconnect: () => void loadChats(userId),
    });
  }, [userId, loadChats, applyChatEvent]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      router.replace('/login');
    } finally {
      setIsLoggingOut(false);
    }
  };

  const isDashboardActive = pathname === '/dashboard';
  const isMessagesActive = pathname === '/messages';
  const isProjectsActive =
    pathname === '/projects' || pathname.startsWith('/projects/');

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/90">
      <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-2 sm:px-6">
        <div className="flex items-center gap-3 sm:gap-6">
          <Link
            href="/projects"
            className="inline-flex items-center gap-2.5 rounded-lg text-base font-semibold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600 dark:text-zinc-50 dark:focus-visible:outline-indigo-400"
          >
            <BrandMark className="h-6 w-6" />
            <span className="sr-only sm:not-sr-only">Project Management</span>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-1">
            <Link
              href="/dashboard"
              aria-current={isDashboardActive ? 'page' : undefined}
              className={`inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                isDashboardActive
                  ? 'bg-slate-100 text-slate-900 dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              Dashboard
            </Link>
            <Link
              href="/projects"
              aria-current={isProjectsActive ? 'page' : undefined}
              className={`inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                isProjectsActive
                  ? 'bg-slate-100 text-slate-900 dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              Projects
            </Link>
            <Link
              href="/messages"
              aria-current={isMessagesActive ? 'page' : undefined}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                isMessagesActive
                  ? 'bg-slate-100 text-slate-900 dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              Messages
              {unreadChats > 0 ? (
                <span className="min-w-5 rounded-full bg-indigo-600 px-1.5 text-center text-[11px] leading-5 font-bold text-white tabular-nums">
                  {unreadChats > 99 ? '99+' : unreadChats}
                  <span className="sr-only"> unread</span>
                </span>
              ) : null}
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                aria-label="Search projects and tasks (Command+K)"
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50/80 px-3 text-sm text-slate-600 transition-colors hover:border-slate-400 hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:focus-visible:outline-indigo-400"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="h-4 w-4 text-slate-400 dark:text-zinc-500"
                >
                  <path
                    fillRule="evenodd"
                    d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
                    clipRule="evenodd"
                  />
                </svg>
                <span className="hidden md:inline">Search</span>
                <kbd className="hidden rounded border border-slate-300 bg-white px-1.5 py-0.5 font-sans text-[11px] font-medium text-slate-500 sm:inline dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400">
                  ⌘K
                </kbd>
              </button>

              <NotificationsBell />

              <div className="hidden items-center gap-2.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 lg:flex dark:border-zinc-800 dark:bg-zinc-900">
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white"
                >
                  {user.name.trim().charAt(0).toUpperCase() || 'U'}
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-xs font-medium text-slate-900 dark:text-zinc-100">
                    {user.name}
                  </p>
                  <p className="truncate text-[11px] text-slate-600 dark:text-zinc-400">
                    {user.email}
                  </p>
                </div>
              </div>
            </>
          ) : null}

          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-indigo-400"
          >
            {isLoggingOut ? <SpinnerIcon className="h-3.5 w-3.5" /> : null}
            <span>{isLoggingOut ? 'Signing out...' : 'Sign out'}</span>
          </button>
        </div>
      </div>

      {user ? (
        <CommandPalette
          open={isSearchOpen}
          onOpen={() => setIsSearchOpen(true)}
          onClose={() => setIsSearchOpen(false)}
        />
      ) : null}
    </header>
  );
}

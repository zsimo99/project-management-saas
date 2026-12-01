'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { APP_NAME } from '@/lib/app-name';
import {
  getThemeChoice,
  setThemeChoice,
  subscribeTheme,
  type ThemeChoice,
} from '@/lib/theme';
import type { AuthUser } from '@/lib/types';
import { subscribeUserStream } from '@/lib/user-stream';
import { useAuthStore } from '@/store/auth-store';
import { useChatStore } from '@/store/chat-store';
import { useProjectStore } from '@/store/project-store';
import { CommandPalette } from './command-palette';
import { NotificationsBell } from './notifications-bell';
import { Avatar, ProjectGlyph } from './task-bits';
import { BrandMark, Icon, SpinnerIcon } from './ui-icons';

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 dark:focus-visible:outline-indigo-400';
const ICON_BUTTON = `inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 pointer-coarse:h-11 pointer-coarse:w-11 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 ${FOCUS}`;

function navItemClass(active: boolean): string {
  return `flex min-h-8 items-center gap-2.5 rounded-lg px-2 text-[13px] font-medium transition-colors pointer-coarse:min-h-11 ${FOCUS} ${
    active
      ? 'bg-slate-200/70 text-slate-900 dark:bg-zinc-800 dark:text-zinc-50'
      : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
  }`;
}

const THEMES: ReadonlyArray<readonly [ThemeChoice, string]> = [
  ['system', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

function ThemePicker() {
  const choice = useSyncExternalStore<ThemeChoice>(
    subscribeTheme,
    getThemeChoice,
    () => 'system',
  );
  const name = useId();
  return (
    <fieldset className="px-2 py-1.5">
      <legend className="mb-1.5 text-xs font-medium text-slate-600 dark:text-zinc-400">
        Theme
      </legend>
      <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-zinc-950">
        {THEMES.map(([value, label]) => (
          <label
            key={value}
            className="flex min-h-7 cursor-pointer items-center justify-center rounded-md text-xs font-medium text-slate-600 has-checked:bg-white has-checked:text-slate-900 has-checked:shadow-xs has-focus-visible:outline-2 has-focus-visible:outline-indigo-600 pointer-coarse:min-h-10 dark:text-zinc-400 dark:has-checked:bg-zinc-800 dark:has-checked:text-zinc-50"
          >
            <input
              type="radio"
              name={name}
              value={value}
              checked={choice === value}
              onChange={() => setThemeChoice(value)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function UserMenu({ user }: { user: AuthUser }) {
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Keeps the mobile sidebar dialog open while its menu closes
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      router.replace('/login');
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative border-t border-slate-200 p-2 dark:border-zinc-800"
    >
      {isOpen ? (
        <div
          id={panelId}
          className="absolute inset-x-2 bottom-full z-30 mb-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
        >
          <Link
            href="/settings"
            onClick={() => setIsOpen(false)}
            className={`flex min-h-8 w-full items-center gap-2.5 rounded-lg px-2 text-[13px] font-medium text-slate-700 hover:bg-slate-100 pointer-coarse:min-h-11 dark:text-zinc-200 dark:hover:bg-zinc-800 ${FOCUS}`}
          >
            <Icon name="settings" />
            Account settings
          </Link>
          <ThemePicker />
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={isLoggingOut}
            className={`flex min-h-8 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[13px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 pointer-coarse:min-h-11 dark:text-zinc-200 dark:hover:bg-zinc-800 ${FOCUS}`}
          >
            {isLoggingOut ? <SpinnerIcon /> : <Icon name="logout" />}
            {isLoggingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      ) : null}

      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        aria-label={`Account menu for ${user.name}`}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-200/50 dark:hover:bg-zinc-800/60 ${FOCUS}`}
      >
        <Avatar user={user} size="md" />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[13px] font-medium text-slate-900 dark:text-zinc-100">
            {user.name}
          </span>
          <span className="block truncate text-xs text-slate-600 dark:text-zinc-400">
            {user.email}
          </span>
        </span>
        <Icon
          name="chevron"
          className={`h-4 w-4 text-slate-400 dark:text-zinc-500 ${isOpen ? '' : 'rotate-180'}`}
        />
      </button>
    </div>
  );
}

function SidebarContent({
  user,
  onSearch,
}: {
  user: AuthUser;
  onSearch: () => void;
}) {
  const pathname = usePathname();
  const projects = useProjectStore((s) =>
    s.ownerId === user.id ? s.projects : null,
  );
  const unreadChats = useChatStore((s) =>
    s.ownerId === user.id
      ? s.conversations.reduce((total, c) => total + c.unreadCount, 0)
      : 0,
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-2 pt-2">
        <Link
          href="/dashboard"
          className={`flex h-10 items-center gap-2.5 rounded-lg px-2 text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-50 ${FOCUS}`}
        >
          <BrandMark className="h-6 w-6" />
          {APP_NAME}
        </Link>
        <button
          type="button"
          onClick={onSearch}
          aria-label="Search projects and tasks (Command+K)"
          className={`mt-2 flex min-h-8 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2 text-[13px] text-slate-600 transition-colors hover:border-slate-300 pointer-coarse:min-h-11 dark:border-zinc-700/70 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-600 ${FOCUS}`}
        >
          <Icon name="search" />
          <span className="flex-1 text-left">Search</span>
          <kbd className="font-sans text-[11px] text-slate-500 dark:text-zinc-400">
            ⌘K
          </kbd>
        </button>
      </div>

      <nav
        aria-label="Primary"
        className="min-h-0 flex-1 overflow-y-auto px-2 pt-3 pb-4"
      >
        <ul className="space-y-0.5">
          <li>
            <Link
              href="/dashboard"
              aria-current={pathname === '/dashboard' ? 'page' : undefined}
              className={navItemClass(pathname === '/dashboard')}
            >
              <Icon name="home" className="h-[18px] w-[18px]" />
              Dashboard
            </Link>
          </li>
          <li>
            <Link
              href="/messages"
              aria-current={pathname === '/messages' ? 'page' : undefined}
              className={navItemClass(pathname === '/messages')}
            >
              <Icon name="chat" className="h-[18px] w-[18px]" />
              <span className="flex-1">Messages</span>
              {unreadChats > 0 ? (
                <span className="min-w-5 rounded-full bg-indigo-600 px-1.5 text-center text-[11px] leading-5 font-semibold text-white tabular-nums">
                  {unreadChats > 99 ? '99+' : unreadChats}
                  <span className="sr-only"> unread</span>
                </span>
              ) : null}
            </Link>
          </li>
          <li>
            <Link
              href="/projects"
              aria-current={pathname === '/projects' ? 'page' : undefined}
              className={navItemClass(pathname === '/projects')}
            >
              <Icon name="folder" className="h-[18px] w-[18px]" />
              Projects
            </Link>
          </li>
        </ul>

        {projects && projects.length > 0 ? (
          <>
            <h2 className="mt-5 mb-1 px-2 text-xs font-medium text-slate-500 dark:text-zinc-400">
              Your projects
            </h2>
            <ul className="space-y-0.5">
              {projects.map((project) => {
                const href = `/projects/${project.id}`;
                const active = pathname === href;
                return (
                  <li key={project.id}>
                    <Link
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      className={navItemClass(active)}
                    >
                      <ProjectGlyph
                        name={project.name}
                        className="h-[18px] w-[18px] rounded text-[10px]"
                      />
                      <span className="truncate">{project.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
      </nav>

      <UserMenu user={user} />
    </div>
  );
}

/** Off-canvas copy of the sidebar for screens too narrow to keep it open. */
function MobileSidebar({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Navigation"
      onClose={onClose}
      onClick={(event) => {
        const target = event.target as HTMLElement;
        // The dialog itself is the target only when its backdrop is clicked
        if (target === event.currentTarget || target.closest('a')) {
          event.currentTarget.close();
        }
      }}
      className="m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-slate-200 bg-slate-100 p-0 text-slate-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
    >
      {children}
    </dialog>
  );
}

function Breadcrumb() {
  const pathname = usePathname();
  const projects = useProjectStore((s) => s.projects);

  if (pathname.startsWith('/projects/')) {
    const id = pathname.split('/')[2];
    const project = projects.find((p) => p.id === id);
    return (
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
          <li>
            <Link
              href="/projects"
              className={`rounded-md text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 ${FOCUS}`}
            >
              Projects
            </Link>
          </li>
          <li aria-hidden="true" className="text-slate-400 dark:text-zinc-600">
            /
          </li>
          <li
            aria-current="page"
            className="truncate font-medium text-slate-900 dark:text-zinc-100"
          >
            {project?.name ?? 'Project'}
          </li>
        </ol>
      </nav>
    );
  }

  const title =
    pathname === '/messages'
      ? 'Messages'
      : pathname === '/projects'
        ? 'Projects'
        : pathname === '/settings'
          ? 'Account settings'
          : 'Dashboard';
  return (
    <p className="truncate text-[13px] font-medium text-slate-900 dark:text-zinc-100">
      {title}
    </p>
  );
}

export function AppShell({
  user,
  children,
}: {
  user: AuthUser;
  children: ReactNode;
}) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const userId = user.id;
  const loadChats = useChatStore((s) => s.load);
  const applyChatEvent = useChatStore((s) => s.applyEvent);
  const loadProjects = useProjectStore((s) => s.load);
  const pathname = usePathname();

  useEffect(() => {
    void loadChats(userId);
    return subscribeUserStream(userId, {
      onEvent: (event) => applyChatEvent(event, userId),
      onReconnect: () => void loadChats(userId),
    });
  }, [userId, loadChats, applyChatEvent]);

  // Refreshed on navigation, so projects joined or left elsewhere show up
  useEffect(() => {
    void loadProjects(userId);
  }, [userId, loadProjects, pathname]);

  const openSearch = () => {
    setIsMenuOpen(false);
    setIsSearchOpen(true);
  };

  return (
    <div className="flex min-h-dvh flex-1 bg-white dark:bg-zinc-900">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 border-r border-slate-200 bg-slate-100/70 lg:block dark:border-zinc-800 dark:bg-zinc-950">
        <SidebarContent user={user} onSearch={openSearch} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-12 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-2 sm:px-4 lg:pl-6 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setIsMenuOpen(true)}
            className={`${ICON_BUTTON} lg:hidden`}
          >
            <Icon name="menu" className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <Breadcrumb />
          </div>
          <button
            type="button"
            aria-label="Search"
            onClick={openSearch}
            className={`${ICON_BUTTON} lg:hidden`}
          >
            <Icon name="search" className="h-5 w-5" />
          </button>
          <NotificationsBell />
        </header>
        {children}
      </div>

      {isMenuOpen ? (
        <MobileSidebar onClose={() => setIsMenuOpen(false)}>
          <SidebarContent user={user} onSearch={openSearch} />
        </MobileSidebar>
      ) : null}
      <CommandPalette
        open={isSearchOpen}
        onOpen={() => setIsSearchOpen(true)}
        onClose={() => setIsSearchOpen(false)}
      />
    </div>
  );
}

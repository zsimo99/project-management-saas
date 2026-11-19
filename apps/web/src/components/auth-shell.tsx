import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandMark } from './ui-icons';

interface AuthShellProps {
  children: ReactNode;
}

const HIGHLIGHTS = [
  'Role-based project access (Owner, Admin, Member, Viewer)',
  'Task tracking with statuses, priorities, and team assignees',
  'HttpOnly cookie sessions with automatic token rotation',
] as const;

const PREVIEW_TASKS = [
  {
    title: 'Connect Next.js session cookies',
    status: 'IN_PROGRESS',
    statusClass:
      'bg-amber-400/15 text-amber-200 border border-amber-400/30',
  },
  {
    title: 'Configure project RBAC permissions',
    status: 'DONE',
    statusClass:
      'bg-emerald-400/15 text-emerald-200 border border-emerald-400/30',
  },
  {
    title: 'Build Kanban board & filters',
    status: 'TODO',
    statusClass:
      'bg-slate-400/15 text-slate-200 border border-slate-400/30',
  },
] as const;

export function AuthShell({ children }: AuthShellProps) {
  return (
    <div className="grid min-h-screen flex-1 lg:grid-cols-2 bg-slate-50 dark:bg-zinc-950">
      <aside
        aria-label="Workspace overview"
        className="relative hidden flex-col justify-between overflow-hidden border-r border-slate-800 bg-slate-900 px-12 py-10 text-slate-100 lg:flex"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full bg-sky-500/10 blur-3xl"
        />

        <div className="relative z-10">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-lg text-lg font-semibold tracking-tight text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-400"
          >
            <BrandMark />
            <span>Project Management</span>
          </Link>
        </div>

        <div className="relative z-10 my-auto max-w-md space-y-8 py-8">
          <div className="space-y-3">
            <p className="text-3xl font-semibold leading-tight tracking-tight text-white">
              Ship projects faster with clear ownership and focused tasks.
            </p>
            <p className="text-base leading-relaxed text-slate-300">
              Organize teams, enforce role permissions, and track work from
              backlog to done in one workspace.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-700/80 bg-slate-950/70 p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Active Project
                </p>
                <p className="mt-0.5 text-sm font-semibold text-white">
                  SaaS Platform Launch
                </p>
              </div>
              <span className="rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-0.5 text-xs font-medium text-indigo-200">
                OWNER
              </span>
            </div>

            <ul role="list" className="mt-4 space-y-2.5">
              {PREVIEW_TASKS.map((task) => (
                <li
                  key={task.title}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-800/80 bg-slate-900/70 px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-slate-200">
                    {task.title}
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ${task.statusClass}`}
                  >
                    {task.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <ul role="list" className="space-y-2.5 text-sm text-slate-300">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Secured with HttpOnly cookies &amp; database-backed refresh rotation.
        </p>
      </aside>

      <main className="flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="mb-8 lg:hidden">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg text-base font-semibold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600 dark:text-zinc-50"
          >
            <BrandMark />
            <span>Project Management</span>
          </Link>
        </div>

        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}


'use client';

import { useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { APP_NAME } from '@/lib/app-name';
import boardDark from '@/assets/board-dark.png';
import boardLight from '@/assets/board-light.png';
import { useAuthStore } from '@/store/auth-store';
import { BrandMark, SpinnerIcon } from '@/components/ui-icons';

const FEATURES = [
  {
    title: 'A board that stays in sync',
    body: 'Drag a card and everyone viewing the project sees it move. You can see who else is looking.',
  },
  {
    title: 'Chat next to the work',
    body: 'Project channels, group channels and direct messages, with mentions and file sharing.',
  },
  {
    title: 'Access that follows the team',
    body: 'Owners, admins, members and viewers each get the right permissions, checked on every request.',
  },
] as const;

const PRIMARY =
  'inline-flex min-h-10 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 pointer-coarse:min-h-12 dark:focus-visible:outline-indigo-400';
const SECONDARY =
  'inline-flex min-h-10 items-center justify-center rounded-lg px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 pointer-coarse:min-h-12 dark:text-zinc-100 dark:hover:bg-zinc-800';

export default function HomePage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const isLoading = useAuthStore((s) => s.isLoading);
  const hasInitialized = useAuthStore((s) => s.hasInitialized);

  useEffect(() => {
    if (hasInitialized && user) {
      router.replace('/projects');
    }
  }, [hasInitialized, user, router]);

  if (!hasInitialized || isLoading || user) {
    return (
      <main className="flex flex-1 items-center justify-center bg-white dark:bg-zinc-950">
        <div className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-zinc-400">
          <SpinnerIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>
            {user ? 'Opening your projects...' : 'Checking your session...'}
          </span>
        </div>
      </main>
    );
  }

  return (
    <div className="flex-1 bg-white dark:bg-zinc-950">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <span className="inline-flex items-center gap-2.5 text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
          <BrandMark />
          {APP_NAME}
        </span>
        <Link href="/login" className={SECONDARY}>
          Sign in
        </Link>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="max-w-2xl pt-12 sm:pt-20">
          <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight text-balance text-slate-900 sm:text-5xl dark:text-zinc-50">
            Plan the work and talk about it in one place
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-zinc-400">
            Boards, tasks and team chat for every project you are part of, with
            live updates and permissions per role.
          </p>
          <div className="mt-7 flex flex-wrap gap-2">
            <Link href="/register" className={PRIMARY}>
              Create account
            </Link>
            <Link href="/login" className={SECONDARY}>
              Sign in
            </Link>
          </div>
        </div>

        <div className="mt-12 overflow-hidden rounded-xl border border-slate-200 shadow-2xl sm:mt-16 dark:border-zinc-800">
          <Image
            src={boardLight}
            alt="Project board with four columns of tasks, showing priorities, labels, due dates and assignees"
            priority
            className="w-full dark:hidden"
          />
          <Image
            src={boardDark}
            alt="Project board with four columns of tasks, showing priorities, labels, due dates and assignees"
            priority
            className="hidden w-full dark:block"
          />
        </div>

        <ul className="mt-14 grid gap-8 sm:grid-cols-3">
          {FEATURES.map((feature) => (
            <li key={feature.title}>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
                {feature.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                {feature.body}
              </p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}

'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { BrandMark, SpinnerIcon } from '@/components/ui-icons';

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

  return (
    <main className="flex flex-1 items-center justify-center bg-slate-50 px-4 py-12 dark:bg-zinc-950">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2.5">
          <BrandMark className="h-7 w-7" />
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
            Project Management
          </h1>
        </div>

        {!hasInitialized || isLoading ? (
          <div className="mt-6 flex items-center gap-2.5 text-sm text-slate-600 dark:text-zinc-400">
            <SpinnerIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>Checking your session...</span>
          </div>
        ) : user ? (
          <div className="mt-6 flex items-center gap-2.5 text-sm text-slate-600 dark:text-zinc-400">
            <SpinnerIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>Redirecting to your projects...</span>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
              Organize projects, manage role-based team access, and track tasks
              from backlog to done. Sign in or create an account to open your
              workspace.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:focus-visible:outline-indigo-400"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-indigo-400"
              >
                Create account
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

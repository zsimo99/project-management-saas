'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { AppHeader } from './app-header';
import { SpinnerIcon } from './ui-icons';

export function RequireAuth({ children }: { children: ReactNode }) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const isLoading = useAuthStore((s) => s.isLoading);
  const hasInitialized = useAuthStore((s) => s.hasInitialized);

  useEffect(() => {
    if (hasInitialized && !isLoading && !user) {
      router.replace('/login');
    }
  }, [hasInitialized, isLoading, user, router]);

  if (!hasInitialized || isLoading) {
    return (
      <div className="flex min-h-screen flex-1 items-center justify-center bg-slate-50 px-4 dark:bg-zinc-950">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-medium text-slate-700 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          <SpinnerIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>Loading your workspace...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="flex min-h-screen flex-1 flex-col bg-slate-50 dark:bg-zinc-950">
      <AppHeader />
      {children}
    </div>
  );
}


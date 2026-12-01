'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { AppShell } from './app-shell';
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
        <div className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-zinc-400">
          <SpinnerIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>Loading your workspace...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return <AppShell user={user}>{children}</AppShell>;
}

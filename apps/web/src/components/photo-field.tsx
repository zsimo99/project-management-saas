'use client';

import { useRef, useState } from 'react';
import { authApi } from '@/lib/api';
import { PHOTO_ACCEPT, preparePhoto } from '@/lib/photo';
import type { AuthUser } from '@/lib/types';
import { useAuthStore } from '@/store/auth-store';
import { Avatar } from './task-bits';
import { SpinnerIcon } from './ui-icons';

const BUTTON =
  'inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11';

export function PhotoField({ user }: { user: AuthUser }) {
  const setUser = useAuthStore((s) => s.setUser);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  const run = async (task: () => Promise<AuthUser>, done: string) => {
    setIsBusy(true);
    setError(null);
    setStatus('');
    try {
      setUser(await task());
      setStatus(done);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update your photo.',
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      <Avatar user={user} size="lg" />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-50">
          {user.name}
        </p>
        <p className="truncate text-xs text-slate-600 dark:text-zinc-400">
          {user.email}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <input
            ref={inputRef}
            type="file"
            accept={PHOTO_ACCEPT}
            aria-hidden="true"
            tabIndex={-1}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {
                void run(
                  async () => authApi.updateAvatar(await preparePhoto(file)),
                  'Photo updated',
                );
              }
            }}
          />
          <button
            type="button"
            disabled={isBusy}
            onClick={() => inputRef.current?.click()}
            className={`${BUTTON} border border-slate-300 text-slate-800 hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`}
          >
            {isBusy ? <SpinnerIcon className="h-3.5 w-3.5" /> : null}
            {user.avatarVersion ? 'Change photo' : 'Upload photo'}
          </button>
          {user.avatarVersion ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void run(() => authApi.removeAvatar(), 'Photo removed')
              }
              className={`${BUTTON} text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60`}
            >
              Remove photo
            </button>
          ) : null}
          <span
            role="status"
            className="px-1 text-[13px] text-emerald-700 dark:text-emerald-400"
          >
            {status}
          </span>
        </div>
        {error ? (
          <p
            role="alert"
            className="mt-1.5 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

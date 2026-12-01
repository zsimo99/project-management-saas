'use client';

import { useId, useState, type FormEvent } from 'react';
import { ApiError, authApi } from '@/lib/api';
import type { AuthUser } from '@/lib/types';
import { useAuthStore } from '@/store/auth-store';
import { PhotoField } from './photo-field';
import { ErrorIcon, SpinnerIcon } from './ui-icons';

const MIN_NAME_LENGTH = 6;
const MAX_BIO_LENGTH = 300;

const FIELD =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 aria-invalid:border-red-600 pointer-coarse:text-base dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:focus-visible:outline-indigo-400';
const LABEL =
  'mb-1.5 block text-[13px] font-medium text-slate-900 dark:text-zinc-100';
const HINT = 'mt-1.5 text-xs text-slate-600 dark:text-zinc-400';

export function ProfileForm({ user }: { user: AuthUser }) {
  const setUser = useAuthStore((s) => s.setUser);
  const id = useId();
  const [name, setName] = useState(user.name);
  const [jobTitle, setJobTitle] = useState(user.jobTitle ?? '');
  const [bio, setBio] = useState(user.bio ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const isDirty =
    name.trim() !== user.name ||
    jobTitle.trim() !== (user.jobTitle ?? '') ||
    bio.trim() !== (user.bio ?? '');

  const edit = (apply: () => void) => {
    apply();
    setIsSaved(false);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < MIN_NAME_LENGTH) {
      setNameError(`Use at least ${MIN_NAME_LENGTH} characters.`);
      document.getElementById(`${id}-name`)?.focus();
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const updated = await authApi.updateProfile({ name, jobTitle, bio });
      setUser(updated);
      setName(updated.name);
      setJobTitle(updated.jobTitle ?? '');
      setBio(updated.bio ?? '');
      setIsSaved(true);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to save your profile.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section aria-labelledby={`${id}-heading`}>
      <h2
        id={`${id}-heading`}
        className="text-sm font-semibold text-slate-900 dark:text-zinc-50"
      >
        Profile
      </h2>
      <p className="mt-1 text-[13px] text-slate-600 dark:text-zinc-400">
        People who share a project with you can see this.
      </p>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-4 space-y-4 rounded-xl border border-slate-200 p-4 sm:p-5 dark:border-zinc-800"
      >
        <PhotoField user={user} />

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-name`} className={LABEL}>
              Full name
            </label>
            <input
              id={`${id}-name`}
              type="text"
              autoComplete="name"
              required
              maxLength={80}
              value={name}
              onChange={(e) =>
                edit(() => {
                  setName(e.target.value);
                  setNameError(null);
                })
              }
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `${id}-name-error` : undefined}
              className={FIELD}
            />
            {nameError ? (
              <p
                id={`${id}-name-error`}
                className="mt-1.5 text-xs text-red-700 dark:text-red-300"
              >
                {nameError}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor={`${id}-job`} className={LABEL}>
              Job title
            </label>
            <input
              id={`${id}-job`}
              type="text"
              autoComplete="organization-title"
              maxLength={80}
              placeholder="e.g. Product designer"
              value={jobTitle}
              onChange={(e) => edit(() => setJobTitle(e.target.value))}
              className={FIELD}
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${id}-bio`} className={LABEL}>
            Bio
          </label>
          <textarea
            id={`${id}-bio`}
            rows={3}
            maxLength={MAX_BIO_LENGTH}
            placeholder="What you work on"
            value={bio}
            onChange={(e) => edit(() => setBio(e.target.value))}
            aria-describedby={`${id}-bio-hint`}
            className={`${FIELD} resize-y`}
          />
          <p id={`${id}-bio-hint`} className={`${HINT} tabular-nums`}>
            {bio.length} of {MAX_BIO_LENGTH} characters
          </p>
        </div>

        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300"
          >
            <ErrorIcon />
            {error}
          </p>
        ) : null}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={!isDirty || isSaving}
            className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11"
          >
            {isSaving ? <SpinnerIcon /> : null}
            {isSaving ? 'Saving...' : 'Save profile'}
          </button>
          <p
            role="status"
            className="text-[13px] text-emerald-700 dark:text-emerald-400"
          >
            {isSaved && !isDirty ? 'Profile saved' : ''}
          </p>
        </div>
      </form>
    </section>
  );
}

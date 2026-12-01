'use client';

import { useId, useState, type FormEvent } from 'react';
import { ApiError, authApi } from '@/lib/api';
import type { AuthUser } from '@/lib/types';
import { ErrorIcon, SpinnerIcon } from './ui-icons';

const MIN_LENGTH = 8;
const MAX_BYTES = 72; // longer passwords would be cut by the hash function

const FIELD =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 aria-invalid:border-red-600 pointer-coarse:text-base dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus-visible:outline-indigo-400';

type FieldName = 'current' | 'next' | 'repeat';

const EMPTY: Record<FieldName, string> = { current: '', next: '', repeat: '' };

const FIELDS: ReadonlyArray<{
  name: FieldName;
  label: string;
  autoComplete: string;
}> = [
  {
    name: 'current',
    label: 'Current password',
    autoComplete: 'current-password',
  },
  { name: 'next', label: 'New password', autoComplete: 'new-password' },
  {
    name: 'repeat',
    label: 'Repeat new password',
    autoComplete: 'new-password',
  },
];

function validate(values: Record<FieldName, string>) {
  const errors: Partial<Record<FieldName, string>> = {};
  if (!values.current) {
    errors.current = 'Enter your current password.';
  }
  if (values.next.length < MIN_LENGTH) {
    errors.next = `Use at least ${MIN_LENGTH} characters.`;
  } else if (new TextEncoder().encode(values.next).length > MAX_BYTES) {
    errors.next = `Use at most ${MAX_BYTES} characters.`;
  } else if (values.next === values.current) {
    errors.next = 'Choose a different password.';
  }
  if (values.repeat !== values.next) {
    errors.repeat = 'The passwords do not match.';
  }
  return errors;
}

export function PasswordForm({
  user,
  onChanged,
}: {
  user: AuthUser;
  onChanged: () => void;
}) {
  const id = useId();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [isVisible, setIsVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setStatus('');
    const found = validate(values);
    setErrors(found);
    const firstInvalid = FIELDS.find(({ name }) => found[name]);
    if (firstInvalid) {
      document.getElementById(`${id}-${firstInvalid.name}`)?.focus();
      return;
    }

    setIsSaving(true);
    try {
      const { revokedIds } = await authApi.changePassword({
        currentPassword: values.current,
        newPassword: values.next,
      });
      setValues(EMPTY);
      setIsVisible(false);
      setStatus(
        revokedIds.length === 0
          ? 'Password changed'
          : `Password changed, ${revokedIds.length} other ${revokedIds.length === 1 ? 'device' : 'devices'} logged out`,
      );
      onChanged();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to change your password.',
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
        Password
      </h2>
      <p className="mt-1 text-[13px] text-slate-600 dark:text-zinc-400">
        Changing it logs out all your other devices.
      </p>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-4 space-y-4 rounded-xl border border-slate-200 p-4 sm:p-5 dark:border-zinc-800"
      >
        {/* Tells password managers which account this is */}
        <input
          type="email"
          name="username"
          autoComplete="username"
          value={user.email}
          readOnly
          hidden
        />

        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map(({ name, label, autoComplete }) => (
            <div
              key={name}
              className={name === 'current' ? 'sm:col-span-2 sm:pr-[calc(50%+0.5rem)]' : ''}
            >
              <label
                htmlFor={`${id}-${name}`}
                className="mb-1.5 block text-[13px] font-medium text-slate-900 dark:text-zinc-100"
              >
                {label}
              </label>
              <input
                id={`${id}-${name}`}
                type={isVisible ? 'text' : 'password'}
                autoComplete={autoComplete}
                value={values[name]}
                onChange={(e) => {
                  setValues((prev) => ({ ...prev, [name]: e.target.value }));
                  setErrors((prev) => ({ ...prev, [name]: undefined }));
                  setError(null);
                  setStatus('');
                }}
                aria-invalid={errors[name] ? true : undefined}
                aria-describedby={
                  errors[name] ? `${id}-${name}-error` : undefined
                }
                className={FIELD}
              />
              {errors[name] ? (
                <p
                  id={`${id}-${name}-error`}
                  className="mt-1.5 text-xs text-red-700 dark:text-red-300"
                >
                  {errors[name]}
                </p>
              ) : null}
            </div>
          ))}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-slate-700 dark:text-zinc-300">
          <input
            type="checkbox"
            checked={isVisible}
            onChange={(e) => setIsVisible(e.target.checked)}
            className="h-4 w-4 accent-indigo-600 pointer-coarse:h-5 pointer-coarse:w-5 dark:accent-indigo-400"
          />
          Show passwords
        </label>

        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300"
          >
            <ErrorIcon />
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11"
          >
            {isSaving ? <SpinnerIcon /> : null}
            {isSaving ? 'Changing...' : 'Change password'}
          </button>
          <p
            role="status"
            className="text-[13px] text-emerald-700 dark:text-emerald-400"
          >
            {status}
          </p>
        </div>
      </form>
    </section>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, authApi } from '@/lib/api';
import { formatRelativeTime, formatTimestampDate } from '@/lib/date';
import type { DeviceSession, RevokeSessionsInput } from '@/lib/types';
import { useAuthStore } from '@/store/auth-store';
import { ConfirmDialog } from './confirm-dialog';
import { Icon, SpinnerIcon } from './ui-icons';

const BUTTON =
  'inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-slate-300 px-3 text-[13px] font-medium transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11 dark:border-zinc-700 dark:hover:bg-zinc-800';
const NEUTRAL = `${BUTTON} text-slate-800 dark:text-zinc-200`;
const DANGER = `${BUTTON} text-red-700 dark:text-red-400`;

function deviceName({ browser, os }: DeviceSession): string {
  if (browser && os) {
    return `${browser} on ${os}`;
  }
  return browser ?? os ?? 'Unknown device';
}

interface PendingRevoke {
  input: RevokeSessionsInput;
  title: string;
  description: string;
  confirmLabel: string;
}

export function DevicesPanel() {
  const router = useRouter();
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const [devices, setDevices] = useState<DeviceSession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<PendingRevoke | null>(null);
  const [status, setStatus] = useState('');

  const showError = (err: unknown) =>
    setError(
      err instanceof ApiError ? err.message : 'Unable to load your devices.',
    );

  useEffect(() => {
    const controller = new AbortController();
    authApi
      .listSessions(controller.signal)
      .then(setDevices)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          showError(err);
        }
      });
    return () => controller.abort();
  }, []);

  const retry = () => {
    setError(null);
    authApi.listSessions().then(setDevices).catch(showError);
  };

  const confirmRevoke = async () => {
    if (!pending) {
      return;
    }
    const { revokedIds, signedOut } = await authApi.revokeSessions(
      pending.input,
    );
    if (signedOut) {
      clearAuth();
      router.replace('/login');
      return;
    }
    const revoked = new Set(revokedIds);
    setDevices((prev) => prev?.filter((d) => !revoked.has(d.id)) ?? null);
    setSelected(new Set());
    setStatus(
      `Logged out ${revokedIds.length} ${revokedIds.length === 1 ? 'device' : 'devices'}`,
    );
  };

  const others = (devices ?? []).filter((d) => !d.isCurrent);
  const chosen = (devices ?? []).filter((d) => selected.has(d.id));
  const includesCurrent = chosen.some((d) => d.isCurrent);

  const askSelected = () =>
    setPending({
      input: { scope: 'selected', sessionIds: chosen.map((d) => d.id) },
      title: 'Log out selected devices',
      description: `${chosen.length === 1 ? `${deviceName(chosen[0])} is` : `${chosen.length} devices are`} logged out right away.${includesCurrent ? ' This includes the device you are using.' : ''}`,
      confirmLabel: 'Log out',
    });
  const askOthers = () =>
    setPending({
      input: { scope: 'others' },
      title: 'Log out other devices',
      description: `${others.length === 1 ? '1 other device is' : `${others.length} other devices are`} logged out right away. You stay signed in here.`,
      confirmLabel: 'Log out others',
    });
  const askAll = () =>
    setPending({
      input: { scope: 'all' },
      title: 'Log out everywhere',
      description:
        'Every device is logged out right away, including this one. You will need to sign in again.',
      confirmLabel: 'Log out everywhere',
    });

  return (
    <section aria-labelledby="devices-heading">
      <h2
        id="devices-heading"
        className="text-sm font-semibold text-slate-900 dark:text-zinc-50"
      >
        Signed-in devices
      </h2>
      <p className="mt-1 text-[13px] text-slate-600 dark:text-zinc-400">
        Log out any device you do not recognize. Locations are estimated from
        the IP address.
      </p>

      {error ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
          <button type="button" onClick={retry} className={NEUTRAL}>
            Try again
          </button>
        </div>
      ) : devices === null ? (
        <p className="mt-4 flex items-center gap-2.5 text-sm text-slate-600 dark:text-zinc-400">
          <SpinnerIcon /> Loading devices...
        </p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-zinc-800 dark:border-zinc-800">
            {devices.map((device) => (
              <li key={device.id}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-zinc-800/50">
                  <input
                    type="checkbox"
                    checked={selected.has(device.id)}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) {
                        next.add(device.id);
                      } else {
                        next.delete(device.id);
                      }
                      setSelected(next);
                      setStatus('');
                    }}
                    className="h-4 w-4 shrink-0 accent-indigo-600 pointer-coarse:h-5 pointer-coarse:w-5 dark:accent-indigo-400"
                  />
                  <Icon
                    name={device.kind === 'mobile' ? 'phone' : 'desktop'}
                    className="h-5 w-5 text-slate-500 dark:text-zinc-400"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-zinc-50">
                        {deviceName(device)}
                      </span>
                      {device.isCurrent ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200">
                          This device
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-xs break-words text-slate-600 dark:text-zinc-400">
                      {device.location ?? 'Unknown location'}
                      {device.ipAddress ? `, IP ${device.ipAddress}` : ''}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-600 dark:text-zinc-400">
                      {device.isCurrent
                        ? 'Active now'
                        : `Last active ${formatRelativeTime(device.lastUsedAt)}`}
                      {`, signed in ${formatTimestampDate(device.createdAt)}`}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={askSelected}
              disabled={chosen.length === 0}
              className={NEUTRAL}
            >
              Log out selected
              {chosen.length > 0 ? ` (${chosen.length})` : ''}
            </button>
            <button
              type="button"
              onClick={askOthers}
              disabled={others.length === 0}
              className={NEUTRAL}
            >
              Log out other devices
            </button>
            <button
              type="button"
              onClick={askAll}
              className={DANGER}
            >
              Log out everywhere
            </button>
            <p
              role="status"
              className="text-[13px] text-emerald-700 dark:text-emerald-400"
            >
              {status}
            </p>
          </div>
        </>
      )}

      <ConfirmDialog
        open={pending !== null}
        title={pending?.title ?? ''}
        description={pending?.description ?? ''}
        confirmLabel={pending?.confirmLabel ?? ''}
        busyLabel="Logging out..."
        onClose={() => setPending(null)}
        onConfirm={confirmRevoke}
      />
    </section>
  );
}

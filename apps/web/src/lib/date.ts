import type { TaskStatus } from './types';

type TemporalNamespace = typeof import('temporal-polyfill').Temporal;

function getNativeOrLoadedTemporal(): TemporalNamespace | undefined {
  return (globalThis as { Temporal?: TemporalNamespace }).Temporal;
}

let polyfillPromise: Promise<TemporalNamespace> | null = null;

/**
 * Loads temporal-polyfill conditionally only when the runtime lacks native Temporal.
 */
export async function ensureTemporal(): Promise<TemporalNamespace> {
  const existing = getNativeOrLoadedTemporal();
  if (existing) {
    return existing;
  }

  if (!polyfillPromise) {
    polyfillPromise = import('temporal-polyfill').then((mod) => {
      (globalThis as { Temporal?: TemporalNamespace }).Temporal = mod.Temporal;
      return mod.Temporal;
    });
  }

  return polyfillPromise;
}

const UTC_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

const LOCAL_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
});

const RELATIVE_TIME_FORMATTER = new Intl.RelativeTimeFormat('en', {
  numeric: 'auto',
});

/**
 * Converts a YYYY-MM-DD calendar date (from <input type="date">) into a UTC ISO instant
 * for the backend Prisma DateTime field using Temporal.PlainDate.
 */
export async function plainDateToUtcIso(dateString: string): Promise<string> {
  const TemporalApi = await ensureTemporal();
  const plainDate = TemporalApi.PlainDate.from(dateString);
  return plainDate.toZonedDateTime('UTC').toInstant().toString();
}

/**
 * Converts a stored UTC ISO timestamp back to YYYY-MM-DD without timezone drift.
 */
export function utcIsoToPlainDateString(isoString: string): string {
  const TemporalApi = getNativeOrLoadedTemporal();
  if (TemporalApi) {
    return TemporalApi.Instant.from(isoString)
      .toZonedDateTimeISO('UTC')
      .toPlainDate()
      .toString();
  }

  // Fallback while polyfill loads in browsers without native Temporal
  return isoString.slice(0, 10);
}

/**
 * Formats a location-agnostic task due date cleanly without shifting across timezones.
 */
export function formatDueDate(isoString: string): string {
  const TemporalApi = getNativeOrLoadedTemporal();
  if (TemporalApi) {
    const plainDate = TemporalApi.Instant.from(isoString)
      .toZonedDateTimeISO('UTC')
      .toPlainDate();
    return plainDate.toLocaleString('en-US', { dateStyle: 'medium' });
  }

  return UTC_DATE_FORMATTER.format(new Date(isoString));
}

/**
 * Compact due date for cards and rows; the year is shown only when it differs from today's.
 */
export function formatShortDueDate(isoString: string): string {
  const full = formatDueDate(isoString);
  return full.replace(new RegExp(`, ${new Date().getUTCFullYear()}$`), '');
}

/**
 * Formats a physical event timestamp (e.g. updatedAt) in the viewer's locale.
 */
export function formatTimestampDate(isoString: string): string {
  return LOCAL_DATE_FORMATTER.format(new Date(isoString));
}

/**
 * Formats an ISO timestamp as a localized relative time string using Intl.RelativeTimeFormat.
 */
export function formatRelativeTime(isoString: string): string {
  const timestampMs = new Date(isoString).getTime();
  if (Number.isNaN(timestampMs)) {
    return '';
  }

  const diffSeconds = Math.round((timestampMs - Date.now()) / 1000);
  const absSeconds = Math.abs(diffSeconds);

  if (absSeconds < 15) {
    return 'just now';
  }
  if (absSeconds < 60) {
    return RELATIVE_TIME_FORMATTER.format(diffSeconds, 'second');
  }

  const diffMinutes = Math.trunc(diffSeconds / 60);
  if (Math.abs(diffMinutes) < 60) {
    return RELATIVE_TIME_FORMATTER.format(diffMinutes, 'minute');
  }

  const diffHours = Math.trunc(diffMinutes / 60);
  if (Math.abs(diffHours) < 24) {
    return RELATIVE_TIME_FORMATTER.format(diffHours, 'hour');
  }

  const diffDays = Math.trunc(diffHours / 24);
  if (Math.abs(diffDays) < 30) {
    return RELATIVE_TIME_FORMATTER.format(diffDays, 'day');
  }

  const diffMonths = Math.trunc(diffDays / 30);
  if (Math.abs(diffMonths) < 12) {
    return RELATIVE_TIME_FORMATTER.format(diffMonths, 'month');
  }

  const diffYears = Math.trunc(diffDays / 365);
  return RELATIVE_TIME_FORMATTER.format(diffYears, 'year');
}

/**
 * Returns true if the task has a due date strictly before today's UTC date and is not DONE.
 */
export function isTaskOverdue(
  dueDate: string | null,
  status: TaskStatus,
): boolean {
  if (!dueDate || status === 'DONE') {
    return false;
  }

  const duePlainDate = utcIsoToPlainDateString(dueDate);
  const TemporalApi = getNativeOrLoadedTemporal();
  const todayPlainDate = TemporalApi
    ? TemporalApi.Now.plainDateISO('UTC').toString()
    : new Date().toISOString().slice(0, 10);

  return duePlainDate < todayPlainDate;
}


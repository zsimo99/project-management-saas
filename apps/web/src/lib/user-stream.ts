import { API_BASE_URL, ApiError, authApi } from './api';
import type { UserStreamEvent } from './types';

/**
 * One shared SSE connection per tab for everything addressed to the signed-in user
 * (notifications and chat). Browsers allow only a few HTTP/1.1 connections per host,
 * so features subscribe here instead of each opening their own EventSource.
 */
interface UserStreamSubscriber {
  onEvent: (event: UserStreamEvent) => void;
  /** SSE does not replay missed events, so refetch here. */
  onReconnect?: () => void;
}

const MAX_RETRY_DELAY_MS = 30_000;
const CLOSE_DELAY_MS = 1_000;

const subscribers = new Set<UserStreamSubscriber>();
let streamUserId: string | null = null;
let source: EventSource | null = null;
let retryTimer: number | null = null;
let closeTimer: number | null = null;
let failedAttempts = 0;
let hasConnected = false;

function clearTimer(timer: number | null): null {
  if (timer !== null) {
    window.clearTimeout(timer);
  }
  return null;
}

function close(): void {
  retryTimer = clearTimer(retryTimer);
  closeTimer = clearTimer(closeTimer);
  source?.close();
  source = null;
  streamUserId = null;
  failedAttempts = 0;
  hasConnected = false;
}

/** Browsers give up on an error response (e.g. an expired token), so retry ourselves. */
function scheduleRetry(): void {
  if (retryTimer !== null) {
    return;
  }
  const delay = Math.min(1_000 * 2 ** failedAttempts, MAX_RETRY_DELAY_MS);
  failedAttempts += 1;
  const userId = streamUserId;

  retryTimer = window.setTimeout(async () => {
    retryTimer = null;
    try {
      await authApi.me(); // refreshes the session cookie if it expired
    } catch (err) {
      if (userId === streamUserId && subscribers.size > 0) {
        if (!(err instanceof ApiError && err.status === 401)) {
          scheduleRetry();
        }
      }
      return;
    }
    if (userId === streamUserId && subscribers.size > 0 && !source) {
      open();
    }
  }, delay);
}

function open(): void {
  const current = new EventSource(`${API_BASE_URL}/notifications/stream`, {
    withCredentials: true,
  });
  source = current;

  current.onopen = () => {
    failedAttempts = 0;
    if (hasConnected) {
      for (const subscriber of subscribers) {
        subscriber.onReconnect?.();
      }
    }
    hasConnected = true;
  };

  current.onmessage = (event) => {
    let parsed: UserStreamEvent;
    try {
      parsed = JSON.parse(event.data) as UserStreamEvent;
    } catch {
      return; // Ignore malformed frames
    }
    for (const subscriber of subscribers) {
      subscriber.onEvent(parsed);
    }
  };

  current.onerror = () => {
    if (current === source && current.readyState === EventSource.CLOSED) {
      source = null;
      scheduleRetry();
    }
  };
}

export function subscribeUserStream(
  userId: string,
  subscriber: UserStreamSubscriber,
): () => void {
  if (typeof EventSource === 'undefined') {
    return () => {};
  }

  closeTimer = clearTimer(closeTimer);
  if (streamUserId !== userId) {
    close(); // never reuse another account's connection
    streamUserId = userId;
    open();
  }
  subscribers.add(subscriber);

  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) {
      // Survive page navigation, where the header unmounts and mounts again.
      closeTimer = clearTimer(closeTimer);
      closeTimer = window.setTimeout(close, CLOSE_DELAY_MS);
    }
  };
}

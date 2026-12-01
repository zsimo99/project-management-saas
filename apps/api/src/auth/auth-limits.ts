import { isIPv6 } from 'node:net';
import type { RateLimitRule } from '../rate-limit/rate-limiter.service.js';

const MINUTE = 60_000;
const WINDOW_MS = 15 * MINUTE;

/** One IPv6 customer usually owns a whole /64, so those addresses count as one. */
export function networkKey(ip: string | null): string {
  if (!ip || !isIPv6(ip)) {
    return ip ?? 'unknown';
  }
  const [head, tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}

/**
 * Failed sign-ins only: successful ones are taken back.
 * - pair: guessing one person's password from one place
 * - network: trying many accounts from one place
 * - account: guessing one password from many places. Looser, because it also stops the
 *   real owner, and nobody should be able to lock someone out with a few requests
 */
export function loginLimits(email: string, ip: string | null) {
  const network = networkKey(ip);
  const pair: RateLimitRule = {
    key: `login:pair:${email}:${network}`,
    limit: 5,
    windowMs: WINDOW_MS,
  };
  return {
    pair,
    all: [
      pair,
      { key: `login:network:${network}`, limit: 50, windowMs: WINDOW_MS },
      { key: `login:account:${email}`, limit: 50, windowMs: WINDOW_MS },
    ] satisfies RateLimitRule[],
  };
}

export function registerLimits(ip: string | null): RateLimitRule[] {
  return [
    { key: `register:${networkKey(ip)}`, limit: 20, windowMs: 60 * MINUTE },
  ];
}

export function passwordChangeLimits(userId: string): RateLimitRule[] {
  return [{ key: `password:${userId}`, limit: 5, windowMs: WINDOW_MS }];
}

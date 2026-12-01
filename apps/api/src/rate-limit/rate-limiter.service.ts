import { Injectable } from '@nestjs/common';
import { TooManyAttemptsException } from './too-many-attempts.exception.js';

export interface RateLimitRule {
  key: string;
  limit: number;
  windowMs: number;
}

interface Window {
  count: number;
  resetsAt: number;
}

const SWEEP_THRESHOLD = 10_000;

/**
 * Counts attempts in fixed time windows, in this server's memory. Several API servers
 * would each count separately, so they would need a shared store such as Redis.
 */
@Injectable()
export class RateLimiterService {
  private readonly windows = new Map<string, Window>();

  /**
   * Counts one attempt, or throws if any rule is used up. Runs without awaiting, and before
   * the slow password check, so parallel requests cannot slip past the limit.
   */
  hit(rules: RateLimitRule[]): void {
    const now = Date.now();
    this.sweep(now);

    let blockedUntil = 0;
    for (const { key, limit } of rules) {
      const window = this.current(key, now);
      if (window && window.count >= limit) {
        blockedUntil = Math.max(blockedUntil, window.resetsAt);
      }
    }
    if (blockedUntil > 0) {
      throw new TooManyAttemptsException(Math.ceil((blockedUntil - now) / 1000));
    }

    for (const { key, windowMs } of rules) {
      const window = this.current(key, now);
      if (window) {
        window.count += 1;
      } else {
        this.windows.set(key, { count: 1, resetsAt: now + windowMs });
      }
    }
  }

  /** Takes back the attempt counted by `hit`, for attempts that turned out legitimate. */
  release(rules: RateLimitRule[]): void {
    const now = Date.now();
    for (const { key } of rules) {
      const window = this.current(key, now);
      if (window) {
        window.count = Math.max(0, window.count - 1);
      }
    }
  }

  reset(key: string): void {
    this.windows.delete(key);
  }

  private current(key: string, now: number): Window | undefined {
    const window = this.windows.get(key);
    return window && window.resetsAt > now ? window : undefined;
  }

  private sweep(now: number): void {
    if (this.windows.size < SWEEP_THRESHOLD) {
      return;
    }
    for (const [key, window] of this.windows) {
      if (window.resetsAt <= now) {
        this.windows.delete(key);
      }
    }
  }
}

import { RateLimiterService } from './rate-limiter.service.js';
import { TooManyAttemptsException } from './too-many-attempts.exception.js';

describe('RateLimiterService', () => {
  const rule = (key: string, limit = 2) => ({ key, limit, windowMs: 60_000 });
  let limiter: RateLimiterService;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    limiter = new RateLimiterService();
  });
  afterEach(() => vi.useRealTimers());

  it('blocks after the limit, then opens again when the window ends', () => {
    limiter.hit([rule('a')]);
    limiter.hit([rule('a')]);
    vi.advanceTimersByTime(15_000);
    try {
      limiter.hit([rule('a')]);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(TooManyAttemptsException);
      expect((err as TooManyAttemptsException).retryAfterSeconds).toBe(45);
      expect((err as Error).message).toContain('1 minute.');
    }
    limiter.hit([rule('b')]);
    vi.advanceTimersByTime(45_000);
    expect(() => limiter.hit([rule('a')])).not.toThrow();
  });

  it('does not count blocked attempts against the other rules', () => {
    limiter.hit([rule('tight', 1), rule('wide', 2)]);
    for (let i = 0; i < 5; i += 1) {
      expect(() => limiter.hit([rule('tight', 1), rule('wide', 2)])).toThrow();
    }
    expect(() => limiter.hit([rule('wide', 2)])).not.toThrow();
  });

  it('takes attempts back and resets keys', () => {
    limiter.hit([rule('a', 1)]);
    limiter.release([rule('a', 1), rule('missing')]);
    limiter.hit([rule('a', 1)]);
    limiter.reset('a');
    expect(() => limiter.hit([rule('a', 1)])).not.toThrow();
  });

  it('drops finished windows, so memory does not grow forever', () => {
    for (let i = 0; i < 10_000; i += 1) {
      limiter.hit([rule(`k${i}`)]);
    }
    vi.advanceTimersByTime(60_001);
    limiter.hit([rule('new')]);
    expect((limiter as unknown as { windows: Map<string, unknown> }).windows.size).toBe(1);
  });
});

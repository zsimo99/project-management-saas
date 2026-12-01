import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { UsersRepository } from '../users/users.repository.js';
import { AuthService, hashToken } from './auth.service.js';
import { RateLimiterService } from '../rate-limit/rate-limiter.service.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import type { GeoLocationService } from './geo-location.service.js';
import type { SessionsRepository } from './sessions.repository.js';
import { SessionsService } from './sessions.service.js';

interface StoredSession {
  id: string;
  userId: string;
  tokenHash: string;
  previousTokenHash: string | null;
  rotatedAt: Date | null;
  expiresAt: Date;
}

/** In-memory stand-in that applies the same conditions as the SQL statements. */
class FakeSessions {
  readonly rows = new Map<string, StoredSession>();

  async create(data: Omit<StoredSession, 'previousTokenHash' | 'rotatedAt'>) {
    this.rows.set(data.id, {
      ...data,
      previousTokenHash: null,
      rotatedAt: null,
    });
  }

  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }

  async rotate(p: {
    id: string;
    userId: string;
    currentHash: string;
    nextHash: string;
    expiresAt: Date;
  }) {
    const row = this.rows.get(p.id);
    if (
      !row ||
      row.userId !== p.userId ||
      row.tokenHash !== p.currentHash ||
      row.expiresAt.getTime() <= Date.now()
    ) {
      return false;
    }
    row.tokenHash = p.nextHash;
    row.previousTokenHash = p.currentHash;
    row.rotatedAt = new Date();
    row.expiresAt = p.expiresAt;
    return true;
  }

  async deleteMany(userId: string, target: { ids: string[] }) {
    return target.ids.filter(
      (id) => this.rows.get(id)?.userId === userId && this.rows.delete(id),
    );
  }

  async deleteExpired() {}
}

describe('AuthService sessions', () => {
  const user = { id: 'user-1', email: 'alex@example.com', name: 'Alex' };
  const client = { ipAddress: '203.0.113.7', userAgent: 'Test' };
  const realtime = { endSessions: vi.fn() };
  let sessions: FakeSessions;
  let service: AuthService;
  let users: { findSafeById: ReturnType<typeof vi.fn> };
  const jwt = new JwtService({});

  const signIn = async () =>
    (
      await service.register({
        name: user.name,
        email: user.email,
        password: 'Password123!',
      }, client)
    ).refreshToken;
  const refresh = async (token: string) => {
    const next = (await service.refreshTokens(token, client)).refreshToken;
    if (!next) {
      throw new Error('Expected a new refresh token');
    }
    return next;
  };
  const rejects = (token: string) =>
    expect(service.refreshTokens(token, client)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.stubEnv('JWT_ACCESS_SECRET', 'test-access');
    vi.stubEnv('JWT_REFRESH_SECRET', 'test-refresh');
    vi.stubEnv('JWT_ACCESS_EXPIRES_IN', '15m');
    vi.stubEnv('JWT_REFRESH_EXPIRES_IN', '7d');

    realtime.endSessions.mockClear();
    sessions = new FakeSessions();
    users = { findSafeById: vi.fn().mockResolvedValue(user) };
    service = new AuthService(
      {
        ...users,
        findByEmail: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(user),
      } as unknown as UsersRepository,
      sessions as unknown as SessionsRepository,
      new SessionsService(
        sessions as unknown as SessionsRepository,
        {} as GeoLocationService,
        realtime as unknown as RealtimeService,
      ),
      new RateLimiterService(),
      jwt,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('tells apart tokens that only differ after 72 bytes', () => {
    const prefix = 'a'.repeat(160);
    expect(hashToken(`${prefix}1`)).not.toBe(hashToken(`${prefix}2`));
  });

  it('never stores the token itself', async () => {
    const token = await signIn();
    expect(JSON.stringify([...sessions.rows.values()])).not.toContain(token);
  });

  it('issues different tokens within the same second', async () => {
    const [a, b] = [await signIn(), await signIn()];
    expect(a).not.toBe(b);
  });

  it('returns a working new token on refresh', async () => {
    const second = await refresh(await signIn());
    await expect(refresh(second)).resolves.toEqual(expect.any(String));
  });

  it('rejects a replaced token and revokes its session', async () => {
    const first = await signIn();
    const second = await refresh(first);
    vi.advanceTimersByTime(11_000);

    await rejects(first);
    await rejects(second);
    expect(sessions.rows.size).toBe(0);
  });

  it('rejects a token replaced twice, even within the grace period', async () => {
    const first = await signIn();
    await refresh(await refresh(first));
    await rejects(first);
    expect(sessions.rows.size).toBe(0);
  });

  it('gives a second tab only an access token during the grace period', async () => {
    const first = await signIn();
    const results = await Promise.all([
      service.refreshTokens(first, client),
      service.refreshTokens(first, client),
    ]);

    expect(results.filter((r) => r.refreshToken)).toHaveLength(1);
    expect(results.every((r) => r.accessToken)).toBe(true);
    const winner = results.find((r) => r.refreshToken)?.refreshToken ?? '';
    await expect(refresh(winner)).resolves.toEqual(expect.any(String));
  });

  it('keeps devices independent', async () => {
    const [laptop, phone] = [await signIn(), await signIn()];
    await service.logoutByRefreshToken(laptop);
    expect(realtime.endSessions).toHaveBeenCalledOnce();
    await rejects(laptop);
    await expect(refresh(phone)).resolves.toEqual(expect.any(String));
  });

  it('does not bring a signed-out token back after a new sign-in', async () => {
    const old = await signIn();
    await service.logoutByRefreshToken(old);
    await signIn();
    await rejects(old);
    expect(sessions.rows.size).toBe(1);
  });

  it('rejects forged, access, and session-less tokens without touching sessions', async () => {
    await signIn();
    const [sid] = sessions.rows.keys();
    const claims = { sub: user.id, sid, jti: 'x' };
    await rejects(await jwt.signAsync(claims, { secret: 'wrong', expiresIn: '1h' }));
    await rejects(await jwt.signAsync({ sub: user.id }, { secret: 'test-refresh', expiresIn: '1h' }));
    await rejects('not-a-token');
    expect(sessions.rows.size).toBe(1);
  });

  it('rejects expired tokens and deleted users', async () => {
    const token = await signIn();
    users.findSafeById.mockResolvedValueOnce(null);
    await rejects(token);
    vi.advanceTimersByTime(8 * 24 * 60 * 60 * 1000);
    await rejects(token);
  });

  it('ignores an invalid token on logout', async () => {
    await expect(service.logoutByRefreshToken('nope')).resolves.toBeUndefined();
  });
});

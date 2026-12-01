import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { StorageService } from '../src/storage/storage.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Auth sessions (e2e)', () => {
  const email = `auth-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const credentials = { email, password: 'Password123!' };
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let userId = '';

  const cookies = (res: request.Response) =>
    (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
  const refreshCookie = (res: request.Response) =>
    cookies(res)
      .find((c) => /^refreshToken=[^;]/.test(c))
      ?.split(';')[0] ?? '';
  const login = async () =>
    refreshCookie(
      await request(app.getHttpServer())
        .post('/auth/login')
        .send(credentials)
        .expect(200),
    );
  const refresh = (cookie: string) =>
    request(app.getHttpServer()).post('/auth/refresh').set('Cookie', cookie);
  /** Moves the last rotation into the past instead of waiting for the grace period. */
  const endGracePeriod = () =>
    prisma.session.updateMany({
      where: { userId, rotatedAt: { not: null } },
      data: { rotatedAt: new Date(Date.now() - 60_000) },
    });

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Auth Tester', ...credentials })
      .expect(201);
    userId = res.body.user.id as string;
  });

  beforeEach(() => prisma.session.deleteMany({ where: { userId } }));

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await app.close();
  });

  it('rotates the token, and reuse of the old one ends the session', async () => {
    const first = await login();
    const second = refreshCookie(await refresh(first).expect(200));
    expect(second).not.toBe(first);

    await endGracePeriod();
    await refresh(first).expect(401);
    await refresh(second).expect(401);
    expect(await prisma.session.count({ where: { userId } })).toBe(0);
  });

  it('survives simultaneous refreshes with the same token', async () => {
    const first = await login();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => refresh(first).then((res) => res)),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const issued = results.map(refreshCookie).filter(Boolean);
    expect(issued).toHaveLength(1);
    await refresh(issued[0]).expect(200);
  });

  it('logs out on the server, and only this device', async () => {
    const agent = request.agent(app.getHttpServer());
    const laptop = refreshCookie(
      await agent.post('/auth/login').send(credentials).expect(200),
    );
    const phone = await login();

    // The agent sends only the cookies whose path matches, like a browser
    await agent.post('/auth/logout').expect(200);
    await refresh(laptop).expect(401);
    await login();
    await refresh(laptop).expect(401);
    await refresh(phone).expect(200);
  });

  it('keeps the browser signed in after refreshing, and signed out after logout', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').send(credentials).expect(200);
    await agent.post('/auth/refresh').expect(200);
    await agent.post('/auth/refresh').expect(200);
    await agent.get('/auth/me').expect(200);
    await agent.post('/auth/logout').expect(200);
    await agent.get('/auth/me').expect(401);
    await agent.post('/auth/refresh').expect(401);
  });

  it('removes refresh cookies left on the old path', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send(credentials)
      .expect(200);
    const set = cookies(res).filter((c) => c.startsWith('refreshToken='));
    expect(set.some((c) => /^refreshToken=;.*Path=\/auth\/refresh;/.test(c))).toBe(true);
    expect(set.some((c) => /^refreshToken=[^;]+;.*Path=\/auth;.*HttpOnly/.test(c))).toBe(true);
  });

  it('stores only hashes and drops expired sessions on the next login', async () => {
    const token = await login();
    await prisma.session.updateMany({
      where: { userId },
      data: { expiresAt: new Date(0) },
    });
    await refresh(token).expect(401);
    await login();
    const rows = await prisma.session.findMany({ where: { userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  describe('devices', () => {
    const CHROME =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
    const IPHONE =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const device = async (userAgent = CHROME) => {
      const agent = request.agent(app.getHttpServer());
      agent.set('User-Agent', userAgent);
      await agent.post('/auth/login').send(credentials).expect(200);
      return agent;
    };
    const list = async (agent: Awaited<ReturnType<typeof device>>) =>
      (await agent.get('/auth/sessions').expect(200)).body as Array<{
        id: string;
        isCurrent: boolean;
        browser: string;
        os: string;
        kind: string;
        ipAddress: string;
        location: string | null;
      }>;

    it('lists devices with the current one first, and no token data', async () => {
      const laptop = await device();
      await device(IPHONE);
      const sessions = await list(laptop);
      expect(sessions).toMatchObject([
        { isCurrent: true, browser: 'Chrome', os: 'Windows', kind: 'desktop' },
        { isCurrent: false, browser: 'Safari', os: 'iPhone', kind: 'mobile' },
      ]);
      expect(sessions[0]).toMatchObject({ ipAddress: '127.0.0.1', location: 'Local network' });
      expect(JSON.stringify(sessions)).not.toMatch(/hash/i);
    });

    it('logs out selected devices at once, without waiting for tokens to expire', async () => {
      const [a, b, c] = [await device(), await device(IPHONE), await device()];
      const target = (await list(b)).find((s) => s.isCurrent)?.id;
      const res = await a
        .post('/auth/sessions/revoke')
        .send({ scope: 'selected', sessionIds: [target] })
        .expect(200);
      expect(res.body).toEqual({ revokedIds: [target], signedOut: false });
      await b.get('/auth/me').expect(401);
      await b.post('/auth/refresh').expect(401);
      await a.get('/auth/me').expect(200);
      await c.get('/auth/me').expect(200);
    });

    it('logs out all others, then everywhere', async () => {
      const [a, b, c] = [await device(), await device(), await device()];
      await a.post('/auth/sessions/revoke').send({ scope: 'others' }).expect(200);
      await b.get('/auth/me').expect(401);
      await c.get('/auth/me').expect(401);
      expect(await list(a)).toHaveLength(1);

      const res = await a
        .post('/auth/sessions/revoke')
        .send({ scope: 'all' })
        .expect(200);
      expect(res.body.signedOut).toBe(true);
      await a.get('/auth/me').expect(401);
    });

    it("cannot log out someone else's device", async () => {
      const mine = await device();
      const other = request.agent(app.getHttpServer());
      const otherEmail = `other-${email}`;
      await other
        .post('/auth/register')
        .send({ name: 'Other Person', email: otherEmail, password: credentials.password })
        .expect(201);
      try {
        const myId = (await list(mine))[0].id;
        const res = await other
          .post('/auth/sessions/revoke')
          .send({ scope: 'selected', sessionIds: [myId] })
          .expect(200);
        expect(res.body.revokedIds).toEqual([]);
        await mine.get('/auth/me').expect(200);
      } finally {
        await prisma.user.deleteMany({ where: { email: otherEmail } });
      }
    });

    it('validates requests', async () => {
      const agent = await device();
      for (const body of [
        {},
        { scope: 'nope' },
        { scope: 'selected' },
        { scope: 'selected', sessionIds: [] },
        { scope: 'selected', sessionIds: ['not-a-uuid'] },
      ]) {
        await agent.post('/auth/sessions/revoke').send(body).expect(400);
      }
      await request(app.getHttpServer()).get('/auth/sessions').expect(401);
    });

    it('ignores a forged X-Forwarded-For header', async () => {
      const agent = request.agent(app.getHttpServer());
      await agent
        .post('/auth/login')
        .set('X-Forwarded-For', '8.8.8.8')
        .send(credentials)
        .expect(200);
      expect((await list(agent))[0].ipAddress).toBe('127.0.0.1');
    });
  });

  it('updates only the own profile fields, and clears optional ones', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').send(credentials).expect(200);
    const res = await agent
      .patch('/auth/me')
      .send({ name: '  New Name  ', jobTitle: 'Engineer', bio: 'Hello', email: 'x@y.co' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'New Name', jobTitle: 'Engineer', bio: 'Hello', email });
    expect(res.body).not.toHaveProperty('passwordHash');

    await agent.patch('/auth/me').send({ bio: '' }).expect(200);
    expect((await agent.get('/auth/me').expect(200)).body).toMatchObject({
      name: 'New Name',
      jobTitle: 'Engineer',
      bio: null,
    });
    for (const body of [{ name: null }, { name: '      ' }, { bio: 'a'.repeat(301) }, { jobTitle: 5 }]) {
      await agent.patch('/auth/me').send(body).expect(400);
    }
  });

  describe('password', () => {
    const changed = 'Changed-456!';
    const loginWith = (password: string) =>
      request(app.getHttpServer()).post('/auth/login').send({ email, password });

    it('changes the password, keeps this device, and logs out the others', async () => {
      const [mine, other] = [
        request.agent(app.getHttpServer()),
        request.agent(app.getHttpServer()),
      ];
      await mine.post('/auth/login').send(credentials).expect(200);
      await other.post('/auth/login').send(credentials).expect(200);
      const change = (currentPassword: string, newPassword: string) =>
        mine.post('/auth/change-password').send({ currentPassword, newPassword });

      const wrong = await change('not-my-password', changed).expect(400);
      expect(wrong.body.message).toBe('Current password is incorrect');
      await change(credentials.password, credentials.password).expect(400);
      await change(credentials.password, 'short').expect(400);
      await change(credentials.password, 'é'.repeat(37)).expect(400); // 74 bytes
      await other.get('/auth/me').expect(200);

      const res = await change(credentials.password, changed).expect(200);
      expect(res.body.revokedIds).toHaveLength(1);
      await mine.get('/auth/me').expect(200);
      await mine.post('/auth/refresh').expect(200);
      await other.get('/auth/me').expect(401);
      await loginWith(credentials.password).expect(401);
      await loginWith(changed).expect(200);

      await mine
        .post('/auth/change-password')
        .send({ currentPassword: changed, newPassword: credentials.password })
        .expect(200);
    });

    it('requires a signed-in user and limits guesses', async () => {
      const body = { currentPassword: 'wrong-guess', newPassword: changed };
      await request(app.getHttpServer())
        .post('/auth/change-password')
        .send(body)
        .expect(401);
      const agent = request.agent(app.getHttpServer());
      await agent.post('/auth/login').send(credentials).expect(200);
      const statuses: number[] = [];
      for (let i = 0; i < 6; i += 1) {
        statuses.push((await agent.post('/auth/change-password').send(body)).status);
      }
      expect(statuses.at(-1)).toBe(429);
      expect(statuses.filter((s) => s === 400).length).toBeLessThanOrEqual(5);
    });
  });

  describe('sign-in limits', () => {
    const attempt = (address: string, password: string) =>
      request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: address, password });

    it('stops guessing after 5 failures, even in parallel, without affecting others', async () => {
      const target = `limit-${email}`;
      const results = await Promise.all(
        Array.from({ length: 12 }, () => attempt(target, 'wrong')),
      );
      const statuses = results.map((r) => r.status);
      expect(statuses.filter((s) => s === 401)).toHaveLength(5);
      expect(statuses.filter((s) => s === 429)).toHaveLength(7);

      const blocked = results.find((r) => r.status === 429)!;
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      expect(blocked.body.message).toMatch(/Try again in \d+ minutes?\./);
      await attempt(target.toUpperCase(), 'wrong').expect(429);
      await attempt(email, credentials.password).expect(200);
    });

    it('forgets earlier failures after a successful sign-in', async () => {
      for (let round = 0; round < 3; round += 1) {
        for (let i = 0; i < 4; i += 1) {
          await attempt(email, 'wrong').expect(401);
        }
        await attempt(email, credentials.password).expect(200);
      }
    });
  });

  describe('photo', () => {
    /** Smallest structure the API accepts: frame header, scan, end. */
    const jpeg = (width: number, height: number, extra = Buffer.alloc(0)) =>
      Buffer.concat([
        Buffer.from([0xff, 0xd8]),
        extra,
        Buffer.from([0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0]),
        Buffer.from([0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0x12, 0x34, 0xff, 0xd9]),
      ]);

    it('uploads, replaces, serves and removes the photo', async (ctx) => {
      if (!app.get(StorageService).isConfigured()) {
        ctx.skip();
      }
      const agent = request.agent(app.getHttpServer());
      await agent.post('/auth/login').send(credentials).expect(200);
      const upload = (file: Buffer) =>
        agent.put('/auth/me/avatar').attach('file', file, 'me.jpg');
      const photo = (version: string) =>
        request(app.getHttpServer()).get(`/users/${userId}/avatar/${version}`);

      const exif = Buffer.concat([
        Buffer.from([0xff, 0xe1, 0, 16]),
        Buffer.from('GPS-SECRET-LOC'),
      ]);
      const first = (await upload(jpeg(256, 256, exif)).expect(200)).body
        .avatarVersion as string;
      const res = await photo(first).expect(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toContain('immutable');
      expect((res.body as Buffer).equals(jpeg(256, 256))).toBe(true);

      const second = (await upload(jpeg(64, 64)).expect(200)).body
        .avatarVersion as string;
      expect(second).not.toBe(first);
      await photo(first).expect(404);
      await photo(second).expect(200);
      expect((await agent.get('/auth/me')).body.avatarVersion).toBe(second);

      const removed = await agent.delete('/auth/me/avatar').expect(200);
      expect(removed.body.avatarVersion).toBeNull();
      await photo(second).expect(404);
    });

    it('rejects other files, oversized images, and visitors', async () => {
      const agent = request.agent(app.getHttpServer());
      await agent.post('/auth/login').send(credentials).expect(200);
      const upload = (file: Buffer, name = 'me.jpg') =>
        agent.put('/auth/me/avatar').attach('file', file, { filename: name, contentType: 'image/jpeg' });
      await upload(Buffer.from('<svg onload=alert(1)>')).expect(400);
      await upload(Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from('<script>'), Buffer.from([0xff, 0xd9])])).expect(400);
      await upload(jpeg(5000, 10)).expect(400);
      await upload(Buffer.alloc(600 * 1024)).expect(413);
      await agent.put('/auth/me/avatar').expect(400);
      await request(app.getHttpServer())
        .put('/auth/me/avatar')
        .attach('file', jpeg(10, 10), 'me.jpg')
        .expect(401);
      await request(app.getHttpServer())
        .get(`/users/${userId}/avatar/..%2f..%2fsecret`)
        .expect(400);
    });
  });
});

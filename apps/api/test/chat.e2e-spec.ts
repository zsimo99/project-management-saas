import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { StorageService } from '../src/storage/storage.service.js';
import { RealtimeService } from '../src/realtime/realtime.service.js';

interface ConversationPayload {
  id: string;
  type: string;
  title: string;
  canSend: boolean;
  unreadCount: number;
  lastMessage: { content: string } | null;
}

type Agent = ReturnType<typeof request.agent>;

describe('Chat (e2e)', () => {
  const runTag = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'Password123!';
  const users = {} as Record<
    'owner' | 'member' | 'viewer' | 'outsider',
    { id: string; agent: Agent; email: string }
  >;

  let app: INestApplication<App>;
  let prisma: PrismaService;
  let realtime: RealtimeService;
  let projectA = '';
  let projectB = '';
  let groupId = '';
  let projectChat = '';
  let groupChat = '';
  let directChat = '';

  const inbox = async (agent: Agent) =>
    (await agent.get('/chat/conversations').expect(200))
      .body as ConversationPayload[];
  const send = (agent: Agent, id: string, content: string, extra = {}) =>
    agent
      .post(`/chat/conversations/${id}/messages`)
      .send({ content, clientId: randomUUID(), ...extra });
  const find = (list: ConversationPayload[], id: string) =>
    list.find((c) => c.id === id);

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    realtime = app.get(RealtimeService);

    for (const key of ['owner', 'member', 'viewer', 'outsider'] as const) {
      const agent = request.agent(app.getHttpServer());
      const email = `chat-${key}-${runTag}@example.com`;
      const res = await agent
        .post('/auth/register')
        .send({ name: `Chat ${key}`, email, password })
        .expect(201);
      users[key] = { id: res.body.user.id as string, agent, email };
    }

    const { owner, member, viewer } = users;
    const createProject = async (name: string) =>
      (
        await owner.agent
          .post('/projects')
          .send({ name: `${name} ${runTag}` })
          .expect(201)
      ).body.id as string;
    projectA = await createProject('Chat A');
    projectB = await createProject('Chat B');
    for (const [project, email, role] of [
      [projectA, member.email, 'MEMBER'],
      [projectA, viewer.email, 'VIEWER'],
      [projectB, member.email, 'MEMBER'],
    ]) {
      await owner.agent
        .post(`/projects/${project}/members`)
        .send({ email, role })
        .expect(201);
    }
    groupId = (
      await owner.agent
        .post(`/projects/${projectA}/groups`)
        .send({ name: 'Backend', memberIds: [owner.id, member.id] })
        .expect(201)
    ).body.id as string;
  });

  afterAll(async () => {
    try {
      const ids = Object.values(users).map((u) => u.id);
      await prisma.project.deleteMany({
        where: { id: { in: [projectA, projectB].filter(Boolean) } },
      });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    } finally {
      await app?.close();
    }
  });

  it('shows one inbox covering every team, without duplicates on concurrent first use', async () => {
    const [first, second] = await Promise.all([
      inbox(users.member.agent),
      inbox(users.member.agent),
    ]);
    expect(first.map((c) => c.type).sort()).toEqual([
      'GROUP',
      'PROJECT',
      'PROJECT',
    ]);
    expect(second.map((c) => c.id).sort()).toEqual(first.map((c) => c.id).sort());

    projectChat = first.find((c) => c.title.startsWith('Chat A'))!.id;
    groupChat = first.find((c) => c.type === 'GROUP')!.id;

    const viewer = await inbox(users.viewer.agent);
    expect(viewer.map((c) => c.id)).toEqual([projectChat]);
    expect(viewer[0].canSend).toBe(false);
    expect(await inbox(users.outsider.agent)).toEqual([]);
  });

  it('requires authentication and hides channels from people without access', async () => {
    await request(app.getHttpServer()).get('/chat/conversations').expect(401);
    const path = (id: string) => `/chat/conversations/${id}/messages`;
    await users.outsider.agent.get(path(projectChat)).expect(404);
    await users.viewer.agent.get(path(groupChat)).expect(404);
    await send(users.outsider.agent, projectChat, 'hi').expect(404);
    await send(users.viewer.agent, projectChat, 'hi').expect(403);
    await users.viewer.agent.get(path(projectChat)).expect(200);
  });

  it('counts unread messages, marks them read, and never moves backwards', async () => {
    const { owner, member } = users;
    const ids: string[] = [];
    for (const text of ['one', 'two', 'three']) {
      const res = await send(owner.agent, projectChat, text).expect(201);
      ids.push(res.body.id as string);
    }
    const before = find(await inbox(member.agent), projectChat)!;
    expect(before.unreadCount).toBe(3);
    expect(before.lastMessage?.content).toBe('three');
    expect(find(await inbox(owner.agent), projectChat)!.unreadCount).toBe(0);

    const read = (messageId: string) =>
      member.agent
        .post(`/chat/conversations/${projectChat}/read`)
        .send({ messageId })
        .expect(200);
    expect((await read(ids[2])).body.unreadCount).toBe(0);
    expect((await read(ids[0])).body.unreadCount).toBe(0);
  });

  it('pages backwards without gaps or repeats', async () => {
    const path = `/chat/conversations/${projectChat}/messages`;
    const last = await users.member.agent.get(path).query({ take: 2 }).expect(200);
    expect(last.body.hasMore).toBe(true);
    const items = last.body.items as Array<{ id: string; content: string }>;
    expect(items.map((m) => m.content)).toEqual(['two', 'three']);

    const older = await users.member.agent
      .get(path)
      .query({ take: 2, before: items[0].id })
      .expect(200);
    expect(
      (older.body.items as Array<{ content: string }>).map((m) => m.content),
    ).toEqual(['one']);
    expect(older.body.hasMore).toBe(false);
  });

  it('does not create a duplicate when a send is retried', async () => {
    const clientId = randomUUID();
    const post = () =>
      users.owner.agent
        .post(`/chat/conversations/${projectChat}/messages`)
        .send({ content: 'retry me', clientId })
        .expect(201);
    const [a, b] = [await post(), await post()];
    expect(b.body.id).toBe(a.body.id);
    expect(await prisma.message.count({ where: { clientId } })).toBe(1);
  });

  it('notifies a mentioned participant, and ignores people outside the channel', async () => {
    const { owner, member, outsider } = users;
    await send(owner.agent, groupChat, '@Chat member please check', {
      mentionedUserIds: [member.id, outsider.id],
    }).expect(201);

    const mention = (agent: Agent) =>
      agent
        .get('/notifications')
        .expect(200)
        .then((res) =>
          (
            res.body.items as Array<{ type: string; conversationId: string }>
          ).filter((n) => n.type === 'CHAT_MENTION'),
        );
    expect(await mention(member.agent)).toEqual([
      expect.objectContaining({ conversationId: groupChat }),
    ]);
    expect(await mention(outsider.agent)).toEqual([]);
  });

  it('lets teammates message each other privately, and nobody else', async () => {
    const { owner, member, viewer, outsider } = users;
    const open = (agent: Agent, userId: string) =>
      agent.post('/chat/direct').send({ userId });

    await open(owner.agent, outsider.id).expect(403);
    await open(owner.agent, owner.id).expect(400);

    directChat = (await open(owner.agent, member.id).expect(201)).body.id as string;
    expect((await open(member.agent, owner.id).expect(201)).body.id).toBe(directChat);

    // An empty conversation stays out of the other person's inbox.
    expect(find(await inbox(member.agent), directChat)).toBeUndefined();
    await send(owner.agent, directChat, 'private').expect(201);
    expect(find(await inbox(member.agent), directChat)).toMatchObject({
      type: 'DIRECT',
      title: 'Chat owner',
      unreadCount: 1,
    });

    await viewer.agent.get(`/chat/conversations/${directChat}/messages`).expect(404);
    const contacts = (await owner.agent.get('/chat/contacts').expect(200))
      .body as Array<{ id: string }>;
    expect(contacts.map((c) => c.id).sort()).toEqual([member.id, viewer.id].sort());
  });

  it('shares files privately and removes them with the message', async (ctx) => {
    const storage = app.get(StorageService);
    const { owner, member, viewer, outsider } = users;
    const body = Buffer.from('hello from chat');
    const meta = { fileName: 'notes.txt', mimeType: 'text/plain', size: body.length };
    const presign = (agent: Agent, data: object = meta) =>
      agent.post(`/chat/conversations/${groupChat}/attachments/presign`).send(data);

    await presign(outsider.agent).expect(404);
    await viewer.agent
      .post(`/chat/conversations/${projectChat}/attachments/presign`)
      .send(meta)
      .expect(403);
    await presign(owner.agent, { ...meta, mimeType: 'text/html' }).expect(400);

    // The rest needs real storage, which CI or a fresh checkout may not have
    const reachable =
      storage.isConfigured() &&
      (await fetch(process.env.S3_ENDPOINT ?? '').then(() => true, () => false));
    if (!reachable) {
      ctx.skip();
    }

    const { uploadUrl, storageKey } = (await presign(owner.agent).expect(201)).body as {
      uploadUrl: string;
      storageKey: string;
    };
    const upload = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': meta.mimeType },
      body,
    });
    expect(upload.status).toBe(200);

    const attachments = [{ ...meta, storageKey }];
    await send(member.agent, groupChat, 'stolen', { attachments }).expect(400);
    const sent = await send(owner.agent, groupChat, '', { attachments }).expect(201);
    await send(owner.agent, groupChat, 'reused', { attachments }).expect(409);
    const file = sent.body.attachments[0] as { id: string; url: string };

    // Files keep the order they were attached in
    const ordered = await Promise.all(
      ['c.txt', 'a.txt', 'b.txt'].map(async (fileName) => {
        const target = (await presign(owner.agent, { ...meta, fileName }).expect(201))
          .body as { uploadUrl: string; storageKey: string };
        await fetch(target.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': meta.mimeType },
          body,
        });
        return { ...meta, fileName, storageKey: target.storageKey };
      }),
    );
    const several = await send(owner.agent, groupChat, '', {
      attachments: ordered,
    }).expect(201);
    expect(
      (several.body.attachments as Array<{ fileName: string }>).map((a) => a.fileName),
    ).toEqual(['c.txt', 'a.txt', 'b.txt']);
    await owner.agent.delete(`/chat/messages/${several.body.id as string}`).expect(200);
    expect(await (await fetch(file.url)).text()).toBe('hello from chat');

    const fresh = `/chat/attachments/${file.id}/url`;
    await viewer.agent.get(fresh).expect(404);
    await member.agent.get(fresh).expect(200);

    await owner.agent.delete(`/chat/messages/${sent.body.id as string}`).expect(200);
    await member.agent.get(fresh).expect(404);
    expect(await storage.getObjectMetadata(storageKey)).toBeNull();
  });

  it('only lets authors edit, removes deleted text, and lets owners moderate', async () => {
    const { owner, member } = users;
    const sent = await send(member.agent, projectChat, 'oops secret').expect(201);
    const path = `/chat/messages/${sent.body.id as string}`;

    await owner.agent.patch(path).send({ content: 'hacked' }).expect(403);
    const edited = await member.agent.patch(path).send({ content: 'fixed' }).expect(200);
    expect(edited.body.editedAt).not.toBeNull();

    const deleted = await owner.agent.delete(path).expect(200);
    expect(deleted.body).toMatchObject({ content: '' });
    const row = await prisma.message.findUnique({
      where: { id: sent.body.id as string },
    });
    expect(row?.content).toBe('');
    await member.agent.patch(path).send({ content: 'back' }).expect(404);
  });

  it('cuts off access and live delivery as soon as someone leaves', async () => {
    const { owner, member } = users;
    const received: string[] = [];
    const sub = realtime.streamUserNotifications(member.id, 'test-session').subscribe((event) => {
      const data = event.data as { type: string; message?: { content: string } };
      if (data.type === 'chat.message.created') {
        received.push(data.message!.content);
      }
    });

    await send(owner.agent, groupChat, 'before').expect(201);
    expect(received).toEqual(['before']);

    const members = (
      await owner.agent.get(`/projects/${projectA}/members`).expect(200)
    ).body as Array<{ id: string; userId: string }>;
    const membership = members.find((m) => m.userId === member.id)!;
    await owner.agent
      .delete(`/projects/${projectA}/members/${membership.id}`)
      .expect(200);

    // The group row survives removal, so this proves the project check matters.
    expect(
      await prisma.memberGroupMember.count({
        where: { groupId, userId: member.id },
      }),
    ).toBe(1);

    await send(owner.agent, groupChat, 'after').expect(201);
    await send(owner.agent, projectChat, 'after').expect(201);
    expect(received).toEqual(['before']);
    sub.unsubscribe();

    for (const id of [groupChat, projectChat]) {
      await member.agent.get(`/chat/conversations/${id}/messages`).expect(404);
    }
    // Project B is still shared, so the direct conversation keeps working.
    await send(member.agent, directChat, 'still here').expect(201);
    expect((await inbox(member.agent)).map((c) => c.type).sort()).toEqual([
      'DIRECT',
      'PROJECT',
    ]);
  });
});

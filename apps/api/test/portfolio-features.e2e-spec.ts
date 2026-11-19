import http from 'node:http';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

interface TaskPayload {
  id: string;
  title: string;
  position: number;
  status: string;
  labels: Array<{ id: string; name: string }>;
  subtasks: Array<{ id: string; title: string; completed: boolean }>;
}

interface NotificationPayload {
  id: string;
  type: string;
  readAt: string | null;
  projectId: string | null;
  taskId: string | null;
}

interface ActivityPayload {
  id: string;
  action: string;
  details: string;
  actor: { id: string; name: string; email: string };
}

function extractAccessTokenCookie(setCookieHeader: unknown): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : typeof setCookieHeader === 'string'
      ? [setCookieHeader]
      : [];

  for (const raw of cookies) {
    if (typeof raw === 'string' && raw.startsWith('accessToken=')) {
      return raw.split(';')[0];
    }
  }
  throw new Error('accessToken cookie not found in Set-Cookie header');
}

function readFirstSseEvent(
  baseUrl: string,
  path: string,
  cookieHeader: string,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const req = http.get(
      url,
      {
        headers: {
          Cookie: cookieHeader,
          Accept: 'text/event-stream',
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Expected 200 SSE response, got ${res.statusCode}`));
          return;
        }

        let buffer = '';
        const finish = (fn: () => void) => {
          res.removeAllListeners();
          res.destroy();
          req.destroy();
          fn();
        };

        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          buffer += chunk;
          const lines = buffer.split(/\r?\n/);
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const jsonPart = line.slice('data: '.length).trim();
              if (!jsonPart) continue;
              try {
                const parsed = JSON.parse(jsonPart) as Record<string, unknown>;
                finish(() => resolve(parsed));
                return;
              } catch {
                // Wait for complete chunk if split across packets
              }
            }
          }
        });
        res.on('error', (err) => finish(() => reject(err)));
      },
    );

    req.on('error', reject);
  });
}

describe('Portfolio Features (e2e)', () => {
  const runTag = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'Password123!';

  const ownerEmail = `owner-${runTag}@example.com`;
  const memberEmail = `member-${runTag}@example.com`;
  const viewerEmail = `viewer-${runTag}@example.com`;
  const outsiderEmail = `outsider-${runTag}@example.com`;

  const createdUserIds: string[] = [];
  const createdProjectIds: string[] = [];

  let app: INestApplication<App>;
  let prisma: PrismaService;
  let baseUrl: string;

  let ownerAgent: ReturnType<typeof request.agent>;
  let memberAgent: ReturnType<typeof request.agent>;
  let viewerAgent: ReturnType<typeof request.agent>;
  let outsiderAgent: ReturnType<typeof request.agent>;

  let ownerId = '';
  let memberId = '';
  let outsiderId = '';
  let ownerCookie = '';

  let projectId = '';
  let bugLabelId = '';
  let apiLabelId = '';
  let groupId = '';
  let t1Id = '';
  let t1Position = 0;
  let t2Id = '';
  let subtaskId = '';
  let commentId = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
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
    baseUrl = (await app.getUrl()).replace('[::1]', '127.0.0.1');

    prisma = app.get(PrismaService);
    ownerAgent = request.agent(app.getHttpServer());
    memberAgent = request.agent(app.getHttpServer());
    viewerAgent = request.agent(app.getHttpServer());
    outsiderAgent = request.agent(app.getHttpServer());
  });

  afterAll(async () => {
    try {
      const testEmails = [ownerEmail, memberEmail, viewerEmail, outsiderEmail];
      if (createdProjectIds.length > 0) {
        await prisma.project.deleteMany({
          where: { id: { in: createdProjectIds } },
        });
      }
      await prisma.user.deleteMany({
        where: {
          OR: [{ id: { in: createdUserIds } }, { email: { in: testEmails } }],
        },
      });
    } finally {
      await app?.close();
    }
  });

  it('1. registers and logs in owner, member, viewer, and outsider with HttpOnly cookie sessions', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);

    const ownerReg = await ownerAgent
      .post('/auth/register')
      .send({
        name: `Owner User ${runTag}`,
        email: ownerEmail,
        password,
      })
      .expect(201);

    ownerId = ownerReg.body.user.id as string;
    createdUserIds.push(ownerId);
    expect(ownerReg.headers['set-cookie']).toBeDefined();
    expect(
      (ownerReg.headers['set-cookie'] as unknown as string[]).some(
        (c) => c.includes('accessToken=') && c.includes('HttpOnly'),
      ),
    ).toBe(true);

    const memberReg = await memberAgent
      .post('/auth/register')
      .send({
        name: `Member User ${runTag}`,
        email: memberEmail,
        password,
      })
      .expect(201);

    memberId = memberReg.body.user.id as string;
    createdUserIds.push(memberId);

    const viewerReg = await viewerAgent
      .post('/auth/register')
      .send({
        name: `Viewer User ${runTag}`,
        email: viewerEmail,
        password,
      })
      .expect(201);

    createdUserIds.push(viewerReg.body.user.id as string);

    const outsiderReg = await outsiderAgent
      .post('/auth/register')
      .send({
        name: `Outsider User ${runTag}`,
        email: outsiderEmail,
        password,
      })
      .expect(201);

    outsiderId = outsiderReg.body.user.id as string;
    createdUserIds.push(outsiderId);

    // Verify logout clears session and login restores HttpOnly cookie session
    await ownerAgent.post('/auth/logout').expect(200);
    await ownerAgent.get('/auth/me').expect(401);

    const loginRes = await ownerAgent
      .post('/auth/login')
      .send({ email: ownerEmail, password })
      .expect(200);

    ownerCookie = extractAccessTokenCookie(loginRes.headers['set-cookie']);

    const meOwner = await ownerAgent.get('/auth/me').expect(200);
    expect(meOwner.body.email).toBe(ownerEmail);

    const meMember = await memberAgent.get('/auth/me').expect(200);
    expect(meMember.body.email).toBe(memberEmail);

    const meViewer = await viewerAgent.get('/auth/me').expect(200);
    expect(meViewer.body.email).toBe(viewerEmail);
  });

  it('2. owner creates project, adds member and viewer, and member receives PROJECT_MEMBER_ADDED notification', async () => {
    const projectRes = await ownerAgent
      .post('/projects')
      .send({
        name: `Portfolio E2E ${runTag}`,
        description: `Cross-stack E2E project ${runTag}`,
      })
      .expect(201);

    projectId = projectRes.body.id as string;
    createdProjectIds.push(projectId);
    expect(projectRes.body.ownerId).toBe(ownerId);

    await ownerAgent
      .post(`/projects/${projectId}/members`)
      .send({ email: memberEmail, role: 'MEMBER' })
      .expect(201);

    await ownerAgent
      .post(`/projects/${projectId}/members`)
      .send({ email: viewerEmail, role: 'VIEWER' })
      .expect(201);

    const notificationsRes = await memberAgent
      .get('/notifications')
      .expect(200);

    const items = notificationsRes.body.items as NotificationPayload[];
    expect(notificationsRes.body.unreadCount).toBe(1);
    expect(
      items.some(
        (n) =>
          n.type === 'PROJECT_MEMBER_ADDED' &&
          n.projectId === projectId &&
          n.readAt === null,
      ),
    ).toBe(true);
  });

  it('3. creates labels, rejects duplicate names with 409, lists sorted labels, and blocks viewer with 403', async () => {
    const bugRes = await ownerAgent
      .post(`/projects/${projectId}/labels`)
      .send({ name: 'Bug', color: '#ef4444' })
      .expect(201);

    bugLabelId = bugRes.body.id as string;

    const apiRes = await ownerAgent
      .post(`/projects/${projectId}/labels`)
      .send({ name: 'API', color: '#6366f1' })
      .expect(201);

    apiLabelId = apiRes.body.id as string;

    await ownerAgent
      .post(`/projects/${projectId}/labels`)
      .send({ name: 'bug', color: '#10b981' })
      .expect(409);

    const listRes = await ownerAgent
      .get(`/projects/${projectId}/labels`)
      .expect(200);

    expect(
      (listRes.body as Array<{ name: string }>).map((l) => l.name),
    ).toEqual(['API', 'Bug']);

    await viewerAgent
      .post(`/projects/${projectId}/labels`)
      .send({ name: 'Blocked', color: '#64748b' })
      .expect(403);
  });

  it('4. creates tasks with assignee & labels, notifies assignee, reorders by position, and filters by labelId and search', async () => {
    // Verify global ValidationPipe forbidNonWhitelisted rejects unexpected fields & empty UUID strings
    await ownerAgent
      .post(`/projects/${projectId}/tasks`)
      .send({ title: 'Invalid extra prop', extraField: 'nope' })
      .expect(400);

    await ownerAgent
      .post(`/projects/${projectId}/tasks`)
      .send({ title: 'Invalid empty assignee', assigneeId: '' })
      .expect(400);

    const t1Res = await ownerAgent
      .post(`/projects/${projectId}/tasks`)
      .send({
        title: `Task One ${runTag}`,
        description: `Alpha backlog item ${runTag}`,
        status: 'TODO',
        priority: 'MEDIUM',
        dueDate: '2026-12-31T00:00:00.000Z',
        assigneeId: memberId,
        labelIds: [bugLabelId],
      })
      .expect(201);

    t1Id = (t1Res.body as TaskPayload).id;
    t1Position = (t1Res.body as TaskPayload).position;

    // Verify UpdateTaskDto accepts explicit null to clear description and dueDate (matching TaskDialog edit payload)
    const clearedT1Res = await ownerAgent
      .patch(`/projects/${projectId}/tasks/${t1Id}`)
      .send({ description: null, dueDate: null })
      .expect(200);

    expect(clearedT1Res.body.description).toBeNull();
    expect(clearedT1Res.body.dueDate).toBeNull();

    const t2Res = await ownerAgent
      .post(`/projects/${projectId}/tasks`)
      .send({
        title: `Task Two ${runTag}`,
        description: `Beta priority endpoint ${runTag}`,
        status: 'TODO',
        priority: 'HIGH',
        assigneeId: memberId,
        labelIds: [bugLabelId],
      })
      .expect(201);

    t2Id = (t2Res.body as TaskPayload).id;

    // Verify t2 triggered TASK_ASSIGNED notification for member
    const notifRes = await memberAgent.get('/notifications').expect(200);
    const notifications = notifRes.body.items as NotificationPayload[];
    expect(
      notifications.some(
        (n) =>
          n.type === 'TASK_ASSIGNED' &&
          n.taskId === t2Id &&
          n.projectId === projectId,
      ),
    ).toBe(true);

    // Update t2 labels (records LABELS_CHANGED activity)
    const labelUpdateRes = await ownerAgent
      .patch(`/projects/${projectId}/tasks/${t2Id}`)
      .send({ labelIds: [bugLabelId, apiLabelId] })
      .expect(200);

    expect(
      (labelUpdateRes.body as TaskPayload).labels.map((l) => l.name),
    ).toEqual(['API', 'Bug']);

    // Reorder t2 before t1
    await ownerAgent
      .patch(`/projects/${projectId}/tasks/${t2Id}`)
      .send({ position: t1Position - 500 })
      .expect(200);

    const orderedRes = await ownerAgent
      .get(`/projects/${projectId}/tasks`)
      .expect(200);

    expect((orderedRes.body as TaskPayload[]).map((t) => t.id)).toEqual([
      t2Id,
      t1Id,
    ]);

    // Filter by labelId
    const byLabelRes = await ownerAgent
      .get(`/projects/${projectId}/tasks`)
      .query({ labelId: apiLabelId })
      .expect(200);

    expect((byLabelRes.body as TaskPayload[]).map((t) => t.id)).toEqual([t2Id]);

    // Filter by search
    const bySearchRes = await ownerAgent
      .get(`/projects/${projectId}/tasks`)
      .query({ search: 'Beta priority' })
      .expect(200);

    expect((bySearchRes.body as TaskPayload[]).map((t) => t.id)).toEqual([
      t2Id,
    ]);
  });

  it('5. performs subtasks CRUD as member and enforces 403 for viewer', async () => {
    const createSubtaskRes = await memberAgent
      .post(`/projects/${projectId}/tasks/${t2Id}/subtasks`)
      .send({ title: 'Verify database query plan' })
      .expect(201);

    subtaskId = createSubtaskRes.body.id as string;
    expect(createSubtaskRes.body.completed).toBe(false);

    // Viewer blocked from creating or toggling subtasks
    await viewerAgent
      .post(`/projects/${projectId}/tasks/${t2Id}/subtasks`)
      .send({ title: 'Viewer subtask' })
      .expect(403);

    await viewerAgent
      .patch(`/projects/${projectId}/tasks/${t2Id}/subtasks/${subtaskId}`)
      .send({ completed: true })
      .expect(403);

    const toggleRes = await memberAgent
      .patch(`/projects/${projectId}/tasks/${t2Id}/subtasks/${subtaskId}`)
      .send({ completed: true })
      .expect(200);

    expect(toggleRes.body.completed).toBe(true);

    const detailRes = await memberAgent
      .get(`/projects/${projectId}/tasks/${t2Id}`)
      .expect(200);

    expect((detailRes.body as TaskPayload).subtasks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: subtaskId,
          title: 'Verify database query plan',
          completed: true,
        }),
      ]),
    );

    await memberAgent
      .delete(`/projects/${projectId}/tasks/${t2Id}/subtasks/${subtaskId}`)
      .expect(200);

    const afterDeleteDetail = await memberAgent
      .get(`/projects/${projectId}/tasks/${t2Id}`)
      .expect(200);

    expect((afterDeleteDetail.body as TaskPayload).subtasks).toEqual([]);
  });

  it('6. handles comments, TASK_COMMENTED notification, and author/moderator/viewer boundaries', async () => {
    const commentRes = await memberAgent
      .post(`/projects/${projectId}/tasks/${t2Id}/comments`)
      .send({ content: 'Ready for API review' })
      .expect(201);

    commentId = commentRes.body.id as string;

    // Owner receives TASK_COMMENTED notification
    const ownerNotifsRes = await ownerAgent.get('/notifications').expect(200);
    const ownerItems = ownerNotifsRes.body.items as NotificationPayload[];
    expect(
      ownerItems.some(
        (n) =>
          n.type === 'TASK_COMMENTED' &&
          n.taskId === t2Id &&
          n.projectId === projectId,
      ),
    ).toBe(true);

    // Author-only edit: owner gets 403 trying to edit member's comment
    await ownerAgent
      .patch(`/projects/${projectId}/tasks/${t2Id}/comments/${commentId}`)
      .send({ content: 'Edited by owner' })
      .expect(403);

    // Member edits own comment -> succeeds
    const editRes = await memberAgent
      .patch(`/projects/${projectId}/tasks/${t2Id}/comments/${commentId}`)
      .send({ content: 'Updated comment from member' })
      .expect(200);

    expect(editRes.body.content).toBe('Updated comment from member');

    // Viewer cannot post comments
    await viewerAgent
      .post(`/projects/${projectId}/tasks/${t2Id}/comments`)
      .send({ content: 'Viewer attempt' })
      .expect(403);

    // Owner (OWNER role) can delete member's comment
    await ownerAgent
      .delete(`/projects/${projectId}/tasks/${t2Id}/comments/${commentId}`)
      .expect(200);

    const commentsList = await ownerAgent
      .get(`/projects/${projectId}/tasks/${t2Id}/comments`)
      .expect(200);

    expect(commentsList.body).toEqual([]);

    // Comment attachment presign validation & empty comment rejection
    await memberAgent
      .post(`/projects/${projectId}/tasks/${t2Id}/comments/attachments/presign`)
      .send({
        fileName: 'xss.svg',
        mimeType: 'image/svg+xml',
        size: 1024,
      })
      .expect(400);

    await memberAgent
      .post(`/projects/${projectId}/tasks/${t2Id}/comments/attachments/presign`)
      .send({
        fileName: 'huge.png',
        mimeType: 'image/png',
        size: 11 * 1024 * 1024,
      })
      .expect(400);

    await viewerAgent
      .post(`/projects/${projectId}/tasks/${t2Id}/comments/attachments/presign`)
      .send({
        fileName: 'note.png',
        mimeType: 'image/png',
        size: 1024,
      })
      .expect(403);

    await memberAgent
      .post(`/projects/${projectId}/tasks/${t2Id}/comments`)
      .send({})
      .expect(400);

    await memberAgent
      .post(`/projects/${projectId}/tasks/${t2Id}/comments`)
      .send({ content: '   ' })
      .expect(400);
  });

  it('7. logs full task activity timeline for t2', async () => {
    const activitiesRes = await memberAgent
      .get(`/projects/${projectId}/tasks/${t2Id}/activities`)
      .expect(200);

    const activities = activitiesRes.body as ActivityPayload[];
    const actions = activities.map((a) => a.action);

    expect(actions).toEqual(
      expect.arrayContaining([
        'CREATED',
        'LABELS_CHANGED',
        'SUBTASK_ADDED',
        'SUBTASK_TOGGLED',
        'COMMENT_ADDED',
      ]),
    );
  });

  it('8. marks single notification read and marks all remaining notifications read', async () => {
    const initialRes = await memberAgent.get('/notifications').expect(200);
    const initialItems = initialRes.body.items as NotificationPayload[];
    const initialUnread = initialRes.body.unreadCount as number;

    expect(initialUnread).toBe(3);
    expect(initialItems.length).toBe(3);

    const targetId = initialItems[0].id;
    const singleReadRes = await memberAgent
      .patch(`/notifications/${targetId}/read`)
      .expect(200);

    expect(singleReadRes.body.readAt).toBeTruthy();

    const afterSingleRes = await memberAgent.get('/notifications').expect(200);
    expect(afterSingleRes.body.unreadCount).toBe(initialUnread - 1);

    const readAllRes = await memberAgent
      .patch('/notifications/read-all')
      .expect(200);

    expect(readAllRes.body.updatedCount).toBe(initialUnread - 1);

    const afterAllRes = await memberAgent.get('/notifications').expect(200);
    expect(afterAllRes.body.unreadCount).toBe(0);
  });

  it('9. returns personalized dashboard summary and restricts global search to authorized members', async () => {
    const dashboardRes = await memberAgent.get('/dashboard').expect(200);

    expect(dashboardRes.body.summary).toEqual(
      expect.objectContaining({
        totalProjects: 1,
        totalAssignedTasks: 2,
        completedAssignedTasks: 0,
        workspaceByStatus: expect.objectContaining({
          TODO: 2,
          IN_PROGRESS: 0,
          IN_REVIEW: 0,
          DONE: 0,
        }),
      }),
    );

    const myTaskIds = (dashboardRes.body.myTasks as TaskPayload[]).map(
      (t) => t.id,
    );
    expect(myTaskIds).toEqual(expect.arrayContaining([t1Id, t2Id]));
    expect(
      (dashboardRes.body.recentActivity as ActivityPayload[]).length,
    ).toBeGreaterThan(0);

    // Authorized member search finds project and tasks
    const memberSearchRes = await memberAgent
      .get('/search')
      .query({ q: runTag })
      .expect(200);

    expect(
      (memberSearchRes.body.projects as Array<{ id: string }>).map((p) => p.id),
    ).toContain(projectId);
    expect(
      (memberSearchRes.body.tasks as TaskPayload[]).map((t) => t.id),
    ).toEqual(expect.arrayContaining([t1Id, t2Id]));

    // Unrelated user cannot discover project or tasks
    const outsiderSearchRes = await outsiderAgent
      .get('/search')
      .query({ q: runTag })
      .expect(200);

    expect(outsiderSearchRes.body.projects).toEqual([]);
    expect(outsiderSearchRes.body.tasks).toEqual([]);
  });

  it('10. deletes label cleanly and detaches it from tasks', async () => {
    await ownerAgent
      .delete(`/projects/${projectId}/labels/${apiLabelId}`)
      .expect(200);

    const labelsRes = await ownerAgent
      .get(`/projects/${projectId}/labels`)
      .expect(200);

    expect((labelsRes.body as Array<{ id: string }>).map((l) => l.id)).toEqual([
      bugLabelId,
    ]);

    const taskDetail = await ownerAgent
      .get(`/projects/${projectId}/tasks/${t2Id}`)
      .expect(200);

    expect((taskDetail.body as TaskPayload).labels.map((l) => l.id)).toEqual([
      bugLabelId,
    ]);
  });

  it('11. streams valid JSON SSE frames for notifications and project events', async () => {
    const notificationEvent = await readFirstSseEvent(
      baseUrl,
      '/notifications/stream',
      ownerCookie,
    );
    expect(notificationEvent).toEqual(
      expect.objectContaining({
        type: 'connected',
        timestamp: expect.any(String),
      }),
    );

    const projectEvent = await readFirstSseEvent(
      baseUrl,
      `/projects/${projectId}/events`,
      ownerCookie,
    );
    expect(projectEvent).toEqual(
      expect.objectContaining({
        type: 'presence.updated',
        projectId,
        timestamp: expect.any(String),
        viewers: expect.arrayContaining([
          expect.objectContaining({ id: ownerId, email: ownerEmail }),
        ]),
      }),
    );
  });

  it('12. manages project member groups with RBAC, duplicate detection, and member validation', async () => {
    await viewerAgent
      .post(`/projects/${projectId}/groups`)
      .send({ name: 'Viewer Attempt', memberIds: [ownerId] })
      .expect(403);

    const createRes = await ownerAgent
      .post(`/projects/${projectId}/groups`)
      .send({ name: 'Core Team', memberIds: [ownerId, memberId] })
      .expect(201);

    groupId = createRes.body.id as string;
    expect(createRes.body.name).toBe('Core Team');
    expect(
      (createRes.body.members as Array<{ id: string }>).map((m) => m.id),
    ).toEqual(expect.arrayContaining([ownerId, memberId]));

    // Case-insensitive duplicate name rejected
    await ownerAgent
      .post(`/projects/${projectId}/groups`)
      .send({ name: 'core team', memberIds: [ownerId] })
      .expect(409);

    // Non-member rejected
    await ownerAgent
      .post(`/projects/${projectId}/groups`)
      .send({ name: 'Invalid Group', memberIds: [outsiderId] })
      .expect(400);

    // Viewer can list groups
    const listRes = await viewerAgent
      .get(`/projects/${projectId}/groups`)
      .expect(200);
    expect((listRes.body as Array<{ id: string }>).map((g) => g.id)).toEqual([
      groupId,
    ]);

    // Update group name and members
    const updateRes = await ownerAgent
      .patch(`/projects/${projectId}/groups/${groupId}`)
      .send({ name: 'Backend Squad', memberIds: [ownerId, memberId] })
      .expect(200);
    expect(updateRes.body.name).toBe('Backend Squad');
  });

  it('13. supports multi-assignee tasks via assigneeIds and groupIds, filtering, and group deletion', async () => {
    const createTaskRes = await ownerAgent
      .post(`/projects/${projectId}/tasks`)
      .send({
        title: `Multi Assignee Task ${runTag}`,
        assigneeIds: [memberId],
        groupIds: [groupId],
      })
      .expect(201);

    const multiTaskId = createTaskRes.body.id as string;
    const assigneeIds = (
      createTaskRes.body.assignees as Array<{ id: string }>
    ).map((a) => a.id);
    expect(assigneeIds).toHaveLength(2);
    expect(assigneeIds).toEqual(expect.arrayContaining([ownerId, memberId]));
    expect(createTaskRes.body.assigneeId).toBe(assigneeIds[0]);

    // Filter tasks by secondary assignee
    const filteredRes = await ownerAgent
      .get(`/projects/${projectId}/tasks`)
      .query({ assigneeId: memberId })
      .expect(200);
    expect(
      (filteredRes.body as Array<{ id: string }>).map((t) => t.id),
    ).toContain(multiTaskId);

    // Dashboard myTasks includes multi-assigned task with assignees array
    const dashboardRes = await memberAgent.get('/dashboard').expect(200);
    const myMultiTask = (
      dashboardRes.body.myTasks as Array<{
        id: string;
        assignees: Array<{ id: string }>;
      }>
    ).find((t) => t.id === multiTaskId);
    expect(myMultiTask).toBeDefined();
    expect(myMultiTask?.assignees.map((a) => a.id)).toEqual(
      expect.arrayContaining([ownerId, memberId]),
    );

    // Update task assignees to single user
    const updateTaskRes = await ownerAgent
      .patch(`/projects/${projectId}/tasks/${multiTaskId}`)
      .send({ assigneeIds: [ownerId] })
      .expect(200);
    expect(
      (updateTaskRes.body.assignees as Array<{ id: string }>).map((a) => a.id),
    ).toEqual([ownerId]);
    expect(updateTaskRes.body.assigneeId).toBe(ownerId);

    // Delete group
    await ownerAgent
      .delete(`/projects/${projectId}/groups/${groupId}`)
      .expect(200);

    const afterDeleteGroups = await ownerAgent
      .get(`/projects/${projectId}/groups`)
      .expect(200);
    expect(afterDeleteGroups.body).toEqual([]);
  });
});

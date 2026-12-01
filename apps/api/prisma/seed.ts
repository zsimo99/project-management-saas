/**
 * Demo data seed.
 *
 *   npx prisma db seed --config ./prisma7.config.ts
 *
 * Creates a demo workspace (3 projects, 6 teammates, labels, groups, tasks,
 * subtasks, comments, activity and notifications). All dates are relative to
 * "now", so overdue / due-soon states always look current.
 *
 * Idempotent: it only deletes and recreates the demo users listed below
 * (everything they own cascades). Other users and projects are not touched.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import bcrypt from 'bcrypt';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  type ProjectRole,
  type TaskActivityAction,
  type TaskPriority,
  type TaskStatus,
} from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

export const DEMO_EMAIL = 'demo@example.com';
export const DEMO_PASSWORD = 'demo1234';

// ---------------------------------------------------------------------------
// Optional S3 storage for comment attachments (skipped when not configured)
// ---------------------------------------------------------------------------
const S3_BUCKET = process.env.S3_BUCKET?.trim() ?? '';
const s3 =
  S3_BUCKET && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
    ? new S3Client({
        region: process.env.S3_REGION?.trim() || 'us-east-1',
        ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT.trim() } : {}),
        forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID,
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
        },
      })
    : null;
let s3Ready = false;

async function ensureBucket(): Promise<boolean> {
  if (!s3) return false;
  try {
    await s3.send(new HeadBucketCommand({ Bucket: S3_BUCKET }));
  } catch {
    try {
      await s3.send(new CreateBucketCommand({ Bucket: S3_BUCKET }));
    } catch (err) {
      console.warn(`S3 not reachable, skipping attachments: ${(err as Error).message}`);
      return false;
    }
  }
  return true;
}

const ASSET_TYPES: Record<string, string> = { png: 'image/png', pdf: 'application/pdf' };
const assetPath = (name: string) => new URL(`./seed-assets/${name}`, import.meta.url);

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const now = Date.now();
const daysFromNow = (d: number) => new Date(now + d * DAY);
const hoursAgo = (h: number) => new Date(now - h * HOUR);

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------
const PEOPLE = {
  demo: { email: DEMO_EMAIL, name: 'Alex Morgan', jobTitle: 'Product Lead', bio: 'Keeps the roadmap honest and the standups short.' },
  sara: { email: 'sara.chen@example.com', name: 'Sara Chen', jobTitle: 'Engineering Manager', bio: 'Performance, accessibility and good release notes.' },
  omar: { email: 'omar.haddad@example.com', name: 'Omar Haddad', jobTitle: 'Backend Engineer', bio: 'APIs, queues and anything with a migration.' },
  lina: { email: 'lina.petrova@example.com', name: 'Lina Petrova', jobTitle: 'Product Designer', bio: 'Design systems, from tokens to motion.' },
  jamal: { email: 'jamal.okafor@example.com', name: 'Jamal Okafor', jobTitle: 'Frontend Engineer', bio: 'React, CSS and the occasional animation.' },
  emma: { email: 'emma.laurent@example.com', name: 'Emma Laurent', jobTitle: 'Marketing Lead', bio: 'Launches, newsletters and webinars.' },
  noah: { email: 'noah.kim@example.com', name: 'Noah Kim', jobTitle: 'Mobile Engineer', bio: 'iOS and Android, offline first.' },
} as const;
type Person = keyof typeof PEOPLE;

// ---------------------------------------------------------------------------
// Project definitions
// ---------------------------------------------------------------------------
interface TaskSeed {
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  due?: number; // days from now (negative = overdue)
  assignees?: Person[];
  labels?: string[];
  subtasks?: Array<[string, boolean]>;
  comments?: Array<[Person, string, number, string[]?]>; // author, text, hours ago, files in seed-assets/
  creator?: Person;
  createdDaysAgo?: number;
}

interface ProjectSeed {
  name: string;
  description: string;
  owner: Person;
  members: Array<[Person, ProjectRole]>;
  labels: Array<[string, string]>;
  groups: Array<[string, Person[]]>;
  tasks: TaskSeed[];
}

const PROJECTS: ProjectSeed[] = [
  {
    name: 'Website Redesign',
    description:
      'Rebuild the marketing site on Next.js with a new design system, faster pages and a CMS-driven blog.',
    owner: 'demo',
    members: [
      ['sara', 'ADMIN'],
      ['omar', 'MEMBER'],
      ['lina', 'MEMBER'],
      ['jamal', 'MEMBER'],
      ['emma', 'VIEWER'],
    ],
    labels: [
      ['Frontend', '#6366f1'],
      ['Backend', '#0ea5e9'],
      ['Design', '#ec4899'],
      ['Bug', '#ef4444'],
      ['SEO', '#22c55e'],
      ['Research', '#f59e0b'],
    ],
    groups: [
      ['Frontend', ['demo', 'lina', 'jamal']],
      ['Backend', ['omar', 'sara']],
      ['Design', ['lina']],
    ],
    tasks: [
      // TODO
      {
        title: 'Set up blog pages with MDX',
        description:
          'Render posts from the CMS as MDX with syntax highlighting, reading time and an RSS feed.',
        status: 'TODO',
        priority: 'MEDIUM',
        due: 9,
        assignees: ['jamal'],
        labels: ['Frontend'],
        subtasks: [
          ['Post list page with pagination', false],
          ['Post detail page', false],
          ['RSS feed', false],
        ],
      },
      {
        title: 'Add structured data for rich results',
        description: 'JSON-LD for Organization, Article and BreadcrumbList.',
        status: 'TODO',
        priority: 'LOW',
        due: 14,
        assignees: ['omar'],
        labels: ['SEO', 'Backend'],
      },
      {
        title: 'Interview 5 customers about the pricing page',
        status: 'TODO',
        priority: 'HIGH',
        due: 2,
        assignees: ['sara', 'lina'],
        labels: ['Research'],
        comments: [['sara', 'I booked three calls for Thursday. Still looking for two more.', 20]],
      },
      {
        title: 'Cookie consent banner',
        status: 'TODO',
        priority: 'MEDIUM',
        due: 6,
        labels: ['Frontend'],
      },
      // IN_PROGRESS
      {
        title: 'Build the new design system in Tailwind',
        description:
          'Tokens for color, spacing and type, plus Button, Input, Card, Badge and Dialog components with dark mode.',
        status: 'IN_PROGRESS',
        priority: 'URGENT',
        due: 1,
        assignees: ['demo', 'lina'],
        labels: ['Frontend', 'Design'],
        subtasks: [
          ['Color and spacing tokens', true],
          ['Typography scale', true],
          ['Button and Input', true],
          ['Card and Badge', false],
          ['Dialog with focus trap', false],
        ],
        comments: [
          [
            'lina',
            'Figma file is updated with the final dark mode palette. Attached a preview of the tokens and the full spec.',
            30,
            ['design-system-preview.png', 'design-tokens-v2.pdf'],
          ],
          ['demo', 'Thanks! Buttons and inputs are done, moving on to cards.', 6],
        ],
        createdDaysAgo: 8,
      },
      {
        title: 'Migrate contact form to a server action',
        description: 'Validate on the server, add rate limiting and send to the CRM webhook.',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        due: -1,
        assignees: ['omar'],
        labels: ['Backend'],
        subtasks: [
          ['Zod schema', true],
          ['Rate limiting', false],
          ['CRM webhook', false],
        ],
        comments: [['omar', 'Blocked on the CRM API key, asked Sara for access.', 26]],
      },
      {
        title: 'Hero section animation',
        status: 'IN_PROGRESS',
        priority: 'MEDIUM',
        due: 4,
        assignees: ['jamal'],
        labels: ['Frontend', 'Design'],
        subtasks: [
          ['Respect prefers-reduced-motion', true],
          ['Lazy-load the Lottie file', false],
        ],
      },
      // IN_REVIEW
      {
        title: 'Fix layout shift on the pricing page',
        description: 'CLS is 0.24 on mobile because the plan cards load fonts late.',
        status: 'IN_REVIEW',
        priority: 'HIGH',
        due: 0,
        assignees: ['demo'],
        labels: ['Bug', 'Frontend'],
        comments: [
          ['sara', 'Lighthouse now shows CLS 0.02 on the preview deploy. Nice.', 3],
        ],
      },
      {
        title: 'Image pipeline with AVIF and blur placeholders',
        status: 'IN_REVIEW',
        priority: 'MEDIUM',
        due: 3,
        assignees: ['omar', 'jamal'],
        labels: ['Backend', 'Frontend'],
        subtasks: [
          ['AVIF and WebP variants', true],
          ['Blur placeholders', true],
          ['CDN cache headers', true],
        ],
      },
      // DONE
      {
        title: 'Audit the current site with Lighthouse',
        status: 'DONE',
        priority: 'MEDIUM',
        due: -10,
        assignees: ['sara', 'demo'],
        labels: ['Research', 'SEO'],
        createdDaysAgo: 14,
      },
      {
        title: 'Choose a headless CMS',
        description: 'Compared Sanity, Contentful and Payload. Going with Payload.',
        status: 'DONE',
        priority: 'HIGH',
        due: -7,
        assignees: ['sara', 'omar'],
        labels: ['Research', 'Backend'],
        createdDaysAgo: 13,
      },
      {
        title: 'Wireframes for home, pricing and blog',
        status: 'DONE',
        priority: 'HIGH',
        due: -5,
        assignees: ['lina', 'demo'],
        labels: ['Design'],
        subtasks: [
          ['Home', true],
          ['Pricing', true],
          ['Blog', true],
        ],
        createdDaysAgo: 12,
      },
    ],
  },
  {
    name: 'Mobile App Launch',
    description: 'Ship v1.0 of the iOS and Android apps with push notifications and offline mode.',
    owner: 'sara',
    members: [
      ['demo', 'ADMIN'],
      ['omar', 'MEMBER'],
      ['noah', 'MEMBER'],
      ['emma', 'MEMBER'],
    ],
    labels: [
      ['iOS', '#64748b'],
      ['Android', '#22c55e'],
      ['API', '#0ea5e9'],
      ['Release', '#a855f7'],
      ['Bug', '#ef4444'],
    ],
    groups: [
      ['Mobile', ['noah', 'demo']],
      ['API', ['omar']],
    ],
    tasks: [
      {
        title: 'Submit build to App Store review',
        status: 'TODO',
        priority: 'URGENT',
        due: 3,
        assignees: ['demo'],
        labels: ['iOS', 'Release'],
        subtasks: [
          ['Screenshots for all device sizes', false],
          ['Privacy nutrition labels', false],
          ['TestFlight smoke test', true],
        ],
        creator: 'sara',
      },
      {
        title: 'Push notification opt-in screen',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        due: 2,
        assignees: ['noah'],
        labels: ['iOS', 'Android'],
        creator: 'sara',
      },
      {
        title: 'Offline sync for tasks',
        description: 'Queue writes locally and replay them when the connection comes back.',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        due: -2,
        assignees: ['demo', 'omar'],
        labels: ['API', 'Android', 'iOS'],
        subtasks: [
          ['Local SQLite store', true],
          ['Write queue', true],
          ['Conflict resolution', false],
        ],
        comments: [['omar', 'The API now returns updatedAt on every write, so we can resolve conflicts.', 10]],
        creator: 'sara',
      },
      {
        title: 'Crash on Android 12 when rotating the screen',
        status: 'IN_REVIEW',
        priority: 'URGENT',
        due: 0,
        assignees: ['noah'],
        labels: ['Android', 'Bug'],
        creator: 'emma',
      },
      {
        title: 'Rate limit the public API',
        status: 'DONE',
        priority: 'MEDIUM',
        due: -6,
        assignees: ['omar', 'demo'],
        labels: ['API'],
        creator: 'sara',
        createdDaysAgo: 10,
      },
      {
        title: 'Beta test with 50 users',
        status: 'DONE',
        priority: 'HIGH',
        due: -4,
        assignees: ['emma'],
        labels: ['Release'],
        creator: 'sara',
        createdDaysAgo: 9,
      },
    ],
  },
  {
    name: 'Q1 Marketing Campaign',
    description: 'Product Hunt launch, newsletter series and a webinar for the new release.',
    owner: 'emma',
    members: [
      ['demo', 'VIEWER'],
      ['sara', 'MEMBER'],
      ['jamal', 'MEMBER'],
    ],
    labels: [
      ['Content', '#f59e0b'],
      ['Social', '#ec4899'],
      ['Launch', '#6366f1'],
    ],
    groups: [['Content', ['emma', 'jamal']]],
    tasks: [
      {
        title: 'Write the Product Hunt launch post',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        due: 5,
        assignees: ['emma'],
        labels: ['Launch', 'Content'],
        creator: 'emma',
      },
      {
        title: 'Record a 60-second demo video',
        status: 'TODO',
        priority: 'MEDIUM',
        due: 8,
        assignees: ['jamal'],
        labels: ['Social'],
        creator: 'emma',
      },
      {
        title: 'Plan the newsletter series',
        status: 'DONE',
        priority: 'LOW',
        due: -3,
        assignees: ['sara'],
        labels: ['Content'],
        creator: 'emma',
        createdDaysAgo: 6,
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Chat: [author, text, hours ago, files in seed-assets/]. Alex has read everything older than 4 hours.
// ---------------------------------------------------------------------------
type ChatSeed = Array<[Person, string, number, string[]?]>;
const ALEX_LAST_READ_HOURS = 4;

const PROJECT_CHATS: Record<string, ChatSeed> = {
  'Website Redesign': [
    ['sara', 'Morning everyone! Design system review is at 14:00 today.', 27],
    ['lina', 'Perfect, the dark mode palette is final now.', 26.9],
    ['demo', 'Great work. I will have Button and Input ready for the review.', 26.5],
    ['omar', 'Still waiting for the CRM key, the contact form is blocked until then.', 25],
    ['sara', 'CLS on the pricing page went from 0.24 to 0.02. Nice one @Alex Morgan!', 3],
    ['jamal', 'Hero animation now respects reduced motion too.', 1.5],
  ],
  'Mobile App Launch': [
    ['sara', 'We are three days away from the App Store submission.', 22],
    ['noah', 'The rotation crash on Android 12 is fixed and in review.', 9],
    ['emma', 'Beta feedback is very positive so far.', 2],
  ],
  'Q1 Marketing Campaign': [
    ['emma', 'First draft of the Product Hunt post is ready.', 20],
    ['jamal', 'I can record the demo video on Thursday.', 18],
  ],
};

const GROUP_CHATS: Record<string, ChatSeed> = {
  'Website Redesign/Frontend': [
    ['lina', 'Should Card use the 12px or 16px radius?', 7, ['design-system-preview.png', 'design-tokens-v2.pdf']],
    ['demo', '12px, so it matches the token spec.', 6.5],
    ['jamal', 'Updating the blog cards now.', 2.5],
  ],
  'Website Redesign/Backend': [
    ['omar', 'I added updatedAt to every write response.', 12],
    ['sara', 'Thanks, that unblocks conflict handling.', 11],
  ],
};

const DIRECT_CHATS: Array<[Person, Person, ChatSeed]> = [
  [
    'demo',
    'sara',
    [
      ['sara', 'Do you have ten minutes before the review?', 8],
      ['demo', 'Sure, call me whenever you are free.', 7.8],
      ['sara', 'Could you look at the release checklist today?', 0.5],
    ],
  ],
  ['demo', 'lina', [['demo', 'Can you share the Figma link again?', 30], ['lina', 'Sent it by email!', 29.5]]],
  ['sara', 'omar', [['sara', 'I requested the CRM key, it should arrive tomorrow.', 24]]],
];

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------
async function seedChat(
  users: Record<Person, string>,
  channel: {
    type: 'PROJECT' | 'GROUP' | 'DIRECT';
    channelKey: string;
    projectId?: string;
    groupId?: string;
    userAId?: string;
    userBId?: string;
  },
  messages: ChatSeed,
  readers: Person[],
) {
  const conversation = await prisma.conversation.create({ data: channel });
  for (const [author, content, ago, files = []] of messages) {
    const message = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        authorId: users[author],
        content,
        clientId: randomUUID(),
        createdAt: hoursAgo(ago),
      },
    });
    for (const fileName of s3Ready ? files : []) {
      const mimeType = ASSET_TYPES[fileName.split('.').pop()!];
      const body = await readFile(assetPath(fileName));
      const storageKey = `chat/${conversation.id}/${users[author]}/${randomUUID()}-${fileName}`;
      await s3!.send(
        new PutObjectCommand({ Bucket: S3_BUCKET, Key: storageKey, Body: body, ContentType: mimeType }),
      );
      await prisma.messageAttachment.create({
        data: { fileName, mimeType, size: body.length, storageKey, messageId: message.id },
      });
    }
  }
  await prisma.conversationRead.createMany({
    data: readers.map((person) => ({
      conversationId: conversation.id,
      userId: users[person],
      lastReadAt: person === 'demo' ? hoursAgo(ALEX_LAST_READ_HOURS) : new Date(now),
    })),
  });
}

async function main() {
  const emails = Object.values(PEOPLE).map((p) => p.email);

  s3Ready = await ensureBucket();

  // Remove files uploaded by a previous demo seed, then reset only the demo
  // users (their projects, tasks etc. cascade).
  if (s3Ready) {
    const old = await prisma.commentAttachment.findMany({
      where: { uploader: { email: { in: emails } } },
      select: { storageKey: true },
    });
    const oldChat = await prisma.messageAttachment.findMany({
      where: { message: { author: { email: { in: emails } } } },
      select: { storageKey: true },
    });
    for (const { storageKey } of [...old, ...oldChat]) {
      await s3!.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: storageKey })).catch(() => {});
    }
  }
  await prisma.user.deleteMany({ where: { email: { in: emails } } });

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const users = {} as Record<Person, string>;
  for (const [key, person] of Object.entries(PEOPLE) as Array<[Person, (typeof PEOPLE)[Person]]>) {
    const user = await prisma.user.create({
      data: { ...person, passwordHash },
    });
    users[key] = user.id;
  }

  for (const p of PROJECTS) {
    const project = await prisma.project.create({
      data: {
        name: p.name,
        description: p.description,
        ownerId: users[p.owner],
        createdAt: daysFromNow(-15),
        members: {
          create: [
            { userId: users[p.owner], role: 'OWNER' as ProjectRole },
            ...p.members.map(([who, role]) => ({ userId: users[who], role })),
          ],
        },
      },
    });

    const labelIds: Record<string, string> = {};
    for (const [name, color] of p.labels) {
      const label = await prisma.label.create({ data: { name, color, projectId: project.id } });
      labelIds[name] = label.id;
    }

    for (const [name, members] of p.groups) {
      const group = await prisma.memberGroup.create({
        data: {
          name,
          projectId: project.id,
          members: { create: members.map((m) => ({ userId: users[m] })) },
        },
      });
      await seedChat(
        users,
        { type: 'GROUP', channelKey: `group:${group.id}`, projectId: project.id, groupId: group.id },
        GROUP_CHATS[`${p.name}/${name}`] ?? [],
        members,
      );
    }

    await seedChat(
      users,
      { type: 'PROJECT', channelKey: `project:${project.id}`, projectId: project.id },
      PROJECT_CHATS[p.name] ?? [],
      [p.owner, ...p.members.map(([who]) => who)],
    );

    const positionInColumn: Partial<Record<TaskStatus, number>> = {};
    for (const t of p.tasks) {
      const creator = t.creator ?? p.owner;
      const createdAt = daysFromNow(-(t.createdDaysAgo ?? 5));
      const position = (positionInColumn[t.status] = (positionInColumn[t.status] ?? 0) + 1000);
      const assignees = t.assignees ?? [];

      const task = await prisma.task.create({
        data: {
          title: t.title,
          description: t.description,
          status: t.status,
          priority: t.priority,
          dueDate: t.due === undefined ? null : daysFromNow(t.due),
          position,
          projectId: project.id,
          creatorId: users[creator],
          assigneeId: assignees[0] ? users[assignees[0]] : null,
          createdAt,
          assignees: { create: assignees.map((a) => ({ userId: users[a], assignedAt: createdAt })) },
          labels: { create: (t.labels ?? []).map((l) => ({ labelId: labelIds[l] })) },
          subtasks: {
            create: (t.subtasks ?? []).map(([title, completed], i) => ({
              title,
              completed,
              position: (i + 1) * 1000,
            })),
          },
        },
      });

      const activity = (action: TaskActivityAction, details: string, actor: Person, at: Date) =>
        prisma.taskActivity.create({
          data: { action, details, taskId: task.id, projectId: project.id, actorId: users[actor], createdAt: at },
        });

      await activity('CREATED', `Created task "${t.title}"`, creator, createdAt);
      if (assignees.length) {
        await activity(
          'ASSIGNEE_CHANGED',
          `Assigned ${assignees.map((a) => PEOPLE[a].name).join(', ')}`,
          creator,
          new Date(createdAt.getTime() + HOUR),
        );
      }
      if (t.status !== 'TODO') {
        const mover = assignees[0] ?? creator;
        await activity('STATUS_CHANGED', `Changed status from TODO to ${t.status}`, mover, hoursAgo(48 + position / 100));
      }
      for (const [author, content, ago, files = []] of t.comments ?? []) {
        const comment = await prisma.taskComment.create({
          data: { content, taskId: task.id, authorId: users[author], createdAt: hoursAgo(ago), updatedAt: hoursAgo(ago) },
        });
        for (const fileName of s3Ready ? files : []) {
          const mimeType = ASSET_TYPES[fileName.split('.').pop()!];
          const body = await readFile(assetPath(fileName));
          const storageKey = `projects/${project.id}/tasks/${task.id}/comments/${randomUUID()}-${fileName}`;
          await s3!.send(
            new PutObjectCommand({ Bucket: S3_BUCKET, Key: storageKey, Body: body, ContentType: mimeType }),
          );
          await prisma.commentAttachment.create({
            data: {
              fileName,
              mimeType,
              size: (await stat(assetPath(fileName))).size,
              storageKey,
              commentId: comment.id,
              taskId: task.id,
              uploaderId: users[author],
              createdAt: hoursAgo(ago),
            },
          });
        }
        await activity('COMMENT_ADDED', 'Added a comment', author, hoursAgo(ago));
      }

      // Notifications for the demo user
      if (assignees.includes('demo') && creator !== 'demo') {
        await prisma.notification.create({
          data: {
            type: 'TASK_ASSIGNED',
            message: `You were assigned to task "${t.title}"`,
            userId: users.demo,
            projectId: project.id,
            taskId: task.id,
            createdAt: new Date(createdAt.getTime() + HOUR),
            readAt: t.status === 'DONE' ? createdAt : null,
          },
        });
      }
      for (const [author, , ago] of t.comments ?? []) {
        if (author !== 'demo' && (assignees.includes('demo') || creator === 'demo')) {
          await prisma.notification.create({
            data: {
              type: 'TASK_COMMENTED',
              message: `New comment on task "${t.title}"`,
              userId: users.demo,
              projectId: project.id,
              taskId: task.id,
              createdAt: hoursAgo(ago),
            },
          });
        }
      }
    }

    if (p.owner !== 'demo') {
      await prisma.notification.create({
        data: {
          type: 'PROJECT_MEMBER_ADDED',
          message: `You were added to project "${p.name}"`,
          userId: users.demo,
          projectId: project.id,
          createdAt: daysFromNow(-14),
          readAt: daysFromNow(-14),
        },
      });
    }
  }

  for (const [a, b, messages] of DIRECT_CHATS) {
    const [userAId, userBId] = [users[a], users[b]].sort();
    await seedChat(
      users,
      { type: 'DIRECT', channelKey: `direct:${userAId}:${userBId}`, userAId, userBId },
      messages,
      [a, b],
    );
  }

  const counts = await Promise.all([
    prisma.project.count({ where: { members: { some: { userId: users.demo } } } }),
    prisma.task.count({ where: { project: { members: { some: { userId: users.demo } } } } }),
    prisma.notification.count({ where: { userId: users.demo, readAt: null } }),
  ]);
  console.log(
    `Seeded demo workspace: ${counts[0]} projects, ${counts[1]} tasks, ${counts[2]} unread notifications.\n` +
      `Sign in as ${DEMO_EMAIL} (password in prisma/seed.ts).`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

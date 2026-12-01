# Project Management SaaS

A full-stack multi-user project management application built with **NestJS**, **Prisma 7**, **PostgreSQL**, **S3-compatible object storage**, and **Next.js 16** (App Router, React 19, Tailwind CSS 4).

Designed with clean layered backend architecture (`Controller → Service → Repository → PrismaService`), `HttpOnly` cookie authentication with refresh-token rotation, project-scoped role-based access control (RBAC), real-time Server-Sent Events (SSE), and direct-to-S3 presigned file/image uploads.

![Kanban board](docs/screenshots/board.png)

## Screenshots

| Personal dashboard | Task detail drawer |
| :---: | :---: |
| ![Dashboard with KPIs, status and priority breakdowns, my tasks and recent activity](docs/screenshots/dashboard.png) | ![Task drawer with status, priority, due date, assignees and member groups](docs/screenshots/task-drawer.png) |
| **Sortable list view** | **Global search (`Ctrl+K`)** |
| ![Sortable table view of project tasks](docs/screenshots/list.png) | ![Command palette searching projects and tasks](docs/screenshots/command-palette.png) |
| **Comments with S3 file & image attachments** | **Live notifications** |
| ![Comment thread with an inline image preview, a PDF download and two files staged for upload](docs/screenshots/comments.png) | ![Notification inbox with unread comments and assignments](docs/screenshots/notifications.png) |
| **Team chat with file sharing** | **Dark theme** |
| ![Conversation list by project and a channel with a shared image and PDF](docs/screenshots/messages.png) | ![Dashboard in the dark theme](docs/screenshots/dark.png) |

---

## Features

### Workspace, Kanban & Planning
- **Kanban Board & Sortable List View**: Drag and drop tasks across status columns (`TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`) and reorder within columns using persistent fractional positioning, or switch to an accessible sortable table view.
- **Task Detail Slide-Over Drawer**: Click any task to manage title, description, status, priority, due date, labels, assignees, checklists, comments, and activity directly inside the side drawer.
- **Multi-Assignees & Member Groups**: Assign multiple teammates to a task or create reusable **Member Groups** (e.g. *Frontend*, *Backend*) in the Team tab for one-click group assignment.
- **Subtasks, Labels & Activity Timeline**: Track checklist completion progress on task cards, filter by priority, assignee, label, or keyword search, and paginate task/workspace activity **10 items at a time**.
- **Personal Dashboard (`/dashboard`)**: View cross-project KPIs (assigned tasks, overdue, due soon, completed), status/priority distribution bars, filterable **My Tasks**, and a paginated **Recent Activity** feed.
- **Responsive App Shell & Themes**: A sidebar with your projects and unread counts (a slide-over menu on phones), plus light, dark and automatic themes.
- **Global Search Palette (`Cmd+K` / `Ctrl+K`)**: Jump directly to any accessible project or task from anywhere in the app.

### Real-Time Collaboration & Media
- **Live Board Sync & Presence (SSE)**: Collaborators viewing the same project see active viewer presence pills and receive live board updates via `GET /projects/:projectId/events` without refreshing.
- **Team Chat (`/messages`)**: One inbox across every team, with project channels, member-group channels and direct messages. Live delivery, unread counts, `@mentions`, private file and image sharing (picker, paste or drag and drop), edit/delete, retry-safe sending and read-only access for viewers. Access is checked against current membership on every request, so leaving a team takes effect immediately.
- **In-App Notifications**: Live notification stream (`GET /notifications/stream`) and header bell for task assignments, comments, and project invitations with read / mark-all-read support.
- **S3 Comment Attachments**: Upload images (with clipboard paste `Ctrl+V` and inline previews) and documents directly to S3-compatible storage (`pgsty/silo` / MinIO locally, AWS S3 / Cloudflare R2 in production) via short-lived presigned PUT/GET URLs.

### Security & Access Control
- **Cookie-Based JWT Auth & Token Rotation**: Short-lived access tokens + single-use `HttpOnly` refresh tokens (`SameSite=Lax`). Each device has its own session, stored as a SHA-256 hash, rotated on `/auth/refresh` and revoked on `/auth/logout`. Reusing a replaced token ends that session; a 10-second grace period lets several tabs refresh at once. Every request checks that its session is still active.
- **Profile & Device Management (`/settings`)**: Edit your name, job title, bio and photo, see signed-in devices with browser, IP address and estimated location, and log out selected, all other or all devices. Remote logout takes effect immediately, including open live connections. Set `TRUST_PROXY` when the API runs behind a reverse proxy. IP locations come from a bundled database (no external calls): this product includes GeoLite2 data created by MaxMind, available from https://www.maxmind.com.
- **Passwords & Sign-In Limits**: Changing the password logs out every other device. Failed sign-ins are limited per account and network (5 per 15 minutes), with wider limits per network and per account, plus limits on sign-up and password changes. Counters are kept in memory, so several API servers would need a shared store such as Redis.
- **Profile Photos**: Cropped and resized in the browser, checked and stripped of metadata on the server (JPEG, 512 KB), and served from unguessable, cacheable links.
- **Granular Project RBAC**:

| Permission | `OWNER` | `ADMIN` | `MEMBER` | `VIEWER` |
| :--- | :---: | :---: | :---: | :---: |
| View project, tasks & activity | ✅ | ✅ | ✅ | ✅ |
| Create, update, move & delete tasks | ✅ | ✅ | ✅ | ❌ |
| Manage labels, subtasks & groups | ✅ | ✅ | ✅ | ❌ |
| Post comments & upload attachments | ✅ | ✅ | ✅ | ❌ |
| Read project chat | ✅ | ✅ | ✅ | ✅ |
| Send chat messages | ✅ | ✅ | ✅ | ❌ |
| Delete other people's chat messages | ✅ | ✅ | ❌ | ❌ |
| Manage project members & roles | ✅ | ✅ | ❌ | ❌ |
| Update project settings | ✅ | ✅ | ❌ | ❌ |
| Delete project | ✅ | ❌ | ❌ | ❌ |

---

## Tech Stack

- **Monorepo**: npm workspaces (`apps/api`, `apps/web`)
- **Backend (`apps/api`)**: NestJS 12, TypeScript, Prisma ORM 7 (`@prisma/adapter-pg`), PostgreSQL 17, `bcrypt`, `@nestjs/jwt`, `class-validator`, `@aws-sdk/client-s3`, RxJS SSE, Vitest + Supertest
- **Frontend (`apps/web`)**: Next.js 16 (Turbopack), React 19, TypeScript, Tailwind CSS 4, Zustand 5, `temporal-polyfill`
- **Infrastructure (`docker-compose.yml`)**: PostgreSQL 17 + `pgsty/silo` (S3-compatible object storage & console)

---

## Architecture

```text
apps/
├── api/                         # NestJS API (port 4000)
│   ├── prisma/                  # Prisma 7 schema & migrations
│   ├── test/                    # Supertest E2E suites against PostgreSQL
│   └── src/
│       ├── auth/                # Register, login, sessions, HttpOnly cookie rotation, AuthGuard
│       ├── users/               # User persistence, profile photos
│       ├── rate-limit/          # Attempt limits for sign-in, sign-up and password changes
│       ├── projects/            # Projects, members, ProjectPermissionsGuard & RBAC
│       ├── groups/              # Project Member Groups CRUD
│       ├── tasks/               # Tasks, subtasks, comments, attachments, activity log
│       ├── labels/              # Project labels CRUD
│       ├── chat/                # Project, group & direct conversations
│       ├── notifications/       # Notification inbox + SSE stream
│       ├── dashboard/           # /dashboard aggregation & /search
│       ├── realtime/            # Global SSE project presence & board events
│       ├── storage/             # Presigned S3 upload/download/delete service
│       └── prisma/              # PrismaService (pg adapter)
└── web/                         # Next.js 16 Frontend (port 3000)
    └── src/
        ├── app/                 # App Router pages; (app)/ holds the signed-in pages and their shared layout
        ├── components/          # App shell, board, list, detail drawer, chat, Cmd+K palette, bell
        ├── lib/                 # Typed API client (with 401 refresh lock), Temporal date helpers, RBAC
        └── store/               # Zustand auth, chat and project stores
```

---

## Local Setup

### Prerequisites
- **Node.js** 24+ and **npm**
- **Docker** & **Docker Compose**

### 1. Install dependencies
```bash
npm install
```

### 2. Start PostgreSQL & S3 Storage
```bash
docker compose up -d
```
- PostgreSQL runs on `localhost:5432` (`project_management`)
- S3 API runs on `localhost:9000` and Web Console on `http://localhost:9001` (`minioadmin` / `minioadmin`)

### 3. Configure Environment Variables
Copy the backend example env file and adjust secrets if needed:
```bash
cp apps/api/.env.example apps/api/.env
```
Optionally set `apps/web/.env.local` if your API runs on a non-default URL (defaults to `http://localhost:4000`):
```env
NEXT_PUBLIC_API_URL=http://localhost:4000
```

### 4. Run Database Migrations
```bash
cd apps/api
npx prisma migrate dev --config ./prisma7.config.ts
cd ../..
```

### 5. Load Demo Data (optional)
```bash
cd apps/api
npx prisma db seed --config ./prisma7.config.ts
cd ../..
```
This creates a demo workspace with 3 projects, 6 teammates, labels, member groups, 21 tasks with subtasks, comments (including image and PDF attachments when S3 is running), activity history and notifications. Dates are relative to when you run it, so overdue and due-soon tasks always look current. The demo user is an **Owner**, **Admin** and **Viewer** in different projects, so you can try each permission level.

#### Demo accounts

Every account uses the password **`demo1234`**. Sign in as different people to see how permissions change what you can do.

| Name | Email | Website Redesign | Mobile App Launch | Q1 Marketing Campaign |
| :--- | :--- | :---: | :---: | :---: |
| **Alex Morgan** (main demo) | `demo@example.com` | Owner | Admin | Viewer |
| Sara Chen | `sara.chen@example.com` | Admin | Owner | Member |
| Emma Laurent | `emma.laurent@example.com` | Viewer | Member | Owner |
| Omar Haddad | `omar.haddad@example.com` | Member | Member | — |
| Jamal Okafor | `jamal.okafor@example.com` | Member | — | Member |
| Lina Petrova | `lina.petrova@example.com` | Member | — | — |
| Noah Kim | `noah.kim@example.com` | — | Member | — |

Things to try:
- Open **Q1 Marketing Campaign** as Alex: as a **Viewer** you can read everything, but editing and commenting are disabled.
- Sign in as **Emma** in a second browser (or a private window) and open **Website Redesign** next to Alex. You'll see each other in the live presence pill, and board changes appear without refreshing.
- As **Sara**, assign a task to Alex or comment on one of his tasks, then check Alex's notification bell.

Re-running the seed resets only the demo accounts; other users and projects are left alone.

### 6. Run Development Servers
In two terminals from the repository root:
```bash
npm run dev:api
```
```bash
npm run dev:web
```
Open **`http://localhost:3000`**.

---

## Verification & Tests

Run backend linting, unit tests, PostgreSQL E2E tests, and build:
```bash
cd apps/api
npx tsc --noEmit
npm run lint
npm run test
npm run test:e2e
npm run build
```

Run frontend typecheck, linting, and production build:
```bash
cd apps/web
npx tsc --noEmit
npm run lint
npm run build
```


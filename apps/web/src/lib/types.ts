export type ProjectRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export type TaskActivityAction =
  | 'CREATED'
  | 'UPDATED'
  | 'STATUS_CHANGED'
  | 'PRIORITY_CHANGED'
  | 'ASSIGNEE_CHANGED'
  | 'SUBTASK_ADDED'
  | 'SUBTASK_TOGGLED'
  | 'COMMENT_ADDED'
  | 'LABELS_CHANGED';

export type NotificationType =
  | 'TASK_ASSIGNED'
  | 'TASK_COMMENTED'
  | 'PROJECT_MEMBER_ADDED'
  | 'CHAT_MENTION';

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  avatarVersion?: string | null;
}

export type PresenceUser = UserSummary;

export interface UserProfile extends UserSummary {
  jobTitle?: string | null;
  bio?: string | null;
}

export interface AuthUser extends UserProfile {
  createdAt?: string;
  updatedAt?: string;
}

export interface DeviceSession {
  id: string;
  browser: string | null;
  os: string | null;
  kind: 'desktop' | 'mobile';
  ipAddress: string | null;
  location: string | null;
  createdAt: string;
  lastUsedAt: string;
  isCurrent: boolean;
}

export interface UpdateProfileInput {
  name?: string;
  jobTitle?: string;
  bio?: string;
}

export type RevokeSessionsInput =
  | { scope: 'others' | 'all' }
  | { scope: 'selected'; sessionIds: string[] };

export interface AuthActionResponse {
  message: string;
  user: AuthUser;
}

export interface MessageResponse {
  message: string;
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  members?: Array<{ role: ProjectRole }>;
}

export interface ProjectMember {
  id: string;
  role: ProjectRole;
  userId: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
  user: UserProfile;
}

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
  position: number;
  taskId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Label {
  id: string;
  name: string;
  color: string;
  projectId: string;
  createdAt: string;
}

export interface MemberGroup {
  id: string;
  name: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
  members: UserSummary[];
}

export interface CreateGroupInput {
  name: string;
  memberIds?: string[];
}

export interface UpdateGroupInput {
  name?: string;
  memberIds?: string[];
}

export interface CommentAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
  url: string | null;
  createdAt: string;
}

export interface PresignCommentAttachmentInput {
  fileName: string;
  mimeType: string;
  size: number;
}

export interface PresignCommentAttachmentResponse {
  uploadUrl: string;
  storageKey: string;
}

export interface CommentAttachmentInput {
  fileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
}

export interface TaskComment {
  id: string;
  content: string;
  taskId: string;
  authorId: string;
  createdAt: string;
  updatedAt: string;
  author: UserSummary;
  attachments?: CommentAttachment[];
}

export interface TaskActivity {
  id: string;
  action: TaskActivityAction;
  details: string;
  taskId: string;
  projectId: string;
  actorId: string;
  createdAt: string;
  actor: UserSummary;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  position: number;
  projectId: string;
  creatorId: string;
  assigneeId: string | null;
  createdAt: string;
  updatedAt: string;
  creator: UserSummary;
  assignee: UserSummary | null;
  assignees: UserSummary[];
  subtasks: Subtask[];
  labels: Label[];
  commentCount: number;
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  message: string;
  readAt: string | null;
  userId: string;
  projectId: string | null;
  taskId: string | null;
  conversationId: string | null;
  createdAt: string;
  project: { id: string; name: string } | null;
  task: { id: string; title: string } | null;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  unreadCount: number;
}

export type NotificationStreamEvent =
  | {
    type: 'connected' | 'heartbeat';
    timestamp: string;
  }
  | {
    type: 'notification.created';
    timestamp: string;
    notification: NotificationItem;
  };

export interface ChatAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  url: string | null;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  clientId: string;
  content: string;
  author: UserSummary;
  attachments: ChatAttachment[];
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
}

export interface Conversation {
  id: string;
  type: 'PROJECT' | 'GROUP' | 'DIRECT';
  title: string;
  project: { id: string; name: string } | null;
  groupId: string | null;
  otherUser: UserSummary | null;
  canSend: boolean;
  canModerate: boolean;
  createdAt: string;
  lastMessage: ChatMessage | null;
  unreadCount: number;
}

/** Everything delivered on the per-user SSE stream. */
export type UserStreamEvent =
  | NotificationStreamEvent
  | { type: 'chat.inbox.changed'; timestamp: string }
  | {
    type: 'chat.message.created' | 'chat.message.updated';
    timestamp: string;
    conversationId: string;
    message: ChatMessage;
  }
  | {
    type: 'chat.read';
    timestamp: string;
    conversationId: string;
    lastReadAt: string;
    unreadCount: number;
  };

export type ProjectRealtimeMutationType =
  | 'task.created'
  | 'task.updated'
  | 'task.deleted'
  | 'subtask.changed'
  | 'comment.changed'
  | 'label.changed'
  | 'group.changed';

export type ProjectRealtimeEvent =
  | {
    type: 'presence.updated';
    projectId: string;
    timestamp: string;
    viewers: PresenceUser[];
  }
  | {
    type: 'heartbeat';
    projectId: string;
    timestamp: string;
  }
  | {
    type: ProjectRealtimeMutationType;
    projectId: string;
    timestamp: string;
    taskId?: string;
    actorId?: string;
    payload?: unknown;
  };

export interface DashboardSummary {
  totalProjects: number;
  totalAssignedTasks: number;
  completedAssignedTasks: number;
  overdueTasks: number;
  dueSoonTasks: number;
  workspaceByStatus: Record<TaskStatus, number>;
  assignedByPriority: Record<TaskPriority, number>;
}

export type TaskWithProject = Task & { project: { id: string; name: string } };

export type DashboardActivity = TaskActivity & {
  task: { id: string; title: string };
  project: { id: string; name: string };
};

export interface DashboardActivityPage {
  items: DashboardActivity[];
  hasMore: boolean;
}

export interface DashboardResponse {
  summary: DashboardSummary;
  myTasks: TaskWithProject[];
  recentActivity: DashboardActivity[];
  recentActivityHasMore?: boolean;
}

export interface SearchResponse {
  projects: Project[];
  tasks: TaskWithProject[];
}

export interface CreateProjectInput {
  name: string;
  description?: string;
}

export interface UpdateProjectInput {
  name?: string;
  description?: string;
}

export interface AddMemberInput {
  email: string;
  role?: Exclude<ProjectRole, 'OWNER'>;
}

export interface UpdateMemberRoleInput {
  role: Exclude<ProjectRole, 'OWNER'>;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string;
  assigneeId?: string;
  assigneeIds?: string[];
  groupIds?: string[];
  position?: number;
  labelIds?: string[];
}

export interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string | null;
  assigneeId?: string | null;
  assigneeIds?: string[];
  groupIds?: string[];
  position?: number;
  labelIds?: string[];
}

export interface ListTasksFilter {
  status?: TaskStatus;
  priority?: TaskPriority;
  assigneeId?: string;
  labelId?: string;
  search?: string;
}

import type {
    AddMemberInput,
    AuthActionResponse,
    AuthUser,
    ChatMessage,
    CommentAttachmentInput,
    Conversation,
    DeviceSession,
    CreateGroupInput,
    CreateProjectInput,
    CreateTaskInput,
    DashboardResponse,
    Label,
    ListTasksFilter,
    MemberGroup,
    MessageResponse,
    NotificationItem,
    NotificationsResponse,
    PresignCommentAttachmentInput,
    PresignCommentAttachmentResponse,
    Project,
    ProjectMember,
    RevokeSessionsInput,
    SearchResponse,
    Subtask,
    Task,
    TaskActivity,
    TaskComment,
    UpdateGroupInput,
    UpdateMemberRoleInput,
    UpdateProfileInput,
    UpdateProjectInput,
    UpdateTaskInput,
    UserSummary,
} from './types';

export const API_BASE_URL =
    process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

const DEFAULT_TIMEOUT_MS = 15_000;

const AUTH_ENDPOINTS_NO_RETRY = new Set([
    '/auth/login',
    '/auth/register',
    '/auth/refresh',
    '/auth/logout',
]);

/**
 * Structured HTTP error returned by apiFetch.
 * Preserves the native Error `cause` chain when wrapping lower-level failures.
 */
export class ApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number, options?: ErrorOptions) {
        super(message, options);
        this.name = 'ApiError';
        this.status = status;
    }
}

interface ApiFetchOptions extends Omit<RequestInit, 'body'> {
    body?: unknown;
    params?: Record<string, string | undefined>;
    timeoutMs?: number;
    skipAuthRefresh?: boolean;
}

/** `failed` means the server could not be asked, so the user may still be signed in. */
type RefreshResult = 'refreshed' | 'ended' | 'failed';

/** Dispatched when the server no longer accepts this device, e.g. after a remote logout. */
export const SESSION_ENDED_EVENT = 'app:session-ended';

/** Refreshes one tab at a time: every tab shares the refresh cookie, and it is single-use. */
async function withRefreshLock(task: () => Promise<RefreshResult>): Promise<RefreshResult> {
    if (typeof navigator !== 'undefined' && navigator.locks) {
        return navigator.locks.request('auth-refresh', task);
    }
    return task();
}

// Single shared promise so concurrent 401 responses trigger only ONE /auth/refresh
// request, preventing race conditions with backend refresh token rotation.
let activeRefreshPromise: Promise<RefreshResult> | null = null;

async function refreshSession(): Promise<RefreshResult> {
    if (activeRefreshPromise) {
        return activeRefreshPromise;
    }

    activeRefreshPromise = (async () => {
        try {
            return await withRefreshLock(async () => {
                const response = await fetch(new URL('/auth/refresh', API_BASE_URL), {
                    method: 'POST',
                    credentials: 'include',
                    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
                });
                if (response.ok) {
                    return 'refreshed';
                }
                return response.status === 401 ? 'ended' : 'failed';
            });
        } catch {
            return 'failed';
        } finally {
            activeRefreshPromise = null;
        }
    })();

    return activeRefreshPromise;
}

function buildRequestUrl(
    path: string,
    params?: Record<string, string | undefined>,
): URL {
    const url = new URL(path, API_BASE_URL);

    if (params) {
        for (const [key, value] of Object.entries(params)) {
            if (value !== undefined && value !== '') {
                url.searchParams.set(key, value);
            }
        }
    }

    return url;
}

function buildAbortSignal(
    userSignal: AbortSignal | null | undefined,
    timeoutMs: number,
): AbortSignal {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);

    if (!userSignal) {
        return timeoutSignal;
    }

    if (typeof AbortSignal.any === 'function') {
        return AbortSignal.any([userSignal, timeoutSignal]);
    }

    // Fallback for environments without AbortSignal.any()
    return userSignal;
}

async function parseErrorMessage(response: Response): Promise<string> {
    try {
        const data = (await response.json()) as {
            message?: string | string[];
            error?: string;
        };

        if (Array.isArray(data.message)) {
            return data.message.join(', ');
        }
        if (typeof data.message === 'string') {
            return data.message;
        }
        if (typeof data.error === 'string') {
            return data.error;
        }
    } catch {
        // Response body is not JSON; fall through to HTTP status text
    }

    return response.statusText || `Request failed with status ${response.status}`;
}

/**
 * Core fetch wrapper for communicating with the NestJS backend.
 * - Automatically sends HttpOnly cookies (`credentials: 'include'`)
 * - Automatically attempts a single token refresh on 401 Unauthorized
 */
export async function apiFetch<T>(
    path: string,
    options: ApiFetchOptions = {},
): Promise<T> {
    const {
        body,
        params,
        headers,
        signal: userSignal,
        timeoutMs = DEFAULT_TIMEOUT_MS,
        skipAuthRefresh = false,
        ...restOptions
    } = options;

    const url = buildRequestUrl(path, params);

    const executeRequest = async (): Promise<Response> => {
        const requestHeaders = new Headers(headers);
        const hasJsonBody = body !== undefined && !(body instanceof FormData);

        if (hasJsonBody && !requestHeaders.has('Content-Type')) {
            requestHeaders.set('Content-Type', 'application/json');
        }

        try {
            return await fetch(url, {
                ...restOptions,
                headers: requestHeaders,
                credentials: 'include',
                body: hasJsonBody ? JSON.stringify(body) : (body as BodyInit | undefined),
                signal: buildAbortSignal(userSignal, timeoutMs),
            });
        } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') {
                throw err;
            }
            if (err instanceof DOMException && err.name === 'TimeoutError') {
                throw new ApiError('Request timed out. Please try again.', 408, {
                    cause: err,
                });
            }
            throw new ApiError('Unable to reach the server. Is the API running?', 0, {
                cause: err,
            });
        }
    };

    let response = await executeRequest();

    const shouldAttemptRefresh =
        response.status === 401 &&
        !skipAuthRefresh &&
        !AUTH_ENDPOINTS_NO_RETRY.has(path);

    if (shouldAttemptRefresh) {
        const refreshed = await refreshSession();
        if (refreshed === 'refreshed') {
            response = await executeRequest();
        } else if (refreshed === 'ended') {
            window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
        }
    }

    if (!response.ok) {
        const message = await parseErrorMessage(response);
        throw new ApiError(message, response.status);
    }

    // Handle 204 No Content safely
    if (response.status === 204) {
        return undefined as T;
    }

    return (await response.json()) as T;
}

/** Address of a user's photo. It changes with every upload, so it can be cached for good. */
export function avatarUrl(userId: string, version: string): string {
    return `${API_BASE_URL}/users/${encodeURIComponent(userId)}/avatar/${encodeURIComponent(version)}`;
}

export const authApi = {
    register(input: { name: string; email: string; password: string }) {
        return apiFetch<AuthActionResponse>('/auth/register', {
            method: 'POST',
            body: input,
        });
    },

    login(input: { email: string; password: string }) {
        return apiFetch<AuthActionResponse>('/auth/login', {
            method: 'POST',
            body: input,
        });
    },

    logout() {
        return apiFetch<MessageResponse>('/auth/logout', {
            method: 'POST',
        });
    },

    me(signal?: AbortSignal) {
        return apiFetch<AuthUser>('/auth/me', { signal });
    },

    updateProfile(input: UpdateProfileInput) {
        return apiFetch<AuthUser>('/auth/me', { method: 'PATCH', body: input });
    },

    updateAvatar(photo: Blob) {
        const body = new FormData();
        body.append('file', photo, 'photo.jpg');
        return apiFetch<AuthUser>('/auth/me/avatar', { method: 'PUT', body });
    },

    removeAvatar() {
        return apiFetch<AuthUser>('/auth/me/avatar', { method: 'DELETE' });
    },

    changePassword(input: { currentPassword: string; newPassword: string }) {
        return apiFetch<{ revokedIds: string[] }>('/auth/change-password', {
            method: 'POST',
            body: input,
        });
    },

    listSessions(signal?: AbortSignal) {
        return apiFetch<DeviceSession[]>('/auth/sessions', { signal });
    },

    revokeSessions(input: RevokeSessionsInput) {
        return apiFetch<{ revokedIds: string[]; signedOut: boolean }>(
            '/auth/sessions/revoke',
            { method: 'POST', body: input },
        );
    },
};

export const projectsApi = {
    list(signal?: AbortSignal) {
        return apiFetch<Project[]>('/projects', { signal });
    },

    get(projectId: string, signal?: AbortSignal) {
        return apiFetch<Project>(`/projects/${encodeURIComponent(projectId)}`, {
            signal,
        });
    },

    create(input: CreateProjectInput) {
        return apiFetch<Project>('/projects', {
            method: 'POST',
            body: input,
        });
    },

    update(projectId: string, input: UpdateProjectInput) {
        return apiFetch<Project>(`/projects/${encodeURIComponent(projectId)}`, {
            method: 'PATCH',
            body: input,
        });
    },

    remove(projectId: string) {
        return apiFetch<MessageResponse>(
            `/projects/${encodeURIComponent(projectId)}`,
            { method: 'DELETE' },
        );
    },

    listMembers(projectId: string, signal?: AbortSignal) {
        return apiFetch<ProjectMember[]>(
            `/projects/${encodeURIComponent(projectId)}/members`,
            { signal },
        );
    },

    addMember(projectId: string, input: AddMemberInput) {
        return apiFetch<ProjectMember>(
            `/projects/${encodeURIComponent(projectId)}/members`,
            {
                method: 'POST',
                body: input,
            },
        );
    },

    updateMemberRole(
        projectId: string,
        memberId: string,
        input: UpdateMemberRoleInput,
    ) {
        return apiFetch<ProjectMember>(
            `/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(memberId)}`,
            {
                method: 'PATCH',
                body: input,
            },
        );
    },

    removeMember(projectId: string, memberId: string) {
        return apiFetch<MessageResponse>(
            `/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(memberId)}`,
            { method: 'DELETE' },
        );
    },
};

export const tasksApi = {
    list(projectId: string, filters?: ListTasksFilter, signal?: AbortSignal) {
        return apiFetch<Task[]>(
            `/projects/${encodeURIComponent(projectId)}/tasks`,
            {
                signal,
                params: filters
                    ? {
                        status: filters.status,
                        priority: filters.priority,
                        assigneeId: filters.assigneeId,
                        labelId: filters.labelId,
                        search: filters.search,
                    }
                    : undefined,
            },
        );
    },

    get(projectId: string, taskId: string, signal?: AbortSignal) {
        return apiFetch<Task>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
            { signal },
        );
    },

    create(projectId: string, input: CreateTaskInput) {
        return apiFetch<Task>(
            `/projects/${encodeURIComponent(projectId)}/tasks`,
            {
                method: 'POST',
                body: input,
            },
        );
    },

    update(projectId: string, taskId: string, input: UpdateTaskInput) {
        return apiFetch<Task>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
            {
                method: 'PATCH',
                body: input,
            },
        );
    },

    remove(projectId: string, taskId: string) {
        return apiFetch<MessageResponse>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
            { method: 'DELETE' },
        );
    },
};

export const subtasksApi = {
    create(projectId: string, taskId: string, input: { title: string }) {
        return apiFetch<Subtask>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/subtasks`,
            {
                method: 'POST',
                body: input,
            },
        );
    },

    update(
        projectId: string,
        taskId: string,
        subtaskId: string,
        input: { title?: string; completed?: boolean },
    ) {
        return apiFetch<Subtask>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/subtasks/${encodeURIComponent(subtaskId)}`,
            {
                method: 'PATCH',
                body: input,
            },
        );
    },

    remove(projectId: string, taskId: string, subtaskId: string) {
        return apiFetch<MessageResponse>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/subtasks/${encodeURIComponent(subtaskId)}`,
            { method: 'DELETE' },
        );
    },
};

export async function uploadFileToPresignedUrl(
    uploadUrl: string,
    file: File,
): Promise<void> {
    const response = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
            'Content-Type': file.type,
        },
        body: file,
    });
    if (!response.ok) {
        throw new Error(
            `Failed to upload "${file.name}" (${response.status} ${response.statusText || 'Upload error'}).`,
        );
    }
}

export const commentsApi = {
    list(projectId: string, taskId: string, signal?: AbortSignal) {
        return apiFetch<TaskComment[]>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments`,
            { signal },
        );
    },

    presignAttachment(
        projectId: string,
        taskId: string,
        input: PresignCommentAttachmentInput,
    ) {
        return apiFetch<PresignCommentAttachmentResponse>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments/attachments/presign`,
            {
                method: 'POST',
                body: input,
            },
        );
    },

    create(
        projectId: string,
        taskId: string,
        input: { content?: string; attachments?: CommentAttachmentInput[] },
    ) {
        return apiFetch<TaskComment>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments`,
            {
                method: 'POST',
                body: input,
            },
        );
    },

    update(
        projectId: string,
        taskId: string,
        commentId: string,
        input: { content: string },
    ) {
        return apiFetch<TaskComment>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(commentId)}`,
            {
                method: 'PATCH',
                body: input,
            },
        );
    },

    remove(projectId: string, taskId: string, commentId: string) {
        return apiFetch<MessageResponse>(
            `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(commentId)}`,
            { method: 'DELETE' },
        );
    },
};

export const activitiesApi = {
  list(
    projectId: string,
    taskId: string,
    options?: { skip?: number; take?: number; signal?: AbortSignal },
  ) {
    return apiFetch<TaskActivity[]>(
      `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/activities`,
      {
        signal: options?.signal,
        params: {
          skip: options?.skip !== undefined ? String(options.skip) : undefined,
          take: options?.take !== undefined ? String(options.take) : undefined,
        },
      },
    );
  },
};

export const labelsApi = {
    list(projectId: string, signal?: AbortSignal) {
        return apiFetch<Label[]>(
            `/projects/${encodeURIComponent(projectId)}/labels`,
            { signal },
        );
    },

    create(projectId: string, input: { name: string; color?: string }) {
        return apiFetch<Label>(
            `/projects/${encodeURIComponent(projectId)}/labels`,
            {
                method: 'POST',
                body: input,
            },
        );
    },

    remove(projectId: string, labelId: string) {
        return apiFetch<MessageResponse>(
            `/projects/${encodeURIComponent(projectId)}/labels/${encodeURIComponent(labelId)}`,
            { method: 'DELETE' },
        );
    },
};

export const groupsApi = {
    list(projectId: string, signal?: AbortSignal) {
        return apiFetch<MemberGroup[]>(
            `/projects/${encodeURIComponent(projectId)}/groups`,
            { signal },
        );
    },

    create(projectId: string, input: CreateGroupInput) {
        return apiFetch<MemberGroup>(
            `/projects/${encodeURIComponent(projectId)}/groups`,
            {
                method: 'POST',
                body: input,
            },
        );
    },

    update(projectId: string, groupId: string, input: UpdateGroupInput) {
        return apiFetch<MemberGroup>(
            `/projects/${encodeURIComponent(projectId)}/groups/${encodeURIComponent(groupId)}`,
            {
                method: 'PATCH',
                body: input,
            },
        );
    },

    remove(projectId: string, groupId: string) {
        return apiFetch<MessageResponse>(
            `/projects/${encodeURIComponent(projectId)}/groups/${encodeURIComponent(groupId)}`,
            { method: 'DELETE' },
        );
    },
};

export const notificationsApi = {
    list(signal?: AbortSignal) {
        return apiFetch<NotificationsResponse>('/notifications', { signal });
    },

    markAllRead() {
        return apiFetch<{ updatedCount: number }>('/notifications/read-all', {
            method: 'PATCH',
        });
    },

    markRead(notificationId: string) {
        return apiFetch<NotificationItem>(
            `/notifications/${encodeURIComponent(notificationId)}/read`,
            { method: 'PATCH' },
        );
    },
};

export const chatApi = {
    listConversations(signal?: AbortSignal) {
        return apiFetch<Conversation[]>('/chat/conversations', { signal });
    },

    listContacts(signal?: AbortSignal) {
        return apiFetch<UserSummary[]>('/chat/contacts', { signal });
    },

    openDirect(userId: string) {
        return apiFetch<Conversation>('/chat/direct', {
            method: 'POST',
            body: { userId },
        });
    },

    listParticipants(conversationId: string, signal?: AbortSignal) {
        return apiFetch<UserSummary[]>(
            `/chat/conversations/${encodeURIComponent(conversationId)}/participants`,
            { signal },
        );
    },

    listMessages(conversationId: string, before?: string, signal?: AbortSignal) {
        return apiFetch<{ items: ChatMessage[]; hasMore: boolean }>(
            `/chat/conversations/${encodeURIComponent(conversationId)}/messages`,
            { signal, params: { before } },
        );
    },

    sendMessage(
        conversationId: string,
        input: {
            content: string;
            clientId: string;
            mentionedUserIds: string[];
            attachments: CommentAttachmentInput[];
        },
    ) {
        return apiFetch<ChatMessage>(
            `/chat/conversations/${encodeURIComponent(conversationId)}/messages`,
            { method: 'POST', body: input },
        );
    },

    presignAttachment(
        conversationId: string,
        input: PresignCommentAttachmentInput,
    ) {
        return apiFetch<PresignCommentAttachmentResponse>(
            `/chat/conversations/${encodeURIComponent(conversationId)}/attachments/presign`,
            { method: 'POST', body: input },
        );
    },

    attachmentUrl(attachmentId: string) {
        return apiFetch<{ url: string | null }>(
            `/chat/attachments/${encodeURIComponent(attachmentId)}/url`,
        );
    },

    markRead(conversationId: string, messageId: string) {
        return apiFetch<{ lastReadAt: string; unreadCount: number }>(
            `/chat/conversations/${encodeURIComponent(conversationId)}/read`,
            { method: 'POST', body: { messageId } },
        );
    },

    updateMessage(messageId: string, content: string) {
        return apiFetch<ChatMessage>(
            `/chat/messages/${encodeURIComponent(messageId)}`,
            { method: 'PATCH', body: { content } },
        );
    },

    deleteMessage(messageId: string) {
        return apiFetch<ChatMessage>(
            `/chat/messages/${encodeURIComponent(messageId)}`,
            { method: 'DELETE' },
        );
    },
};

export const dashboardApi = {
    get(signal?: AbortSignal) {
        return apiFetch<DashboardResponse>('/dashboard', { signal });
    },

  listActivity(skip = 0, take = 10, signal?: AbortSignal) {
    return apiFetch<{ items: DashboardResponse['recentActivity']; hasMore: boolean }>(
      '/dashboard/activity',
      {
        signal,
        params: {
          skip: String(skip),
          take: String(take),
        },
      },
    );
  },
};

export const searchApi = {
    query(q: string, signal?: AbortSignal) {
        return apiFetch<SearchResponse>('/search', {
            signal,
            params: q.trim() ? { q: q.trim() } : undefined,
        });
    },
};

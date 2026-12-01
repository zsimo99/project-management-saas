import { Injectable, OnModuleDestroy, type MessageEvent } from '@nestjs/common';
import {
  Subject,
  Observable,
  defer,
  filter,
  interval,
  merge,
  of,
  map,
  takeUntil,
  finalize,
} from 'rxjs';

export type ProjectRealtimeEventType =
  | 'task.created'
  | 'task.updated'
  | 'task.deleted'
  | 'subtask.changed'
  | 'comment.changed'
  | 'label.changed'
  | 'group.changed'
  | 'presence.updated'
  | 'heartbeat';

export interface ProjectViewer {
  id: string;
  name: string;
  email: string;
  avatarVersion?: string | null;
}

interface ViewerEntry extends ProjectViewer {
  count: number;
}

export interface ProjectRealtimeEvent {
  type: ProjectRealtimeEventType;
  projectId: string;
  timestamp: string;
  taskId?: string;
  actorId?: string;
  viewers?: ProjectViewer[];
  payload?: unknown;
}

export type ProjectRealtimeEventInput = Omit<
  ProjectRealtimeEvent,
  'projectId' | 'timestamp'
> & {
  timestamp?: string;
};

export interface UserNotificationEvent {
  type: 'connected' | 'notification.created' | 'heartbeat';
  timestamp: string;
  notification?: unknown;
}

export type UserChatEventType =
  | 'chat.message.created'
  | 'chat.message.updated'
  | 'chat.read'
  | 'chat.inbox.changed';

export interface UserChatEvent {
  type: UserChatEventType;
  conversationId?: string;
  message?: unknown;
  lastReadAt?: string;
  unreadCount?: number;
}

type UserStreamEvent =
  | UserNotificationEvent
  | (UserChatEvent & { timestamp: string });

const HEARTBEAT_INTERVAL_MS = 25_000;

@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly destroy$ = new Subject<void>();
  private readonly endedSessions$ = new Subject<ReadonlySet<string>>();
  private readonly projectSubjects = new Map<
    string,
    Subject<ProjectRealtimeEvent>
  >();
  private readonly projectViewers = new Map<string, Map<string, ViewerEntry>>();
  private readonly userNotificationSubjects = new Map<
    string,
    Subject<UserStreamEvent>
  >();
  private readonly userConnectionCounts = new Map<string, number>();

  onModuleDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();

    for (const subject of this.projectSubjects.values()) {
      subject.complete();
    }
    this.projectSubjects.clear();
    this.projectViewers.clear();

    for (const subject of this.userNotificationSubjects.values()) {
      subject.complete();
    }
    this.userNotificationSubjects.clear();
    this.userConnectionCounts.clear();
  }

  /**
   * Streams project-level real-time task/subtask/comment/label/presence events over SSE.
   */
  streamProjectEvents(
    projectId: string,
    viewer: ProjectViewer,
    sessionId: string,
  ): Observable<MessageEvent> {
    return defer(() => {
      this.addViewer(projectId, viewer);
      const viewers = this.getProjectViewers(projectId);
      const presenceEvent: ProjectRealtimeEvent = {
        type: 'presence.updated',
        projectId,
        timestamp: new Date().toISOString(),
        viewers,
      };

      const subject = this.getOrCreateProjectSubject(projectId);
      // Broadcast updated presence to existing subscribers before subscribing the new client
      subject.next(presenceEvent);

      const heartbeat$ = interval(HEARTBEAT_INTERVAL_MS).pipe(
        takeUntil(this.destroy$),
        map(
          (): ProjectRealtimeEvent => ({
            type: 'heartbeat',
            projectId,
            timestamp: new Date().toISOString(),
          }),
        ),
      );

      return merge(
        of(presenceEvent),
        subject.asObservable(),
        heartbeat$,
      ).pipe(
        takeUntil(this.destroy$),
        takeUntil(this.sessionEnded(sessionId)),
        map((event): MessageEvent => ({ data: event })),
        finalize(() => {
          this.removeViewer(projectId, viewer.id);
        }),
      );
    });
  }

  /**
   * Emits a real-time event to all subscribers currently watching a project.
   */
  emitProjectEvent(projectId: string, event: ProjectRealtimeEventInput): void {
    const subject = this.projectSubjects.get(projectId);
    if (!subject) {
      return;
    }

    subject.next({
      ...event,
      projectId,
      timestamp: event.timestamp ?? new Date().toISOString(),
    });
  }

  /**
   * Streams user-specific live notifications over SSE.
   */
  streamUserNotifications(
    userId: string,
    sessionId: string,
  ): Observable<MessageEvent> {
    return defer(() => {
      this.incrementUserConnection(userId);
      const subject = this.getOrCreateUserSubject(userId);
      const initialEvent: UserNotificationEvent = {
        type: 'connected',
        timestamp: new Date().toISOString(),
      };

      const heartbeat$ = interval(HEARTBEAT_INTERVAL_MS).pipe(
        takeUntil(this.destroy$),
        map(
          (): UserNotificationEvent => ({
            type: 'heartbeat',
            timestamp: new Date().toISOString(),
          }),
        ),
      );

      return merge(
        of(initialEvent),
        subject.asObservable(),
        heartbeat$,
      ).pipe(
        takeUntil(this.destroy$),
        takeUntil(this.sessionEnded(sessionId)),
        map((event): MessageEvent => ({ data: event })),
        finalize(() => {
          this.decrementUserConnection(userId);
        }),
      );
    });
  }

  /**
   * Pushes a created notification payload to a connected user's SSE stream.
   */
  emitUserNotification(userId: string, notification: unknown): void {
    const subject = this.userNotificationSubjects.get(userId);
    if (!subject) {
      return;
    }

    subject.next({
      type: 'notification.created',
      timestamp: new Date().toISOString(),
      notification,
    });
  }

  /**
   * Pushes a chat event to every connected user in the list, over the same
   * per-user stream as notifications (one connection covers all their teams).
   */
  emitChatEvent(userIds: Iterable<string>, event: UserChatEvent): void {
    const timestamp = new Date().toISOString();
    for (const userId of userIds) {
      this.userNotificationSubjects.get(userId)?.next({ ...event, timestamp });
    }
  }

  /** Closes the live connections of signed-out devices. */
  endSessions(sessionIds: string[]): void {
    if (sessionIds.length > 0) {
      this.endedSessions$.next(new Set(sessionIds));
    }
  }

  private sessionEnded(sessionId: string) {
    return this.endedSessions$.pipe(filter((ids) => ids.has(sessionId)));
  }

  private getOrCreateProjectSubject(
    projectId: string,
  ): Subject<ProjectRealtimeEvent> {
    let subject = this.projectSubjects.get(projectId);
    if (!subject) {
      subject = new Subject<ProjectRealtimeEvent>();
      this.projectSubjects.set(projectId, subject);
    }
    return subject;
  }

  private addViewer(projectId: string, viewer: ProjectViewer): void {
    let viewersMap = this.projectViewers.get(projectId);
    if (!viewersMap) {
      viewersMap = new Map<string, ViewerEntry>();
      this.projectViewers.set(projectId, viewersMap);
    }

    const existing = viewersMap.get(viewer.id);
    if (existing) {
      existing.count += 1;
      existing.name = viewer.name;
      existing.email = viewer.email;
      existing.avatarVersion = viewer.avatarVersion;
    } else {
      viewersMap.set(viewer.id, { ...viewer, count: 1 });
    }
  }

  private removeViewer(projectId: string, userId: string): void {
    const viewersMap = this.projectViewers.get(projectId);
    if (!viewersMap) {
      return;
    }

    const existing = viewersMap.get(userId);
    if (!existing) {
      return;
    }

    if (existing.count > 1) {
      existing.count -= 1;
    } else {
      viewersMap.delete(userId);
    }

    const subject = this.projectSubjects.get(projectId);
    if (viewersMap.size === 0) {
      this.projectViewers.delete(projectId);
      if (subject) {
        subject.complete();
        this.projectSubjects.delete(projectId);
      }
      return;
    }

    if (subject) {
      subject.next({
        type: 'presence.updated',
        projectId,
        timestamp: new Date().toISOString(),
        viewers: this.getProjectViewers(projectId),
      });
    }
  }

  private getProjectViewers(projectId: string): ProjectViewer[] {
    const viewersMap = this.projectViewers.get(projectId);
    if (!viewersMap) {
      return [];
    }

    return Array.from(viewersMap.values()).map(({ count: _count, ...viewer }) => viewer);
  }

  private getOrCreateUserSubject(
    userId: string,
  ): Subject<UserStreamEvent> {
    let subject = this.userNotificationSubjects.get(userId);
    if (!subject) {
      subject = new Subject<UserStreamEvent>();
      this.userNotificationSubjects.set(userId, subject);
    }
    return subject;
  }

  private incrementUserConnection(userId: string): void {
    const current = this.userConnectionCounts.get(userId) ?? 0;
    this.userConnectionCounts.set(userId, current + 1);
  }

  private decrementUserConnection(userId: string): void {
    const current = this.userConnectionCounts.get(userId);
    if (!current) {
      return;
    }

    if (current > 1) {
      this.userConnectionCounts.set(userId, current - 1);
      return;
    }

    this.userConnectionCounts.delete(userId);
    const subject = this.userNotificationSubjects.get(userId);
    if (subject) {
      subject.complete();
      this.userNotificationSubjects.delete(userId);
    }
  }
}


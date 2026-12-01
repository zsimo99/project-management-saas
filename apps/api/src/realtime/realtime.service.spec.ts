import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { RealtimeService, type ProjectRealtimeEvent } from './realtime.service.js';
import type { MessageEvent } from '@nestjs/common';

describe('RealtimeService', () => {
  let service: RealtimeService;

  beforeEach(() => {
    service = new RealtimeService();
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('should emit initial presence, broadcast project events, and update presence on disconnect', () => {
    const events1: ProjectRealtimeEvent[] = [];
    const events2: ProjectRealtimeEvent[] = [];

    const sub1 = service
      .streamProjectEvents('proj-1', {
        id: 'user-1',
        name: 'Alice',
        email: 'alice@example.com',
      }, 'session-a')
      .subscribe((msg: MessageEvent) => {
        events1.push(msg.data as ProjectRealtimeEvent);
      });

    expect(events1).toHaveLength(1);
    expect(events1[0]?.type).toBe('presence.updated');
    expect(events1[0]?.viewers).toEqual([
      { id: 'user-1', name: 'Alice', email: 'alice@example.com' },
    ]);

    const sub2 = service
      .streamProjectEvents('proj-1', {
        id: 'user-2',
        name: 'Bob',
        email: 'bob@example.com',
      }, 'session-b')
      .subscribe((msg: MessageEvent) => {
        events2.push(msg.data as ProjectRealtimeEvent);
      });

    // Client 1 receives Bob joining; Client 2 gets initial presence with both viewers
    expect(events1[1]?.type).toBe('presence.updated');
    expect(events1[1]?.viewers).toHaveLength(2);
    expect(events2[0]?.type).toBe('presence.updated');
    expect(events2[0]?.viewers).toHaveLength(2);

    service.emitProjectEvent('proj-1', {
      type: 'task.created',
      taskId: 'task-1',
      actorId: 'user-1',
    });

    expect(events1[2]?.type).toBe('task.created');
    expect(events2[1]?.type).toBe('task.created');

    sub2.unsubscribe();

    expect(events1[3]?.type).toBe('presence.updated');
    expect(events1[3]?.viewers).toEqual([
      { id: 'user-1', name: 'Alice', email: 'alice@example.com' },
    ]);

    sub1.unsubscribe();
  });

  it('should stream and push user notifications and complete streams onModuleDestroy', () => {
    const received: unknown[] = [];
    let completed = false;

    service.streamUserNotifications('user-1', 'session-a').subscribe({
      next: (msg) => received.push(msg.data),
      complete: () => {
        completed = true;
      },
    });

    service.emitUserNotification('user-1', { id: 'notif-1', message: 'Hi' });

    expect(received).toHaveLength(2);
    expect((received[0] as { type: string }).type).toBe('connected');
    expect((received[1] as { type: string; notification: { id: string } })).toMatchObject({
      type: 'notification.created',
      notification: { id: 'notif-1', message: 'Hi' },
    });

    service.onModuleDestroy();
    expect(completed).toBe(true);
  });

  it('closes only the streams of ended sessions, and updates presence', () => {
    const open = new Set(['laptop', 'phone', 'project']);
    const stream = (name: string, sessionId: string) =>
      service.streamUserNotifications('user-1', sessionId).subscribe({
        complete: () => open.delete(name),
      });
    stream('laptop', 'session-a');
    const phone = stream('phone', 'session-b');
    const viewers: number[] = [];
    service
      .streamProjectEvents('p', { id: 'u2', name: 'B', email: 'b@x.co' }, 'session-c')
      .subscribe((msg) =>
        viewers.push((msg.data as ProjectRealtimeEvent).viewers?.length ?? 0),
      );
    service
      .streamProjectEvents('p', { id: 'u1', name: 'A', email: 'a@x.co' }, 'session-a')
      .subscribe({ complete: () => open.delete('project') });

    service.endSessions([]);
    expect(open.size).toBe(3);
    service.endSessions(['session-a']);
    expect([...open]).toEqual(['phone']);
    expect(viewers.at(-1)).toBe(1);
    phone.unsubscribe();
  });
});

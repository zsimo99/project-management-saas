import {
  Controller,
  Get,
  Param,
  Patch,
  Sse,
  UseGuards,
  type MessageEvent,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { NotificationsService } from './notifications.service.js';
import { AuthGuard, type AuthenticatedUser } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { RealtimeService } from '../realtime/realtime.service.js';

@UseGuards(AuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly realtimeService: RealtimeService,
  ) {}

  /**
   * GET /notifications
   * Lists the latest 30 notifications and unread count for the logged-in user.
   */
  @Get()
  findAll(@CurrentUser('id') userId: string) {
    return this.notificationsService.findAllForUser(userId);
  }

  /**
   * PATCH /notifications/read-all
   * Marks all unread notifications for the logged-in user as read.
   */
  @Patch('read-all')
  markAllAsRead(@CurrentUser('id') userId: string) {
    return this.notificationsService.markAllAsRead(userId);
  }

  /**
   * GET /notifications/stream (SSE)
   * Streams live notifications and heartbeats for the logged-in user.
   */
  @Sse('stream')
  stream(@CurrentUser() user: AuthenticatedUser): Observable<MessageEvent> {
    return this.realtimeService.streamUserNotifications(user.id, user.sessionId);
  }

  /**
   * PATCH /notifications/:id/read
   * Marks a single notification owned by the logged-in user as read.
   */
  @Patch(':id/read')
  markAsRead(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.notificationsService.markAsRead(userId, id);
  }
}


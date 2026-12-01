import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { ChatService } from './chat.service.js';
import { ListMessagesQueryDto } from './dto/list-messages-query.dto.js';
import { MarkReadDto } from './dto/mark-read.dto.js';
import { PresignAttachmentDto } from './dto/presign-attachment.dto.js';
import { OpenDirectDto } from './dto/open-direct.dto.js';
import { SendMessageDto } from './dto/send-message.dto.js';
import { UpdateMessageDto } from './dto/update-message.dto.js';

/**
 * Routes are not project-scoped because a conversation can be a project channel,
 * a group channel or a direct message. ChatService authorizes every call.
 */
@UseGuards(AuthGuard)
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  /** GET /chat/conversations: every channel the user can access, across all teams. */
  @Get('conversations')
  listConversations(@CurrentUser('id') userId: string) {
    return this.chatService.listConversations(userId);
  }

  /** GET /chat/contacts: people who share at least one project with the user. */
  @Get('contacts')
  listContacts(@CurrentUser('id') userId: string) {
    return this.chatService.listContacts(userId);
  }

  /** POST /chat/direct: opens (or returns) the direct conversation with a teammate. */
  @Post('direct')
  openDirect(@CurrentUser('id') userId: string, @Body() dto: OpenDirectDto) {
    return this.chatService.openDirect(userId, dto.userId);
  }

  /** GET /chat/conversations/:id/participants */
  @Get('conversations/:id/participants')
  listParticipants(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.chatService.listParticipants(userId, id);
  }

  /** GET /chat/conversations/:id/messages: oldest to newest, paged backwards with `before`. */
  @Get('conversations/:id/messages')
  listMessages(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListMessagesQueryDto,
  ) {
    return this.chatService.listMessages(userId, id, query);
  }

  /** POST /chat/conversations/:id/messages */
  @Post('conversations/:id/messages')
  sendMessage(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatService.sendMessage(userId, id, dto);
  }

  /** POST /chat/conversations/:id/attachments/presign: a short-lived S3 upload URL. */
  @Post('conversations/:id/attachments/presign')
  presignAttachment(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PresignAttachmentDto,
  ) {
    return this.chatService.presignAttachment(userId, id, dto);
  }

  /** GET /chat/attachments/:id/url: a fresh view link, with access checked again. */
  @Get('attachments/:id/url')
  getAttachmentUrl(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.chatService.getAttachmentUrl(userId, id);
  }

  /** POST /chat/conversations/:id/read: marks everything up to a message as read. */
  @HttpCode(HttpStatus.OK)
  @Post('conversations/:id/read')
  markRead(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarkReadDto,
  ) {
    return this.chatService.markRead(userId, id, dto.messageId);
  }

  /** PATCH /chat/messages/:id: author only. */
  @Patch('messages/:id')
  updateMessage(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMessageDto,
  ) {
    return this.chatService.updateMessage(userId, id, dto.content);
  }

  /** DELETE /chat/messages/:id: author, or a project Owner/Admin. */
  @Delete('messages/:id')
  deleteMessage(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.chatService.deleteMessage(userId, id);
  }
}

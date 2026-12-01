import { IsString, MaxLength } from 'class-validator';
import { MAX_MESSAGE_LENGTH } from './send-message.dto.js';

export class UpdateMessageDto {
  @IsString()
  @MaxLength(MAX_MESSAGE_LENGTH)
  content: string;
}

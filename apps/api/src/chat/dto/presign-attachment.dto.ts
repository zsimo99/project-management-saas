import {
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_ATTACHMENT_SIZE_BYTES } from '../../storage/attachment-rules.js';

export class PresignAttachmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fileName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  mimeType: string;

  @IsInt()
  @Min(1)
  @Max(MAX_ATTACHMENT_SIZE_BYTES)
  size: number;
}

export class MessageAttachmentDto extends PresignAttachmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  storageKey: string;
}

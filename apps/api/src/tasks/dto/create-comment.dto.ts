import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_ATTACHMENT_SIZE_BYTES } from './presign-comment-attachment.dto.js';

export class CommentAttachmentInputDto {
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

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  storageKey: string;
}

export class CreateCommentDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  content?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => CommentAttachmentInputDto)
  attachments?: CommentAttachmentInputDto[];
}

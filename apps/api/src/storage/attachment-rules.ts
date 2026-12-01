import { BadRequestException } from '@nestjs/common';
import type { StorageService } from './storage.service.js';

/** Rules shared by task comments and chat messages. */
export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export interface AttachmentInput {
  fileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
}

export function validateAttachmentMeta(mimeType: string, size: number): void {
  if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(mimeType)) {
    throw new BadRequestException(
      `Unsupported attachment MIME type: ${mimeType}`,
    );
  }
  if (size < 1 || size > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new BadRequestException(
      `Attachment size must be between 1 byte and ${MAX_ATTACHMENT_SIZE_BYTES} bytes`,
    );
  }
}

export function toSafeFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

/**
 * Verifies an uploaded file before it is saved: allowed metadata, a key under the
 * expected prefix, and a stored object whose real size and type match.
 */
export async function verifyUploadedAttachment(
  storage: StorageService | undefined,
  attachment: AttachmentInput,
  keyPrefix: string,
): Promise<void> {
  const { fileName, mimeType, size, storageKey } = attachment;
  validateAttachmentMeta(mimeType, size);
  if (!storageKey.startsWith(keyPrefix)) {
    throw new BadRequestException('Invalid attachment storage key');
  }
  if (!storage?.isConfigured()) {
    return;
  }

  const stored = await storage.getObjectMetadata(storageKey);
  if (!stored) {
    throw new BadRequestException(
      `Uploaded attachment not found in storage: ${fileName}`,
    );
  }
  // The declared size was range-checked above, so matching it also enforces the limit.
  if (stored.size !== size) {
    throw new BadRequestException(
      `Uploaded attachment size does not match: ${fileName}`,
    );
  }
  if (stored.contentType !== mimeType) {
    throw new BadRequestException(
      `Uploaded attachment type does not match: ${fileName}`,
    );
  }
}

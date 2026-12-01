/** Attachment rules shared by task comments and chat. The API enforces the same ones. */
export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const FILE_ACCEPT =
  'image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,application/json,application/zip,.docx,.xlsx,.pptx';
export const ALLOWED_MIME_TYPES = new Set([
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

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
}

/** Splits files into those that can be attached and the first reason one was rejected. */
export function checkFiles(
  files: File[],
  alreadyAttached: number,
): { accepted: File[]; error: string | null } {
  const accepted: File[] = [];
  let error: string | null = null;
  for (const file of files) {
    if (alreadyAttached + accepted.length >= MAX_ATTACHMENTS) {
      error ??= `You can attach up to ${MAX_ATTACHMENTS} files.`;
    } else if (!ALLOWED_MIME_TYPES.has(file.type)) {
      error ??= `"${file.name}" is not a supported file type.`;
    } else if (file.size > MAX_ATTACHMENT_BYTES) {
      error ??= `"${file.name}" is larger than ${formatFileSize(MAX_ATTACHMENT_BYTES)}.`;
    } else if (file.size === 0) {
      error ??= `"${file.name}" is empty.`;
    } else {
      accepted.push(file);
    }
  }
  return { accepted, error };
}

/** Whether a presigned S3 link has expired (or will within a minute). */
export function isSignedUrlExpired(url: string): boolean {
  try {
    const params = new URL(url).searchParams;
    const date = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(
      params.get('X-Amz-Date') ?? '',
    );
    if (!date) {
      return false;
    }
    const [year, month, day, hour, minute, second] = date.slice(1).map(Number);
    const signedAt = Date.UTC(year, month - 1, day, hour, minute, second);
    const lifetimeMs = Number(params.get('X-Amz-Expires')) * 1000;
    return Date.now() > signedAt + lifetimeMs - 60_000;
  } catch {
    return false;
  }
}

import { IsByteLength } from 'class-validator';

/** bcrypt ignores everything after 72 bytes, so a longer password would be cut silently. */
export const IsBcryptLength = () =>
  IsByteLength(0, 72, {
    message: 'password must be at most 72 bytes (72 letters, fewer with emoji)',
  });

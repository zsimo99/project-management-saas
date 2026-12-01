import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthGuard, AuthenticatedRequest } from './auth.guard.js';
import type { SessionsRepository } from '../sessions.repository.js';
import { JwtService } from '@nestjs/jwt';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';

describe('AuthGuard', () => {
  let guard: AuthGuard;
  let verifyAsyncMock: ReturnType<typeof vi.fn>;
  let isActive: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    verifyAsyncMock = vi.fn();
    const jwtService = {
      verifyAsync: verifyAsyncMock,
    } as unknown as JwtService;

    isActive = vi.fn().mockResolvedValue(true);
    guard = new AuthGuard(jwtService, {
      isActive,
    } as unknown as SessionsRepository);
  });

  function createMockContext(
    cookies: Record<string, string> = {},
    headers: Record<string, string> = {},
  ) {
    const request = {
      cookies,
      headers,
    } as unknown as AuthenticatedRequest;

    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  }

  it('should throw UnauthorizedException when no token is present', async () => {
    const context = createMockContext();
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
  });

  it('should authenticate successfully with accessToken cookie', async () => {
    const context = createMockContext({ accessToken: 'valid.token.jwt' });
    verifyAsyncMock.mockResolvedValueOnce({
      sub: 'user-id-123',
      email: 'test@example.com',
      sid: 'session-1',
    });

    const result = await guard.canActivate(context);
    expect(result).toBe(true);

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    expect(req.user).toEqual({
      id: 'user-id-123',
      email: 'test@example.com',
      sessionId: 'session-1',
    });
  });

  it('should fallback to Bearer header if cookie is absent', async () => {
    const context = createMockContext({}, { authorization: 'Bearer valid.header.token' });
    verifyAsyncMock.mockResolvedValueOnce({
      sub: 'user-id-456',
      email: 'bearer@example.com',
      sid: 'session-1',
    });

    const result = await guard.canActivate(context);
    expect(result).toBe(true);

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    expect(req.user).toEqual({
      id: 'user-id-456',
      email: 'bearer@example.com',
      sessionId: 'session-1',
    });
  });

  it('should throw UnauthorizedException when token is invalid or expired', async () => {
    const context = createMockContext({ accessToken: 'expired.token.jwt' });
    verifyAsyncMock.mockRejectedValueOnce(new Error('jwt expired'));

    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a valid token once its session has ended', async () => {
    verifyAsyncMock.mockResolvedValue({ sub: 'user-1', email: 'a@b.co', sid: 's1' });
    isActive.mockResolvedValue(false);
    await expect(
      guard.canActivate(createMockContext({ accessToken: 't' })),
    ).rejects.toThrow(UnauthorizedException);
    expect(isActive).toHaveBeenCalledWith('s1', 'user-1');
  });

  it('rejects tokens without a session', async () => {
    verifyAsyncMock.mockResolvedValue({ sub: 'user-1', email: 'a@b.co' });
    await expect(
      guard.canActivate(createMockContext({ accessToken: 't' })),
    ).rejects.toThrow(UnauthorizedException);
    expect(isActive).not.toHaveBeenCalled();
  });

  it('does not report a database failure as signed out', async () => {
    verifyAsyncMock.mockResolvedValue({ sub: 'user-1', email: 'a@b.co', sid: 's1' });
    isActive.mockRejectedValue(new Error('database down'));
    await expect(
      guard.canActivate(createMockContext({ accessToken: 't' })),
    ).rejects.toThrow('database down');
  });
});

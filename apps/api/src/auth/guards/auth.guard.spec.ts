import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthGuard, AuthenticatedRequest } from './auth.guard.js';
import { JwtService } from '@nestjs/jwt';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';

describe('AuthGuard', () => {
  let guard: AuthGuard;
  let verifyAsyncMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    verifyAsyncMock = vi.fn();
    const jwtService = {
      verifyAsync: verifyAsyncMock,
    } as unknown as JwtService;

    guard = new AuthGuard(jwtService);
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
    });

    const result = await guard.canActivate(context);
    expect(result).toBe(true);

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    expect(req.user).toEqual({
      id: 'user-id-123',
      email: 'test@example.com',
    });
  });

  it('should fallback to Bearer header if cookie is absent', async () => {
    const context = createMockContext({}, { authorization: 'Bearer valid.header.token' });
    verifyAsyncMock.mockResolvedValueOnce({
      sub: 'user-id-456',
      email: 'bearer@example.com',
    });

    const result = await guard.canActivate(context);
    expect(result).toBe(true);

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    expect(req.user).toEqual({
      id: 'user-id-456',
      email: 'bearer@example.com',
    });
  });

  it('should throw UnauthorizedException when token is invalid or expired', async () => {
    const context = createMockContext({ accessToken: 'expired.token.jwt' });
    verifyAsyncMock.mockRejectedValueOnce(new Error('jwt expired'));

    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
  });
});

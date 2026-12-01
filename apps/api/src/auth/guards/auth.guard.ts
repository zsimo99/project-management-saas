import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { SessionsRepository } from '../sessions.repository.js';

/**
 * Shape of the user payload attached to the request after successful JWT verification.
 */
export interface AuthenticatedUser {
  id: string;
  email: string;
  sessionId: string;
}

/**
 * Extends the Express Request type so TypeScript knows `request.user` exists.
 */
export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}

/**
 * AuthGuard implements `CanActivate`.
 * In NestJS, a Guard acts as a "bouncer" that runs BEFORE the controller method.
 * If `canActivate()` returns `true`, the request is allowed through.
 * If it returns `false` or throws an error, the request is blocked with 401 Unauthorized.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly sessionsRepository: SessionsRepository,
  ) { }

  /**
   * Main guard method called automatically by NestJS on every request to a protected route.
   *
   * @param context - ExecutionContext: Holds details about the current request execution.
   *                  It allows NestJS to handle HTTP, WebSockets, or Microservices uniformly.
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // 1. Tell NestJS we are in an HTTP environment and grab the underlying Express Request (req) object
    const request = context.switchToHttp().getRequest<Request>();

    // 2. Extract the JWT token from the request (checks HttpOnly cookie, then Authorization header)
    const token = this.extractTokenFromRequest(request);

    // If no token was sent, immediately block the request
    if (!token) {
      throw new UnauthorizedException('Authentication token missing');
    }

    let payload: { sub: string; email: string; sid?: string };
    try {
      // 3. Verify the token signature and expiration date using our secret
      payload = await this.jwtService.verifyAsync(token, {
        secret: process.env.JWT_ACCESS_SECRET,
      });
    } catch {
      // Thrown if the token is expired, has an invalid signature, or was tampered with
      throw new UnauthorizedException('Invalid or expired authentication token');
    }

    // 4. Check that the device is still signed in, so logging it out takes effect at once
    //    instead of when the token expires. Costs one primary-key lookup per request.
    if (
      !payload.sid ||
      !(await this.sessionsRepository.isActive(payload.sid, payload.sub))
    ) {
      throw new UnauthorizedException('Session ended');
    }

    // 5. Attach the decoded user data to the request object.
    //    This makes the user available to all downstream controllers and the @CurrentUser() decorator.
    (request as unknown as AuthenticatedRequest).user = {
      id: payload.sub,
      email: payload.email,
      sessionId: payload.sid,
    };

    // 6. Return true -> Allow the request to proceed to the controller handler!
    return true;
  }

  /**
   * Helper method to look for the JWT in two places:
   * 1. HttpOnly cookie named `accessToken` (sent automatically by web browsers).
   * 2. `Authorization: Bearer <token>` header (used by mobile apps, Postman, or third-party API clients).
   */
  private extractTokenFromRequest(request: Request): string | undefined {
    // 1. Check HttpOnly cookie first
    if (request.cookies?.accessToken) {
      return request.cookies.accessToken;
    }

    // 2. Fallback to Authorization: Bearer <token> header
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}

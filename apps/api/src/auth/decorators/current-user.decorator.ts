import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser } from '../guards/auth.guard.js';

/**
 * @CurrentUser() is a custom parameter decorator.
 *
 * It extracts the authenticated user that was attached to `req.user` earlier by `AuthGuard`.
 *
 * Usage examples in a controller:
 *
 * 1. Get the entire user object:
 *    @Get('profile')
 *    getProfile(@CurrentUser() user: AuthenticatedUser) {
 *      // user is { id: '...', email: '...' }
 *    }
 *
 * 2. Get a single property (e.g. just the 'id'):
 *    @Get('me')
 *    getMe(@CurrentUser('id') userId: string) {
 *      // userId is '...'
 *    }
 */
export const CurrentUser = createParamDecorator(
  (data: keyof AuthenticatedUser | undefined, ctx: ExecutionContext) => {
    // 1. Grab the Express Request object from the execution context
    const request = ctx.switchToHttp().getRequest();

    // 2. Read the user that AuthGuard attached to the request
    const user: AuthenticatedUser | undefined = request.user;

    // 3. If there is no user attached (e.g. endpoint wasn't guarded), return null
    if (!user) {
      return null;
    }

    // 4. If a specific property was requested (like @CurrentUser('id')), return just that property.
    //    Otherwise, return the whole user object ({ id, email }).
    return data ? user[data] : user;
  },
);

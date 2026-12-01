import {
    BadRequestException,
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Patch,
    Post,
    Put,
    Req,
    Res,
    UnauthorizedException,
    UploadedFile,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { AvatarsService, MAX_AVATAR_BYTES } from '../users/avatars.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { AuthService } from './auth.service.js';
import { SessionsService } from './sessions.service.js';
import { getClientInfo } from './client-info.js';
import { RevokeSessionsDto } from './dto/revoke-sessions.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { AuthGuard, type AuthenticatedUser } from './guards/auth.guard.js';
import { CurrentUser } from './decorators/current-user.decorator.js';

const ACCESS_TOKEN_COOKIE = 'accessToken';
const REFRESH_TOKEN_COOKIE = 'refreshToken';

// Covers /auth/refresh and /auth/logout, so logging out can revoke the session
const REFRESH_TOKEN_PATH = '/auth';
// Older cookies were limited to this path and would win over the current one
const LEGACY_REFRESH_TOKEN_PATH = '/auth/refresh';

const ACCESS_TOKEN_MAX_AGE = 15 * 60 * 1000; // 15 minutes
const REFRESH_TOKEN_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days

@Controller('auth')
export class AuthController {
    constructor(
        private readonly authService: AuthService,
        private readonly sessionsService: SessionsService,
        private readonly avatarsService: AvatarsService,
    ) { }

    private setAuthCookies(res: Response, accessToken: string, refreshToken?: string) {
        const isProduction = process.env.NODE_ENV === 'production';

        res.cookie(ACCESS_TOKEN_COOKIE, accessToken, {
            httpOnly: true,
            sameSite: 'lax',
            secure: isProduction,
            maxAge: ACCESS_TOKEN_MAX_AGE,
            path: '/',
        });

        if (!refreshToken) {
            return;
        }

        this.clearRefreshCookie(res, LEGACY_REFRESH_TOKEN_PATH);
        res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
            httpOnly: true,
            sameSite: 'lax',
            secure: isProduction,
            maxAge: REFRESH_TOKEN_MAX_AGE,
            path: REFRESH_TOKEN_PATH,
        });
    }

    private clearAuthCookies(res: Response) {
        const isProduction = process.env.NODE_ENV === 'production';

        res.clearCookie(ACCESS_TOKEN_COOKIE, {
            httpOnly: true,
            sameSite: 'lax',
            secure: isProduction,
            path: '/',
        });

        this.clearRefreshCookie(res, LEGACY_REFRESH_TOKEN_PATH);
        this.clearRefreshCookie(res, REFRESH_TOKEN_PATH);
    }

    private clearRefreshCookie(res: Response, path: string) {
        res.clearCookie(REFRESH_TOKEN_COOKIE, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path,
        });
    }

    @Post('register')
    async register(
        @Body() dto: RegisterDto,
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response,
    ) {
        const result = await this.authService.register(dto, getClientInfo(req));
        this.setAuthCookies(res, result.accessToken, result.refreshToken);

        return {
            message: 'Registered successfully',
            user: result.user,
        };
    }

    @HttpCode(HttpStatus.OK)
    @Post('login')
    async login(
        @Body() dto: LoginDto,
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response,
    ) {
        const result = await this.authService.login(dto, getClientInfo(req));
        this.setAuthCookies(res, result.accessToken, result.refreshToken);

        return {
            message: 'Logged in successfully',
            user: result.user,
        };
    }

    @HttpCode(HttpStatus.OK)
    @Post('refresh')
    async refresh(
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response,
    ) {
        const refreshToken =
            req.cookies?.[REFRESH_TOKEN_COOKIE] || req.body?.refreshToken;

        if (!refreshToken) {
            throw new UnauthorizedException('Refresh token not found');
        }

        const tokens = await this.authService.refreshTokens(
            refreshToken,
            getClientInfo(req),
        );
        this.setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

        return { message: 'Tokens refreshed successfully' };
    }

    @HttpCode(HttpStatus.OK)
    @Post('logout')
    async logout(
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response,
    ) {
        const refreshToken =
            req.cookies?.[REFRESH_TOKEN_COOKIE] || req.body?.refreshToken;

        if (refreshToken) {
            await this.authService.logoutByRefreshToken(refreshToken);
        }

        this.clearAuthCookies(res);

        return { message: 'Logged out successfully' };
    }

    /**
     * GET /auth/me
     *
     * Returns the profile of the currently logged-in user.
     *
     * 1. @UseGuards(AuthGuard):
     *    Tells NestJS: "Run AuthGuard before this function."
     *    - If the user has a valid accessToken cookie, the guard lets them in and attaches the user to `req.user`.
     *    - If there is no token or it's invalid/expired, the guard stops here and returns a 401 Unauthorized.
     *
     * 2. @Get('me'):
     *    Registers this route as a GET request at `/auth/me`.
     *
     * 3. @CurrentUser('id') userId: string:
     *    Our custom decorator! It pulls `req.user.id` (which AuthGuard attached)
     *    and injects it directly into the `userId` parameter.
     *
     * 4. getMe(userId):
     *    Calls AuthService to fetch the user's data from PostgreSQL (excluding passwords/hashes).
     */
    @UseGuards(AuthGuard)
    @Get('me')
    getMe(@CurrentUser('id') userId: string) {
        return this.authService.getMe(userId);
    }

    /** PATCH /auth/me: updates the logged-in user's own profile. */
    @UseGuards(AuthGuard)
    @Patch('me')
    updateMe(@CurrentUser('id') userId: string, @Body() dto: UpdateProfileDto) {
        return this.authService.updateProfile(userId, dto);
    }

    /** PUT /auth/me/avatar: replaces the photo (multipart field `file`, JPEG, up to 512 KB). */
    @UseGuards(AuthGuard)
    @UseInterceptors(
        FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_BYTES, files: 1 } }),
    )
    @Put('me/avatar')
    updateAvatar(
        @CurrentUser('id') userId: string,
        @UploadedFile() file?: { buffer: Buffer },
    ) {
        if (!file) {
            throw new BadRequestException('Choose a photo to upload');
        }
        return this.avatarsService.save(userId, file.buffer);
    }

    @UseGuards(AuthGuard)
    @Delete('me/avatar')
    removeAvatar(@CurrentUser('id') userId: string) {
        return this.avatarsService.remove(userId);
    }

    /** POST /auth/change-password: also logs out every other device. */
    @UseGuards(AuthGuard)
    @HttpCode(HttpStatus.OK)
    @Post('change-password')
    changePassword(
        @CurrentUser() user: AuthenticatedUser,
        @Body() dto: ChangePasswordDto,
    ) {
        return this.authService.changePassword(user.id, user.sessionId, dto);
    }

    /** GET /auth/sessions: devices currently signed in to this account. */
    @UseGuards(AuthGuard)
    @Get('sessions')
    listSessions(@CurrentUser() user: AuthenticatedUser) {
        return this.sessionsService.list(user.id, user.sessionId);
    }

    /** POST /auth/sessions/revoke: logs out selected, all other, or all devices. */
    @UseGuards(AuthGuard)
    @HttpCode(HttpStatus.OK)
    @Post('sessions/revoke')
    async revokeSessions(
        @CurrentUser() user: AuthenticatedUser,
        @Body() dto: RevokeSessionsDto,
        @Res({ passthrough: true }) res: Response,
    ) {
        const revokedIds = await this.sessionsService.revoke(
            user.id,
            dto.scope === 'all'
                ? 'all'
                : dto.scope === 'others'
                    ? { except: user.sessionId }
                    : { ids: dto.sessionIds ?? [] },
        );
        const signedOut = revokedIds.includes(user.sessionId);
        if (signedOut) {
            this.clearAuthCookies(res);
        }
        return { revokedIds, signedOut };
    }
}

import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Post,
    Req,
    Res,
    UnauthorizedException,
    UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { AuthService } from './auth.service.js';
import { AuthGuard } from './guards/auth.guard.js';
import { CurrentUser } from './decorators/current-user.decorator.js';

const ACCESS_TOKEN_COOKIE = 'accessToken';
const REFRESH_TOKEN_COOKIE = 'refreshToken';

const ACCESS_TOKEN_MAX_AGE = 15 * 60 * 1000; // 15 minutes
const REFRESH_TOKEN_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days

@Controller('auth')
export class AuthController {
    constructor(private readonly authService: AuthService) { }

    private setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
        const isProduction = process.env.NODE_ENV === 'production';

        res.cookie(ACCESS_TOKEN_COOKIE, accessToken, {
            httpOnly: true,
            sameSite: 'lax',
            secure: isProduction,
            maxAge: ACCESS_TOKEN_MAX_AGE,
            path: '/',
        });

        res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
            httpOnly: true,
            sameSite: 'lax',
            secure: isProduction,
            maxAge: REFRESH_TOKEN_MAX_AGE,
            path: '/auth/refresh',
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

        res.clearCookie(REFRESH_TOKEN_COOKIE, {
            httpOnly: true,
            sameSite: 'lax',
            secure: isProduction,
            path: '/auth/refresh',
        });
    }

    @Post('register')
    async register(
        @Body() dto: RegisterDto,
        @Res({ passthrough: true }) res: Response,
    ) {
        const result = await this.authService.register(dto);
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
        @Res({ passthrough: true }) res: Response,
    ) {
        const result = await this.authService.login(dto);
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

        const tokens = await this.authService.refreshTokens(refreshToken);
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
}

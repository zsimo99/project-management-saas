import { createHash, randomUUID } from 'node:crypto';
import {
    BadRequestException,
    ConflictException,
    Injectable,
    Logger,
    UnauthorizedException,
} from '@nestjs/common';
import { UsersRepository } from '../users/users.repository.js';
import { RegisterDto } from './dto/register.dto.js';
import bcrypt from 'bcrypt';
import { LoginDto } from './dto/login.dto.js';
import { JwtService } from '@nestjs/jwt';
import { RateLimiterService } from '../rate-limit/rate-limiter.service.js';
import { loginLimits, passwordChangeLimits, registerLimits } from './auth-limits.js';
import type { ClientInfo } from './client-info.js';
import type { ChangePasswordDto } from './dto/change-password.dto.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import { SessionsRepository } from './sessions.repository.js';
import { SessionsService } from './sessions.service.js';

interface RefreshTokenPayload {
    sub: string;
    sid: string;
    jti: string;
    exp: number;
}

/** How long a just-replaced token may still be presented by another tab. */
const ROTATION_GRACE_MS = 10_000;

const PASSWORD_ROUNDS = 12;

// Compared when the email is unknown, so the answer takes as long as for a real account
const UNKNOWN_USER_HASH = bcrypt.hashSync(randomUUID(), PASSWORD_ROUNDS);

/**
 * SHA-256, not bcrypt: bcrypt ignores everything after 72 bytes, and all tokens of one
 * user start with the same bytes. A slow hash is only needed for guessable secrets.
 */
export function hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
    constructor(
        private readonly usersRepository: UsersRepository,
        private readonly sessionsRepository: SessionsRepository,
        private readonly sessionsService: SessionsService,
        private readonly rateLimiter: RateLimiterService,
        private readonly jwtService: JwtService,
    ) { }

    private readonly logger = new Logger(AuthService.name);

    private async signAccessToken(userId: string, email: string, sessionId: string) {
        return this.jwtService.signAsync(
            { sub: userId, email, sid: sessionId },
            {
                secret: process.env.JWT_ACCESS_SECRET,
                expiresIn: (process.env.JWT_ACCESS_EXPIRES_IN) as any,
            },
        );
    }

    /** The random `jti` keeps tokens unique even when issued in the same second. */
    private async signRefreshToken(userId: string, sessionId: string) {
        const token = await this.jwtService.signAsync(
            { sub: userId, sid: sessionId, jti: randomUUID() },
            {
                secret: process.env.JWT_REFRESH_SECRET,
                expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN) as any,
            },
        );
        const { exp } = this.jwtService.decode<RefreshTokenPayload>(token);
        return { token, expiresAt: new Date(exp * 1000) };
    }

    private async verifyRefreshToken(token: string): Promise<RefreshTokenPayload> {
        let payload: RefreshTokenPayload;
        try {
            payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(token, {
                secret: process.env.JWT_REFRESH_SECRET,
            });
        } catch {
            throw new UnauthorizedException('Invalid or expired refresh token');
        }
        // Tokens issued before sessions existed carry no session id
        if (!payload.sid) {
            throw new UnauthorizedException('Invalid or expired refresh token');
        }
        return payload;
    }

    private async startSession(userId: string, email: string, client: ClientInfo) {
        const sessionId = randomUUID();
        const [accessToken, refresh] = await Promise.all([
            this.signAccessToken(userId, email, sessionId),
            this.signRefreshToken(userId, sessionId),
        ]);

        await this.sessionsRepository.deleteExpired(userId);
        await this.sessionsRepository.create({
            id: sessionId,
            userId,
            tokenHash: hashToken(refresh.token),
            expiresAt: refresh.expiresAt,
            client,
        });

        return { sessionId, accessToken, refreshToken: refresh.token };
    }

    async register(dto: RegisterDto, client: ClientInfo) {
        this.rateLimiter.hit(registerLimits(client.ipAddress));
        const email = dto.email.trim().toLowerCase();

        const existingUser = await this.usersRepository.findByEmail(email);

        if (existingUser) {
            throw new ConflictException('Email already registered');
        }

        const passwordHash = await bcrypt.hash(dto.password, PASSWORD_ROUNDS);

        const user = await this.usersRepository.create({
            name: dto.name,
            email,
            passwordHash,
        });

        const tokens = await this.startSession(user.id, user.email, client);

        return {
            user,
            ...tokens,
        };
    }

    async login(dto: LoginDto, client: ClientInfo) {
        const email = dto.email.trim().toLowerCase();

        const limits = loginLimits(email, client.ipAddress);
        this.rateLimiter.hit(limits.all);

        const user = await this.usersRepository.findByEmail(email);
        const isPasswordValid = await bcrypt.compare(
            dto.password,
            user?.passwordHash ?? UNKNOWN_USER_HASH,
        );

        if (!user || !isPasswordValid) {
            throw new UnauthorizedException('Invalid credentials');
        }

        this.rateLimiter.release(limits.all);
        this.rateLimiter.reset(limits.pair.key);

        const tokens = await this.startSession(user.id, user.email, client);

        // The password may have been changed while this sign-in was being checked
        const latest = await this.usersRepository.findById(user.id);
        if (latest?.passwordHash !== user.passwordHash) {
            await this.sessionsService.revoke(user.id, { ids: [tokens.sessionId] });
            throw new UnauthorizedException('Invalid credentials');
        }

        return {
            user: {
                id: user.id,
                email: user.email,
                name: user.name,
                jobTitle: user.jobTitle,
                bio: user.bio,
                avatarVersion: user.avatarVersion,
            },
            ...tokens,
        };
    }

    /**
     * Exchanges a refresh token for a new pair. `refreshToken` is absent when another
     * request rotated the same token moments ago: that response already carries the new one.
     */
    async refreshTokens(
        refreshToken: string,
        client: ClientInfo,
    ): Promise<{ accessToken: string; refreshToken?: string }> {
        const { sub, sid } = await this.verifyRefreshToken(refreshToken);

        const user = await this.usersRepository.findSafeById(sub);
        if (!user) {
            throw new UnauthorizedException('Access denied');
        }

        const currentHash = hashToken(refreshToken);
        const next = await this.signRefreshToken(user.id, sid);
        const rotated = await this.sessionsRepository.rotate({
            id: sid,
            userId: user.id,
            currentHash,
            nextHash: hashToken(next.token),
            expiresAt: next.expiresAt,
            client,
        });

        if (rotated) {
            return {
                accessToken: await this.signAccessToken(user.id, user.email, sid),
                refreshToken: next.token,
            };
        }

        const session = await this.sessionsRepository.findById(sid);
        if (
            !session ||
            session.userId !== user.id ||
            session.expiresAt.getTime() <= Date.now()
        ) {
            throw new UnauthorizedException('Access denied');
        }

        const justRotated =
            session.previousTokenHash === currentHash &&
            session.rotatedAt !== null &&
            Date.now() - session.rotatedAt.getTime() < ROTATION_GRACE_MS;
        if (justRotated) {
            return { accessToken: await this.signAccessToken(user.id, user.email, sid) };
        }

        // Genuine but already replaced: either side may hold the stolen copy, so end the session
        this.logger.warn(`Refresh token reuse detected, session ${sid} revoked`);
        await this.sessionsService.revoke(user.id, { ids: [sid] });
        throw new UnauthorizedException('Access denied');
    }

    async logoutByRefreshToken(refreshToken: string) {
        let payload: RefreshTokenPayload;
        try {
            payload = await this.verifyRefreshToken(refreshToken);
        } catch {
            return; // Nothing to revoke; the cookies are still cleared
        }
        await this.sessionsService.revoke(payload.sub, { ids: [payload.sid] });
    }

    async getMe(userId: string) {
        const user = await this.usersRepository.findSafeById(userId);

        if (!user) {
            throw new UnauthorizedException('User not found');
        }

        return user;
    }

    async updateProfile(userId: string, dto: UpdateProfileDto) {
        return this.usersRepository.updateProfile(userId, {
            name: dto.name,
            jobTitle: dto.jobTitle === '' ? null : dto.jobTitle,
            bio: dto.bio === '' ? null : dto.bio,
        });
    }

    /** Keeps this device signed in and logs out all others, in case one knew the old password. */
    async changePassword(
        userId: string,
        sessionId: string,
        dto: ChangePasswordDto,
    ) {
        const limits = passwordChangeLimits(userId);
        this.rateLimiter.hit(limits);

        const user = await this.usersRepository.findById(userId);
        if (!user) {
            throw new UnauthorizedException('User not found');
        }
        // Not 401: the caller is signed in, and clients answer 401 by refreshing the session
        if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
            throw new BadRequestException('Current password is incorrect');
        }
        this.rateLimiter.release(limits);
        if (dto.newPassword === dto.currentPassword) {
            throw new BadRequestException(
                'New password must be different from the current one',
            );
        }

        await this.usersRepository.updatePasswordHash(
            userId,
            await bcrypt.hash(dto.newPassword, PASSWORD_ROUNDS),
        );
        const revokedIds = await this.sessionsService.revoke(userId, {
            except: sessionId,
        });
        return { revokedIds };
    }
}

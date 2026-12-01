import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ClientInfo } from './client-info.js';

@Injectable()
export class SessionsRepository {
    constructor(private readonly prisma: PrismaService) { }

    async create(data: {
        id: string;
        userId: string;
        tokenHash: string;
        expiresAt: Date;
        client: ClientInfo;
    }) {
        const { client, ...session } = data;
        return this.prisma.session.create({ data: { ...session, ...client } });
    }

    async isActive(id: string, userId: string): Promise<boolean> {
        const session = await this.prisma.session.findUnique({
            where: { id, userId, expiresAt: { gt: new Date() } },
            select: { id: true },
        });
        return session !== null;
    }

    async findActive(userId: string) {
        return this.prisma.session.findMany({
            where: { userId, expiresAt: { gt: new Date() } },
            omit: { tokenHash: true, previousTokenHash: true },
            orderBy: { lastUsedAt: 'desc' },
        });
    }

    async findById(id: string) {
        return this.prisma.session.findUnique({ where: { id } });
    }

    /**
     * Swaps the token in one statement, so of two requests presenting the same token
     * only one can win. Returns false when `currentHash` is no longer the active token.
     */
    async rotate(params: {
        id: string;
        userId: string;
        currentHash: string;
        nextHash: string;
        expiresAt: Date;
        client: ClientInfo;
    }): Promise<boolean> {
        const now = new Date();
        const { count } = await this.prisma.session.updateMany({
            where: {
                id: params.id,
                userId: params.userId,
                tokenHash: params.currentHash,
                expiresAt: { gt: now },
            },
            data: {
                tokenHash: params.nextHash,
                previousTokenHash: params.currentHash,
                rotatedAt: now,
                lastUsedAt: now,
                ...params.client,
                expiresAt: params.expiresAt,
            },
        });
        return count === 1;
    }

    /** Deletes the user's matching sessions and returns their ids. */
    async deleteMany(
        userId: string,
        target: { ids: string[] } | { except: string } | 'all',
    ): Promise<string[]> {
        const id =
            target === 'all'
                ? undefined
                : 'ids' in target
                    ? { in: target.ids }
                    : { not: target.except };
        const deleted = await this.prisma.session.findMany({
            where: { userId, id },
            select: { id: true },
        });
        const ids = deleted.map((session) => session.id);
        await this.prisma.session.deleteMany({ where: { id: { in: ids } } });
        return ids;
    }

    async deleteExpired(userId: string) {
        await this.prisma.session.deleteMany({
            where: { userId, expiresAt: { lte: new Date() } },
        });
    }
}

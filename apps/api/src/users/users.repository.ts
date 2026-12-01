import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';

@Injectable()
export class UsersRepository {
    constructor(private readonly prisma: PrismaService) { }

    async findByEmail(email: string) {
        return this.prisma.user.findUnique({
            where: { email },
        });
    }

    async findById(id: string) {
        return this.prisma.user.findUnique({
            where: { id },
        });
    }

    async findSafeById(id: string) {
        return this.prisma.user.findUnique({
            where: { id },
            select: {
                id: true,
                name: true,
                email: true,
                jobTitle: true,
                bio: true,
                avatarVersion: true,
                createdAt: true,
                updatedAt: true,
            },
        });
    }

    async updateProfile(
        id: string,
        data: {
            name?: string;
            jobTitle?: string | null;
            bio?: string | null;
            avatarVersion?: string | null;
        },
    ) {
        return this.prisma.user.update({
            where: { id },
            data,
            select: {
                id: true,
                name: true,
                email: true,
                jobTitle: true,
                bio: true,
                avatarVersion: true,
                createdAt: true,
                updatedAt: true,
            },
        });
    }

    async updatePasswordHash(id: string, passwordHash: string) {
        await this.prisma.user.update({ where: { id }, data: { passwordHash } });
    }

    async create(data: Prisma.UserCreateInput) {
        return this.prisma.user.create({
            data,
            select: {
                id: true,
                name: true,
                email: true,
                createdAt: true,
            },
        });
    }
}
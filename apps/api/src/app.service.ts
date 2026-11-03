import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service.js';

@Injectable()
export class AppService {
  constructor(private readonly prisma: PrismaService) { }

  async getHello() {
    const result = await this.prisma.$queryRaw<
      { now: Date }[]
    >`SELECT NOW() AS now`;

    return {
      message: 'Database connected',
      databaseTime: result[0].now,
    };
  }
}
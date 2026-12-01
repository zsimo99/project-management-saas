import { Module } from '@nestjs/common';
import { AvatarsController } from './avatars.controller.js';
import { AvatarsService } from './avatars.service.js';
import { UsersRepository } from './users.repository.js';

@Module({
    controllers: [AvatarsController],
    providers: [UsersRepository, AvatarsService],
    exports: [UsersRepository, AvatarsService]
})
export class UsersModule { }

import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { RateLimiterService } from '../rate-limit/rate-limiter.service.js';
import { TooManyAttemptsFilter } from '../rate-limit/too-many-attempts.exception.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { GeoLocationService } from './geo-location.service.js';
import { SessionsService } from './sessions.service.js';
import { SessionsRepository } from './sessions.repository.js';
import { UsersModule } from '../users/users.module.js';
import { JwtModule } from '@nestjs/jwt';
import { AuthGuard } from './guards/auth.guard.js';

@Module({
  imports: [
    UsersModule,
    JwtModule.register({
      // secret: process.env.JWT_ACCESS_SECRET,
      // signOptions: { expiresIn: '15m' },
    }),
  ],
  controllers: [AuthController],
  providers: [
    { provide: APP_FILTER, useClass: TooManyAttemptsFilter },
    RateLimiterService,
    AuthService, SessionsRepository, SessionsService, GeoLocationService, AuthGuard],
  // The guard is created in each module that uses it, with these dependencies
  exports: [AuthGuard, SessionsRepository, JwtModule],
})
export class AuthModule { }

import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { SessionsRepository } from './sessions.repository.js';
import { AvatarsService } from '../users/avatars.service.js';
import { SessionsService } from './sessions.service.js';
import { AuthGuard } from './guards/auth.guard.js';
import { JwtService } from '@nestjs/jwt';

describe('AuthController', () => {
  let controller: AuthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            register: vi.fn(),
            login: vi.fn(),
            refreshTokens: vi.fn(),
            logout: vi.fn(),
            getMe: vi.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            verifyAsync: vi.fn(),
            signAsync: vi.fn(),
          },
        },
        AuthGuard,
        { provide: SessionsService, useValue: {} },
        { provide: AvatarsService, useValue: {} },
        { provide: SessionsRepository, useValue: {} },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});

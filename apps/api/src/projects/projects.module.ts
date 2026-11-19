import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';
import { ProjectsRepository } from './projects.repository.js';
import { AuthModule } from '../auth/auth.module.js';
import { UsersModule } from '../users/users.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProjectPermissionsGuard } from './guards/project-permissions.guard.js';

@Module({
  imports: [AuthModule, UsersModule, NotificationsModule],
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectsRepository, ProjectPermissionsGuard],
  exports: [ProjectsService, ProjectsRepository, ProjectPermissionsGuard],
})
export class ProjectsModule { }

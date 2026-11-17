import { IsEnum } from 'class-validator';
import { ProjectRole } from '../../generated/prisma/client.js';

export class UpdateMemberRoleDto {
  @IsEnum(ProjectRole)
  role: ProjectRole;
}


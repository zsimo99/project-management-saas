import { IsEmail, IsEnum, IsOptional } from 'class-validator';
import { ProjectRole } from '../../generated/prisma/client.js';

export class AddMemberDto {
  @IsEmail()
  email: string;

  @IsEnum(ProjectRole)
  @IsOptional()
  role?: ProjectRole;
}


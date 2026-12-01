import { IsNotEmpty, IsString, MinLength } from 'class-validator';
import { IsBcryptLength } from './is-bcrypt-length.js';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @IsString()
  @MinLength(8)
  @IsBcryptLength()
  newPassword: string;
}

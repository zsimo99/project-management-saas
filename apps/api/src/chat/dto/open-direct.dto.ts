import { IsUUID } from 'class-validator';

export class OpenDirectDto {
  @IsUUID()
  userId: string;
}

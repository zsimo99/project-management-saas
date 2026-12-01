import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Only the fields sent are changed; an empty text clears an optional field. */
export class UpdateProfileDto {
  // Null is not allowed here, unlike the optional fields below
  @Transform(({ value }: { value: unknown }) =>
    value === null ? '' : trim({ value }),
  )
  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(80)
  name?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  jobTitle?: string | null;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  bio?: string | null;
}

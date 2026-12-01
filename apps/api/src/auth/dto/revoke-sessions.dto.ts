import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsUUID,
  ValidateIf,
} from 'class-validator';

export const REVOKE_SCOPES = ['selected', 'others', 'all'] as const;

export class RevokeSessionsDto {
  @IsIn(REVOKE_SCOPES)
  scope: (typeof REVOKE_SCOPES)[number];

  /** Required for `selected`, ignored otherwise. */
  @ValidateIf((dto: RevokeSessionsDto) => dto.scope === 'selected')
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  sessionIds?: string[];
}

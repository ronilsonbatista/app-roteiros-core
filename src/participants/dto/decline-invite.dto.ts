import { IsOptional, IsString, ValidateIf } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class DeclineInviteDto {
  @ApiPropertyOptional()
  @ValidateIf((dto: DeclineInviteDto) => !dto.tripId && !dto.participantId)
  @IsString()
  inviteToken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tripId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  participantId?: string;
}

import { IsOptional, IsString, ValidateIf } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class AcceptInviteDto {
  @ApiPropertyOptional()
  @ValidateIf((dto: AcceptInviteDto) => !dto.tripId && !dto.participantId)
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

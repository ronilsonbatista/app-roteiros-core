import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ParticipantRole } from '@prisma/client';
import { TripSummaryResponseDto } from '../../trips/dto/trip-responses.dto';

export class InviteParticipantResponseDto {
  @ApiProperty({ example: 'Convite enviado com sucesso' })
  message: string;

  @ApiProperty({ example: 'participant-uuid-123' })
  participantId: string;
}

export class TripParticipantDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tripId: string;

  @ApiProperty({ example: 'convidado@2go.travel' })
  email: string;

  @ApiProperty({ enum: ParticipantRole, example: ParticipantRole.VIEWER })
  role: ParticipantRole;

  @ApiProperty({ example: true })
  accepted: boolean;

  @ApiPropertyOptional({ nullable: true, type: String })
  acceptedById?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  invitedById?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'Data em que o convidado visualizou o modal de boas-vindas (null quando pendente)',
  })
  welcomeSeenAt?: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class AcceptInviteResponseDto {
  @ApiProperty({ example: 'Convite aceito com sucesso' })
  message: string;

  @ApiProperty({ example: 'trip-uuid-123' })
  tripId: string;
}

export class SharedTripResponseDto extends TripSummaryResponseDto {
  @ApiProperty({ example: 'participant-uuid-123' })
  participantId: string;

  @ApiProperty({ enum: ParticipantRole, example: ParticipantRole.VIEWER })
  role: ParticipantRole;

  @ApiProperty({ example: true })
  isGuest: boolean;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  welcomeSeenAt: Date | null;
}

export class PendingWelcomeTripSummaryDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'Viagem para Roma' })
  title: string;

  @ApiProperty({ example: 'Roma' })
  destination: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  coverImage: string | null;
}

export class PendingWelcomeItemDto {
  @ApiProperty()
  tripId: string;

  @ApiProperty()
  participantId: string;

  @ApiProperty({ enum: ParticipantRole, example: ParticipantRole.VIEWER })
  role: ParticipantRole;

  @ApiProperty({ example: true })
  isGuest: boolean;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  welcomeSeenAt: Date | null;

  @ApiProperty({ type: PendingWelcomeTripSummaryDto })
  trip: PendingWelcomeTripSummaryDto;
}

export class PendingWelcomesResponseDto {
  @ApiProperty({ type: [PendingWelcomeItemDto] })
  items: PendingWelcomeItemDto[];
}

export class MarkWelcomeSeenResponseDto {
  @ApiProperty()
  tripId: string;

  @ApiProperty()
  participantId: string;

  @ApiProperty({ example: true })
  isGuest: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  welcomeSeenAt: Date;
}

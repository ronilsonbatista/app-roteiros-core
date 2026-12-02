import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ItineraryCategory,
  ParticipantRole,
  TicketStatus,
  TransitMode,
  TripStatus,
} from '@prisma/client';

export class AdminTripItineraryItemResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tripDayId: string;

  @ApiProperty()
  title: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;

  @ApiProperty({ enum: ItineraryCategory })
  category: ItineraryCategory;

  @ApiPropertyOptional({ nullable: true, type: String })
  location?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  googleMapsLink?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  latitude?: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  longitude?: number | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  timeLabel?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  period?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  duration?: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  cost?: number | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  currency?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  providerPlaceId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  placeProvider?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  transitDistanceMeters?: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  transitDurationMinutes?: number | null;

  @ApiProperty({ enum: TransitMode })
  transitMode: TransitMode;

  @ApiProperty({ enum: TicketStatus })
  ticketStatus: TicketStatus;

  @ApiProperty()
  order: number;

  @ApiProperty()
  isEditable: boolean;

  @ApiProperty()
  isUserModified: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class AdminTripParticipantResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tripId: string;

  @ApiProperty({ example: 'convidado@email.com' })
  email: string;

  @ApiProperty({ enum: ParticipantRole })
  role: ParticipantRole;

  @ApiProperty()
  accepted: boolean;

  @ApiProperty()
  inviteToken: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  invitedById?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  acceptedById?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  welcomeSeenAt?: Date | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class AdminTripDayResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tripId: string;

  @ApiProperty()
  dayNumber: number;

  @ApiPropertyOptional({ nullable: true, type: Date })
  date?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  title?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;

  @ApiPropertyOptional({ type: [AdminTripItineraryItemResponseDto] })
  items?: AdminTripItineraryItemResponseDto[];
}

export class AdminTripResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  userId: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  destination: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  coverImage?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  startDate?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  endDate?: Date | null;

  @ApiProperty({ enum: TripStatus })
  status: TripStatus;

  @ApiPropertyOptional({ nullable: true, type: Date })
  premiumUnlockedAt?: Date | null;

  @ApiPropertyOptional({ type: [AdminTripDayResponseDto] })
  days?: AdminTripDayResponseDto[];

  @ApiPropertyOptional({ type: [AdminTripParticipantResponseDto] })
  participants?: AdminTripParticipantResponseDto[];

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class AdminTripsPaginationMetaDto {
  @ApiProperty({ example: 25 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AdminTripsListResponseDto {
  @ApiProperty({ type: [AdminTripResponseDto] })
  data: AdminTripResponseDto[];

  @ApiProperty({ type: AdminTripsPaginationMetaDto })
  meta: AdminTripsPaginationMetaDto;
}

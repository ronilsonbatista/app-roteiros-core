import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TripStatus } from '@prisma/client';
import { ItineraryItemDto } from '../../itinerary/dto/itinerary-responses.dto';

export class TripAccommodationDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tripId: string;

  @ApiProperty({ example: 'Hotel Artemide' })
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  address?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  providerPlaceId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  latitude?: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  longitude?: number | null;
}

export class TripDayResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tripId: string;

  @ApiProperty({ example: 1 })
  dayNumber: number;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  date?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  title?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;

  @ApiPropertyOptional({ type: [ItineraryItemDto] })
  items?: ItineraryItemDto[];
}

export class TripSummaryResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  userId: string;

  @ApiProperty({ example: 'Viagem para Roma' })
  title: string;

  @ApiProperty({ example: 'Roma' })
  destination: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  coverImage?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  startDate?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  endDate?: Date | null;

  @ApiProperty({ enum: TripStatus })
  status: TripStatus;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  premiumUnlockedAt?: Date | null;

  @ApiProperty({ example: 4 })
  allowedSwapsCount: number;

  @ApiProperty({ example: 0 })
  usedSwapsCount: number;

  @ApiPropertyOptional({ type: [TripDayResponseDto] })
  days?: TripDayResponseDto[];
}

export class TripDetailResponseDto extends TripSummaryResponseDto {
  @ApiPropertyOptional({ type: TripAccommodationDto, nullable: true })
  accommodation?: TripAccommodationDto | null;

  @ApiProperty({
    example: false,
    description:
      'True quando o usuário logado acessa a viagem como convidado (viewer)',
  })
  isGuest: boolean;

  @ApiProperty({
    example: true,
    description: 'True quando o usuário logado é o dono da viagem',
  })
  isOwner: boolean;
}

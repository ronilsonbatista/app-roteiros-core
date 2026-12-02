import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ItineraryCategory, TicketStatus, TransitMode } from '@prisma/client';
import { PlaceDetailsDto } from '../../places/dto/place-details-response.dto';
import { AlternativesDurationBucket } from './alternatives-query.dto';

export class ItineraryItemDto {
  @ApiProperty({ example: 'item-uuid-123' })
  id: string;

  @ApiProperty({ example: 'trip-day-uuid-123' })
  tripDayId: string;

  @ApiProperty({ example: 'Visita ao Coliseu' })
  title: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;

  @ApiProperty({ enum: ItineraryCategory })
  category: ItineraryCategory;

  @ApiPropertyOptional({ nullable: true, type: String })
  location?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  googleMapsLink?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  providerPlaceId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, example: 'GOOGLE' })
  placeProvider?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  latitude?: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  longitude?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '09:00 - 11:00',
  })
  timeLabel?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, example: 'Manhã' })
  period?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 120 })
  duration?: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 18 })
  cost?: number | null;

  @ApiPropertyOptional({ nullable: true, type: String, example: 'EUR' })
  currency?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  externalLink?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  notes?: string | null;

  @ApiProperty({ example: 1 })
  order: number;

  @ApiProperty({ example: true })
  isEditable: boolean;

  @ApiProperty({ example: false })
  isUserModified: boolean;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 450 })
  transitDistanceMeters?: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 8 })
  transitDurationMinutes?: number | null;

  @ApiPropertyOptional({ enum: TransitMode, nullable: true })
  transitMode?: TransitMode | null;

  @ApiProperty({ enum: TicketStatus })
  ticketStatus: TicketStatus;
}

export class ItineraryItemDetailResponseDto extends ItineraryItemDto {
  @ApiPropertyOptional({
    type: PlaceDetailsDto,
    nullable: true,
    description:
      'Dados verificados ao vivo no Google Places quando o item possui providerPlaceId (fotos, reviews, horários, faixa de preço e resumo editorial)',
  })
  verifiedDetails: PlaceDetailsDto | null;
}

export class SwapQuotaDto {
  @ApiProperty({ example: 4 })
  allowedSwapsCount: number;

  @ApiProperty({ example: 1 })
  usedSwapsCount: number;

  @ApiProperty({ example: 3 })
  remainingSwaps: number;
}

export class AlternativeCandidateDto {
  @ApiProperty({ example: 'Fórum Romano' })
  title: string;

  @ApiProperty({
    enum: ItineraryCategory,
    example: ItineraryCategory.TOURIST_ATTRACTION,
  })
  category: ItineraryCategory;

  @ApiPropertyOptional({ nullable: true, type: String })
  description: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  location: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  providerPlaceId: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  latitude: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  longitude: number | null;

  @ApiProperty({ example: 16 })
  cost: number;

  @ApiProperty({ example: 'EUR' })
  currency: string;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 90 })
  duration: number | null;

  @ApiProperty({ enum: TicketStatus })
  ticketStatus: TicketStatus;

  @ApiProperty({ enum: ['BASE_TRIP', 'PLACES'], example: 'BASE_TRIP' })
  source: string;

  @ApiPropertyOptional({ example: 4.7 })
  rating?: number;

  @ApiPropertyOptional({ example: 85432 })
  userRatingsTotal?: number;

  @ApiPropertyOptional({ example: 'https://maps.google.com/?cid=...' })
  googleMapsUri?: string;

  @ApiPropertyOptional({
    nullable: true,
    oneOf: [
      { type: 'number', example: 2 },
      { type: 'string', example: 'PRICE_LEVEL_MODERATE' },
    ],
  })
  priceLevel?: number | string | null;

  @ApiPropertyOptional({ nullable: true, type: String, example: '$$' })
  priceLevelDisplay?: string | null;

  @ApiProperty({ example: true })
  accessible: boolean;

  @ApiProperty({ example: true })
  goodForKids: boolean;

  @ApiProperty({ example: false })
  goodForRainyDays: boolean;

  @ApiPropertyOptional({ nullable: true, type: String })
  imageUrl?: string | null;
}

export class AlternativeFacetItemDto {
  @ApiProperty({ example: 'MUSEUM' })
  value: string;

  @ApiProperty({ example: 'Museu' })
  label: string;

  @ApiProperty({ example: 5 })
  count: number;
}

export class AlternativeDurationFacetItemDto {
  @ApiProperty({ enum: AlternativesDurationBucket })
  value: AlternativesDurationBucket;

  @ApiProperty({ example: '1 a 2 horas' })
  label: string;

  @ApiProperty({ example: 3 })
  count: number;
}

export class AlternativesFacetsDto {
  @ApiProperty({ type: [AlternativeFacetItemDto] })
  categories: AlternativeFacetItemDto[];

  @ApiProperty({ type: [AlternativeDurationFacetItemDto] })
  durations: AlternativeDurationFacetItemDto[];

  @ApiProperty({ type: [AlternativeFacetItemDto] })
  locations: AlternativeFacetItemDto[];
}

export class AlternativesResponseDto {
  @ApiProperty({ type: [AlternativeCandidateDto] })
  items: AlternativeCandidateDto[];

  @ApiProperty({ type: AlternativesFacetsDto })
  facets: AlternativesFacetsDto;

  @ApiProperty({ type: SwapQuotaDto })
  quota: SwapQuotaDto;
}

export class SubstituteItemResponseDto {
  @ApiProperty({ type: ItineraryItemDto })
  item: ItineraryItemDto;

  @ApiProperty({ type: SwapQuotaDto })
  quota: SwapQuotaDto;
}

export class PinMealResponseDto {
  @ApiProperty({ example: 'Refeição fixada com sucesso' })
  message: string;

  @ApiProperty({ type: ItineraryItemDto })
  item: ItineraryItemDto;
}

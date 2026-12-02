import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  BaseTripStatus,
  BaseTripVisibility,
  ItineraryCategory,
} from '@prisma/client';

export class BaseAttractionResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  baseTripDayId: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: ItineraryCategory })
  category: ItineraryCategory;

  @ApiPropertyOptional({ nullable: true, type: String })
  address?: string | null;

  @ApiProperty()
  goodForKids: boolean;

  @ApiProperty()
  goodForElders: boolean;

  @ApiProperty()
  goodForRainyDays: boolean;

  @ApiProperty()
  order: number;

  @ApiPropertyOptional({ nullable: true, type: String })
  providerPlaceId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  placeProvider?: string | null;
}

export class BaseRestaurantResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  baseTripDayId: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  address?: string | null;

  @ApiProperty()
  order: number;

  @ApiPropertyOptional({ nullable: true, type: String })
  providerPlaceId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  placeProvider?: string | null;
}

export class BaseTripDayResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  baseTripId: string;

  @ApiProperty()
  dayNumber: number;

  @ApiPropertyOptional({ nullable: true, type: String })
  title?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;

  @ApiPropertyOptional({ type: [BaseAttractionResponseDto] })
  attractions?: BaseAttractionResponseDto[];

  @ApiPropertyOptional({ type: [BaseRestaurantResponseDto] })
  restaurants?: BaseRestaurantResponseDto[];
}

export class BaseTripResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  destination: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  country?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  city?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  region?: string | null;

  @ApiProperty()
  numberOfDays: number;

  @ApiPropertyOptional({ nullable: true, type: String })
  profile?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  shortDescription?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  fullDescription?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  coverImage?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, example: 'roma' })
  slug?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  cardImage?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 0 })
  homeSortOrder?: number | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  providerPlaceId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  bestTime?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  climate?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  averageBudget?: number | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  currency?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  language?: string | null;

  @ApiProperty({ type: [String] })
  tags: string[];

  @ApiProperty({ enum: BaseTripStatus })
  status: BaseTripStatus;

  @ApiProperty({ enum: BaseTripVisibility })
  visibility: BaseTripVisibility;

  @ApiPropertyOptional({ type: [BaseTripDayResponseDto] })
  days?: BaseTripDayResponseDto[];

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

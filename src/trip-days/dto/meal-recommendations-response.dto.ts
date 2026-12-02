import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MealRecommendationItemDto {
  @ApiProperty({ example: 'Trattoria Da Enzo al 29' })
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String, example: 'Italiana' })
  cuisineType: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, example: '$$' })
  priceRange: string | null;

  @ApiPropertyOptional({
    nullable: true,
    oneOf: [
      { type: 'number', example: 2 },
      { type: 'string', example: 'PRICE_LEVEL_MODERATE' },
    ],
  })
  priceLevel: number | string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: 'Cacio e pepe',
  })
  recommendedDish: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: 'Via dei Vascellari, 29, 00153 Roma RM, Itália',
  })
  address: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, example: 'ChIJ...' })
  providerPlaceId: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 41.8878 })
  latitude: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 12.4776 })
  longitude: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 4.7 })
  rating: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number, example: 5421 })
  userRatingsTotal: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: 'https://maps.google.com/?cid=...',
  })
  googleMapsUri: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: 'https://lh3.googleusercontent.com/places/...',
  })
  imageUrl: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '12:15–15:00, 19:00–23:00',
  })
  openingHours: string | null;

  @ApiProperty({ enum: ['BASE_TRIP', 'PLACES'], example: 'BASE_TRIP' })
  source: 'BASE_TRIP' | 'PLACES';
}

export class MealRecommendationsResponseDto {
  @ApiProperty({ example: 'Roma' })
  destination: string;

  @ApiProperty({ example: 'Almoço' })
  period: string;

  @ApiProperty({ type: [MealRecommendationItemDto] })
  recommendations: MealRecommendationItemDto[];
}

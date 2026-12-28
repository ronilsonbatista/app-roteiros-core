import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PlacePhotoAuthorAttributionDto {
  @ApiPropertyOptional({ example: 'João Silva' })
  displayName?: string;

  @ApiPropertyOptional({
    example: 'https://commons.wikimedia.org/wiki/File:Colosseo_2020.jpg',
  })
  uri?: string;

  @ApiPropertyOptional({
    example: 'https://creativecommons.org/licenses/by-sa/4.0',
    description: 'URL da licença da foto',
  })
  photoUri?: string;
}

export class PlacePhotoDto {
  @ApiProperty({ example: 'Colosseo 2020.jpg' })
  name: string;

  @ApiPropertyOptional({ example: 1200 })
  widthPx?: number;

  @ApiPropertyOptional({ example: 800 })
  heightPx?: number;

  @ApiPropertyOptional({
    example: 'https://core.example/uploads/place-photos/colosseo.jpg',
    description: 'Miniatura servida pelo Core. O app não baixa a Wikimedia direto.',
  })
  photoUri?: string;

  @ApiPropertyOptional({ example: 'CC BY-SA 4.0' })
  licenseName?: string;

  @ApiPropertyOptional({ type: [PlacePhotoAuthorAttributionDto] })
  authorAttributions?: PlacePhotoAuthorAttributionDto[];
}

export class PlaceReviewDto {
  @ApiPropertyOptional({ example: 5 })
  rating?: number;

  @ApiPropertyOptional({ example: 'Lugar incrível e bem organizado.' })
  text?: string;

  @ApiPropertyOptional({ example: 'há 2 meses' })
  relativePublishTimeDescription?: string;

  @ApiPropertyOptional({ example: 'Ana Costa' })
  authorName?: string;

  @ApiPropertyOptional({ example: 'https://lh3.googleusercontent.com/...' })
  authorPhotoUri?: string;

  @ApiPropertyOptional({ example: 'https://www.google.com/maps/contrib/...' })
  authorUri?: string;

  @ApiPropertyOptional({ example: '2026-10-01T14:22:00Z' })
  publishTime?: string;
}

export class PlaceDetailsDto {
  @ApiPropertyOptional({ example: 'ChIJrRMgU7ZhLxMRxAOFkC7I8Sg' })
  providerPlaceId?: string;

  @ApiProperty({ example: 'Coliseu' })
  name: string;

  @ApiPropertyOptional({
    example: 'Piazza del Colosseo, 1, 00184 Roma RM, Itália',
  })
  formattedAddress?: string;

  @ApiPropertyOptional({ example: 41.8902102 })
  latitude?: number;

  @ApiPropertyOptional({ example: 12.4922309 })
  longitude?: number;

  @ApiPropertyOptional({ example: 4.7 })
  rating?: number;

  @ApiPropertyOptional({ example: 412345 })
  userRatingsTotal?: number;

  @ApiPropertyOptional({ example: '+39 06 3996 7700' })
  internationalPhoneNumber?: string;

  @ApiPropertyOptional({ example: 'https://colosseo.it' })
  websiteUri?: string;

  @ApiPropertyOptional({ example: 'https://maps.google.com/?cid=123' })
  googleMapsUri?: string;

  @ApiPropertyOptional({
    description: 'Nível de preço Google Places (enum string ou inteiro 0-4)',
    oneOf: [
      { type: 'number', example: 2 },
      { type: 'string', example: 'PRICE_LEVEL_MODERATE' },
    ],
  })
  priceLevel?: number | string;

  @ApiPropertyOptional({
    example: '$$',
    description: 'Faixa de preço formatada para UI ($, $$, $$$, $$$$)',
  })
  priceLevelDisplay?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['tourist_attraction', 'historical_landmark'],
  })
  types?: string[];

  @ApiPropertyOptional({ example: 'historical_landmark' })
  primaryType?: string;

  @ApiPropertyOptional({ example: 'Marco histórico' })
  primaryTypeDisplayName?: string;

  @ApiPropertyOptional({
    example: '08:30–19:15',
    description: 'Horário resumido para tela de detalhes',
  })
  openingHoursText?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['segunda-feira: 08:30–19:15', 'terça-feira: 08:30–19:15'],
  })
  weekdayDescriptions?: string[];

  @ApiPropertyOptional({
    example: 'Anfiteatro monumental romano concluído em 80 d.C.',
  })
  editorialSummary?: string;

  @ApiPropertyOptional({ type: [PlacePhotoDto] })
  photos?: PlacePhotoDto[];

  @ApiPropertyOptional({ type: [PlaceReviewDto] })
  reviews?: PlaceReviewDto[];
}

export class PlaceSearchResultDto {
  @ApiProperty({ example: 'FOURSQUARE' })
  provider: string;

  @ApiProperty({ example: 'ChIJrRMgU7ZhLxMRxAOFkC7I8Sg' })
  providerPlaceId: string;

  @ApiProperty({ example: 'Coliseu' })
  name: string;

  @ApiPropertyOptional({
    example: 'Piazza del Colosseo, 1, 00184 Roma RM, Itália',
  })
  formattedAddress?: string;

  @ApiPropertyOptional({ example: 41.8902102 })
  latitude?: number;

  @ApiPropertyOptional({ example: 12.4922309 })
  longitude?: number;

  @ApiPropertyOptional({ example: 4.7 })
  rating?: number;

  @ApiPropertyOptional({ example: 412345 })
  userRatingsTotal?: number;

  @ApiPropertyOptional({ example: 'https://maps.google.com/?cid=123' })
  googleMapsUri?: string;

  @ApiPropertyOptional({ example: 'https://colosseo.it' })
  websiteUri?: string;

  @ApiPropertyOptional({ type: [String], example: ['tourist_attraction'] })
  types?: string[];

  @ApiPropertyOptional({
    oneOf: [
      { type: 'number', example: 2 },
      { type: 'string', example: 'PRICE_LEVEL_MODERATE' },
    ],
  })
  priceLevel?: number | string;

  @ApiPropertyOptional({ example: '$$' })
  priceLevelDisplay?: string;
}

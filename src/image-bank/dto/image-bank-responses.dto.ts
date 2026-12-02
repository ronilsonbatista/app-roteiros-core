import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ImageBankImageVariant,
  ImageBankStatus,
} from '@prisma/image-bank-client';

export class PublicCityRefDto {
  @ApiProperty({ example: 'Rio de Janeiro' })
  name: string;

  @ApiProperty({ example: 'rio-de-janeiro' })
  slug: string;
}

export class PublicDestinationCardDto {
  @ApiProperty({ example: 'Rio de Janeiro' })
  name: string;

  @ApiProperty({ example: 'rio-de-janeiro' })
  slug: string;

  @ApiPropertyOptional({ type: PublicCityRefDto, nullable: true })
  city: PublicCityRefDto | null;

  @ApiPropertyOptional({
    example: 'https://cdn.2go.travel/image-bank/rio/1.jpg',
    nullable: true,
    type: String,
  })
  coverUrl: string | null;
}

export class PublicDestinationListResponseDto {
  @ApiProperty({ type: [PublicDestinationCardDto] })
  items: PublicDestinationCardDto[];

  @ApiProperty({ example: 200 })
  limit: number;

  @ApiProperty({ example: 0 })
  offset: number;

  @ApiProperty({ example: 12 })
  total: number;
}

export class PublicDestinationDetailDto extends PublicDestinationCardDto {
  @ApiProperty({ type: [PublicCityRefDto] })
  cities: PublicCityRefDto[];
}

export class PublicSpotImageDto {
  @ApiProperty({ example: 'https://cdn.2go.travel/image-bank/rio/1.jpg' })
  url: string;

  @ApiProperty({ example: 'Cristo Redentor no Corcovado ao entardecer' })
  alt: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 5 })
  order: number;
}

export class PublicCityDetailDto {
  @ApiProperty({ example: 'Rio de Janeiro' })
  name: string;

  @ApiProperty({ example: 'rio-de-janeiro' })
  slug: string;

  @ApiProperty({ type: PublicCityRefDto })
  destination: PublicCityRefDto;

  @ApiProperty({ type: [PublicSpotImageDto] })
  images: PublicSpotImageDto[];
}

export class AdminSpotImageDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'Cristo Redentor' })
  spotName: string;

  @ApiProperty({ example: 'Cristo Redentor no Corcovado ao entardecer' })
  altText: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 5 })
  sortOrder: number;

  @ApiProperty({ example: 'image/jpeg' })
  mimeType: string;

  @ApiProperty({ example: 1920 })
  width: number;

  @ApiProperty({ example: 1080 })
  height: number;

  @ApiProperty({ example: 420312 })
  bytes: number;

  @ApiProperty({ example: 'https://cdn.2go.travel/image-bank/rio/1.jpg' })
  url: string;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  urlExpiresAt: string | null;

  @ApiProperty({
    enum: ImageBankImageVariant,
    example: ImageBankImageVariant.ORIGINAL,
  })
  variant: ImageBankImageVariant;

  @ApiProperty({ example: 'image-bank/city-uuid/cristo.jpg' })
  storageKey: string;
}

export class CitySummaryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  destinationId: string;

  @ApiProperty({ example: 'rio-de-janeiro' })
  slug: string;

  @ApiProperty({ example: 'Rio de Janeiro' })
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  summary: string | null;

  @ApiProperty({ example: 0 })
  sortOrder: number;

  @ApiProperty({ enum: ImageBankStatus, example: ImageBankStatus.DRAFT })
  status: ImageBankStatus;

  @ApiProperty({ example: 5 })
  originalImageCount: number;
}

export class AdminCityDetailDto extends CitySummaryDto {
  @ApiProperty({ type: [AdminSpotImageDto] })
  images: AdminSpotImageDto[];
}

export class AdminDestinationListItemDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'rio-de-janeiro' })
  slug: string;

  @ApiProperty({ example: 'Rio de Janeiro' })
  name: string;

  @ApiProperty({ example: 'Brasil' })
  country: string;

  @ApiPropertyOptional({ nullable: true, type: String, example: 'Sudeste' })
  region: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  summary: string | null;

  @ApiProperty({ enum: ImageBankStatus, example: ImageBankStatus.PUBLISHED })
  status: ImageBankStatus;

  @ApiProperty({ example: 1 })
  publishedCityCount: number;

  @ApiProperty({ example: 0 })
  draftCityCount: number;

  @ApiProperty({ example: 5 })
  originalImageCount: number;
}

export class AdminDestinationListResponseDto {
  @ApiProperty({ type: [AdminDestinationListItemDto] })
  items: AdminDestinationListItemDto[];

  @ApiProperty({ example: 200 })
  limit: number;

  @ApiProperty({ example: 0 })
  offset: number;

  @ApiProperty({ example: 12 })
  total: number;
}

export class AdminDestinationDetailDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'rio-de-janeiro' })
  slug: string;

  @ApiProperty({ example: 'Rio de Janeiro' })
  name: string;

  @ApiProperty({ example: 'Brasil' })
  country: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  region: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  summary: string | null;

  @ApiProperty({ enum: ImageBankStatus })
  status: ImageBankStatus;

  @ApiProperty({ type: [AdminCityDetailDto] })
  cities: AdminCityDetailDto[];
}

export class DeletedImageBankRecordDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 5 })
  deletedImageRows: number;
}

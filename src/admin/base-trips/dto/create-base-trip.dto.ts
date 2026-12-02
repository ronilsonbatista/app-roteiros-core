import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsInt,
  Min,
  MaxLength,
  IsEnum,
  IsArray,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BaseTripStatus, BaseTripVisibility } from '@prisma/client';

export class CreateBaseTripDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  destination: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  region?: string;

  @ApiProperty()
  @IsNumber()
  numberOfDays: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  profile?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  shortDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fullDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  coverImage?: string;

  @ApiPropertyOptional({
    description: 'Slug estável único para exibição na Home do app',
    example: 'roma',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string | null;

  @ApiPropertyOptional({
    description: 'URL opcional de imagem de card para a Home do app',
    example: 'https://2go-travel-web-app.vercel.app/images/destinations/roma.jpg',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  cardImage?: string | null;

  @ApiPropertyOptional({
    description:
      'Ordem de exibição na Home do app (inteiro >= 0; null remove da Home)',
    example: 0,
    minimum: 0,
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  homeSortOrder?: number | null;

  @ApiPropertyOptional({
    description:
      'Google Places ID do destino (obrigatório junto com slug, coverImage e homeSortOrder para aparecer na Home)',
    example: 'ChIJu46S-ZZhLxMROG5lkwZ3D7k',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  providerPlaceId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bestTime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  climate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  averageBudget?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  language?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ enum: BaseTripStatus, default: BaseTripStatus.DRAFT })
  @IsOptional()
  @IsEnum(BaseTripStatus)
  status?: BaseTripStatus;

  @ApiPropertyOptional({
    enum: BaseTripVisibility,
    default: BaseTripVisibility.PRIVATE,
  })
  @IsOptional()
  @IsEnum(BaseTripVisibility)
  visibility?: BaseTripVisibility;
}

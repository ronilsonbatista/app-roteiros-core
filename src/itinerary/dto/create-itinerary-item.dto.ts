import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsEnum,
  IsBoolean,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ItineraryCategory, TransitMode, TicketStatus } from '@prisma/client';

export class CreateItineraryItemDto {
  @ApiProperty({ example: 'Visita ao Museu do Louvre' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional({ example: 'Comprar ingressos antecipados.' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: ItineraryCategory })
  @IsEnum(ItineraryCategory)
  category: ItineraryCategory;

  @ApiPropertyOptional({ example: 'Rue de Rivoli, 75001 Paris' })
  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional({ example: 'https://maps.google.com/?q=Louvre' })
  @IsOptional()
  @IsString()
  googleMapsLink?: string;

  @ApiPropertyOptional({
    example: 'ChIJ2WrMN9Kwj4ARc63y7bhgYiM',
    description: 'Google Places id — validated on create when present',
  })
  @IsOptional()
  @IsString()
  providerPlaceId?: string;

  @ApiPropertyOptional({ example: 'GOOGLE' })
  @IsOptional()
  @IsString()
  placeProvider?: string;

  @ApiPropertyOptional({ example: 48.8606111 })
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional({ example: 2.337644 })
  @IsOptional()
  @IsNumber()
  longitude?: number;

  @ApiPropertyOptional({ example: '09:00' })
  @IsOptional()
  @IsString()
  timeLabel?: string;

  @ApiPropertyOptional({ example: 'Manhã' })
  @IsOptional()
  @IsString()
  period?: string;

  @ApiPropertyOptional({ example: 120, description: 'Duração em minutos' })
  @IsOptional()
  @IsNumber()
  duration?: number;

  @ApiPropertyOptional({ example: 15.5 })
  @IsOptional()
  @IsNumber()
  cost?: number;

  @ApiPropertyOptional({ example: 'EUR' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ example: 'https://louvre.fr' })
  @IsOptional()
  @IsString()
  externalLink?: string;

  @ApiPropertyOptional({ example: 'Levar garrafa de água.' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ example: 1, description: 'Se omitido, o Core acrescenta no fim do dia.' })
  @IsOptional()
  @IsNumber()
  order?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isEditable?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isUserModified?: boolean;

  @ApiPropertyOptional({ example: 450, description: 'Distância de deslocamento em metros' })
  @IsOptional()
  @IsNumber()
  transitDistanceMeters?: number;

  @ApiPropertyOptional({ example: 8, description: 'Duração do deslocamento em minutos' })
  @IsOptional()
  @IsNumber()
  transitDurationMinutes?: number;

  @ApiPropertyOptional({ enum: TransitMode, default: TransitMode.WALKING })
  @IsOptional()
  @IsEnum(TransitMode)
  transitMode?: TransitMode;

  @ApiPropertyOptional({ enum: TicketStatus, default: TicketStatus.UNKNOWN })
  @IsOptional()
  @IsEnum(TicketStatus)
  ticketStatus?: TicketStatus;
}

import { Type } from 'class-transformer';
import {
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class EnrichPlaceDto {
  @ApiPropertyOptional({
    description:
      'Id do provedor ou id manual local. Pode ser omitido quando o lugar é salvo só com nome, endereço e coordenadas.',
  })
  @ValidateIf((dto: EnrichPlaceDto) => !String(dto.name || '').trim())
  @IsString()
  @IsNotEmpty()
  providerPlaceId?: string;

  @ApiPropertyOptional({ example: 'Coliseu' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  name?: string;

  @ApiPropertyOptional({ example: 'Piazza del Colosseo, 1, Roma' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ example: 41.8902 })
  @ValidateIf((dto: EnrichPlaceDto) => dto.longitude != null || dto.latitude != null)
  @Type(() => Number)
  @IsNumber()
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ example: 12.4922 })
  @ValidateIf((dto: EnrichPlaceDto) => dto.longitude != null || dto.latitude != null)
  @Type(() => Number)
  @IsNumber()
  @IsLongitude()
  longitude?: number;
}

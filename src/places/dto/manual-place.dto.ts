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
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ManualPlaceDto {
  @ApiProperty({ example: 'Coliseu' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  name: string;

  @ApiPropertyOptional({ example: 'Piazza del Colosseo, 1, Roma' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ example: 41.8902 })
  @ValidateIf((dto: ManualPlaceDto) => dto.longitude != null || dto.latitude != null)
  @Type(() => Number)
  @IsNumber()
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ example: 12.4922 })
  @ValidateIf((dto: ManualPlaceDto) => dto.longitude != null || dto.latitude != null)
  @Type(() => Number)
  @IsNumber()
  @IsLongitude()
  longitude?: number;
}

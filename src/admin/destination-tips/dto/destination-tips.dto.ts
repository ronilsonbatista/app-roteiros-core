import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DestinationTipSource } from '@prisma/client';

export class QueryDestinationTipsDto {
  @ApiPropertyOptional({
    description:
      'Chave normalizada do destino (ex: roma, toquio) ou nome do destino',
    example: 'roma',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  destinationKey?: string;

  @ApiPropertyOptional({
    description: 'Busca textual em destino, chave, título ou corpo da dica',
    example: 'pagamento',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({
    type: Boolean,
    description: 'Filtrar por status ativo/inativo',
    example: true,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const lowered = value.trim().toLowerCase();
      if (lowered === 'true' || lowered === '1') return true;
      if (lowered === 'false' || lowered === '0') return false;
    }
    return value;
  })
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    enum: DestinationTipSource,
    description: 'Filtrar pela origem da dica',
  })
  @IsOptional()
  @IsEnum(DestinationTipSource)
  source?: DestinationTipSource;

  @ApiPropertyOptional({ example: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 50, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class CreateDestinationTipDto {
  @ApiProperty({
    description: 'Nome de exibição do destino',
    example: 'Roma',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  destinationName: string;

  @ApiPropertyOptional({
    description:
      'Chave normalizada de busca (ex: roma). Quando omitida, é derivada de destinationName.',
    example: 'roma',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  destinationKey?: string;

  @ApiPropertyOptional({
    description: 'Google Places ID opcional do destino',
    example: 'ChIJu46S-ZZhLxMROG5lkwZ3D7k',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  providerPlaceId?: string | null;

  @ApiProperty({
    description: 'Título curto da dica exibida na Home paga',
    example: 'Diversifique as formas de pagamento',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({
    description: 'Conteúdo completo da dica',
    example:
      'Leve uma combinação de dinheiro em espécie, cartão de débito internacional e cartão de crédito tradicional.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  body: string;

  @ApiPropertyOptional({
    description:
      'Ordem de exibição dentro do destinationKey (inteiro >= 0; omitido atribui o próximo índice disponível)',
    example: 0,
    minimum: 0,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    enum: DestinationTipSource,
    default: DestinationTipSource.PLACEHOLDER,
  })
  @IsOptional()
  @IsEnum(DestinationTipSource)
  source?: DestinationTipSource;
}

export class UpdateDestinationTipDto extends PartialType(
  CreateDestinationTipDto,
) {}

export class ReorderDestinationTipsDto {
  @ApiProperty({
    description: 'Chave normalizada do destino a reordenar',
    example: 'roma',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  destinationKey: string;

  @ApiProperty({
    type: [String],
    description: 'IDs das dicas na nova ordem desejada (sortOrder 0..N-1)',
    example: ['tip-id-2', 'tip-id-1', 'tip-id-3'],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  orderedIds: string[];
}

export class DestinationTipResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'roma' })
  destinationKey: string;

  @ApiProperty({ example: 'Roma' })
  destinationName: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  providerPlaceId?: string | null;

  @ApiProperty({ example: 'Diversifique as formas de pagamento' })
  title: string;

  @ApiProperty()
  body: string;

  @ApiProperty({ example: 0 })
  sortOrder: number;

  @ApiProperty({ example: true })
  active: boolean;

  @ApiProperty({ enum: DestinationTipSource })
  source: DestinationTipSource;

  @ApiPropertyOptional({ nullable: true, type: String })
  sourceItemId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  sourcePlaceId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  metadata?: unknown;

  @ApiPropertyOptional({ nullable: true, type: Date })
  generatedAt?: Date | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class DestinationTipListMetaDto {
  @ApiProperty({ example: 12 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 50 })
  limit: number;

  @ApiProperty({ example: 1 })
  totalPages: number;
}

export class DestinationTipListResponseDto {
  @ApiProperty({ type: [DestinationTipResponseDto] })
  data: DestinationTipResponseDto[];

  @ApiProperty({ type: DestinationTipListMetaDto })
  meta: DestinationTipListMetaDto;
}

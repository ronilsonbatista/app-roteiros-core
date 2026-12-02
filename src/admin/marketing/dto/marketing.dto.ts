import {
  IsString,
  IsOptional,
  IsObject,
  IsArray,
  IsEmail,
  IsBoolean,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateSegmentDto {
  @ApiProperty({ example: 'Viajantes Europa (pagantes)' })
  @IsString()
  name: string;

  @ApiPropertyOptional({ example: 'Clientes que compraram roteiros na Europa' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    example: { stage: 'CUSTOMER_PAID', destination: 'Roma' },
  })
  @IsObject()
  criteria: Record<string, any>;
}

export class UpdateSegmentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsObject()
  criteria?: Record<string, any>;
}

export class CreateTemplateDto {
  @ApiProperty({ example: 'Boas-vindas pós-compra' })
  @IsString()
  name: string;

  @ApiProperty({ example: 'TRANSACTIONAL' })
  @IsString()
  category: string;

  @ApiProperty({ example: 'Seu roteiro 2GO está pronto!' })
  @IsString()
  subject: string;

  @ApiPropertyOptional({ example: 'Confira os detalhes do seu Dia 1' })
  @IsOptional()
  @IsString()
  preheader?: string;

  @ApiProperty({ example: '<h1>Olá {{name}}</h1>' })
  @IsString()
  content: string;

  @ApiPropertyOptional({ type: [String], example: ['name', 'destination'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  variables?: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateTemplateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subject?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  preheader?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  variables?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateCampaignDto {
  @ApiProperty({ example: 'Campanha Férias de Julho' })
  @IsString()
  name: string;

  @ApiProperty({ example: 'Planeje sua viagem de julho com 20% OFF' })
  @IsString()
  subject: string;

  @ApiPropertyOptional({ example: 'Cupom válido até domingo' })
  @IsOptional()
  @IsString()
  preheader?: string;

  @ApiProperty({ example: '<p>Use o cupom FERIAS20...</p>' })
  @IsString()
  content: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  templateId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  segmentId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsString()
  scheduledAt?: string;
}

export class UpdateCampaignDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subject?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  preheader?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  templateId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  segmentId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsString()
  scheduledAt?: string;
}

export class SendTestEmailDto {
  @ApiProperty({ example: 'qa@2go.travel' })
  @IsEmail()
  email: string;
}

import {
  IsString,
  IsOptional,
  IsBoolean,
  IsArray,
  IsNumber,
  Min,
  Max,
  IsEnum,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ContentStatus } from '@prisma/client';

export class UpdateGuidelineDto {
  @ApiProperty({
    example: 'Sempre sugerir horários realistas de deslocamento.',
  })
  @IsString()
  content: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateKnowledgeArticleDto {
  @ApiProperty({ example: 'Transporte público em Roma' })
  @IsString()
  title: string;

  @ApiPropertyOptional({ example: 'transporte-publico-roma' })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiProperty({ example: 'LOGISTICS' })
  @IsString()
  category: string;

  @ApiPropertyOptional({ example: 'Roma' })
  @IsOptional()
  @IsString()
  destination?: string;

  @ApiPropertyOptional({ example: 'Como usar metrô, ônibus e passes ATAC.' })
  @IsOptional()
  @IsString()
  summary?: string;

  @ApiProperty({
    example: 'O bilhete BIT custa 1,50 EUR e vale por 100 minutos...',
  })
  @IsString()
  content: string;

  @ApiPropertyOptional({ enum: ContentStatus })
  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;
}

export class UpdateKnowledgeArticleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  destination?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  summary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional({ enum: ContentStatus })
  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;
}

export class EditorialAssistDto {
  @ApiProperty({
    enum: [
      'GENERATE_DRAFT',
      'SUGGEST_TITLES',
      'SUMMARIZE',
      'SEO_META',
      'IMPROVE_TEXT',
    ],
    example: 'GENERATE_DRAFT',
  })
  @IsString()
  action:
    | 'GENERATE_DRAFT'
    | 'SUGGEST_TITLES'
    | 'SUMMARIZE'
    | 'SEO_META'
    | 'IMPROVE_TEXT';

  @ApiPropertyOptional({ example: 'Onde comer em Trastevere' })
  @IsOptional()
  @IsString()
  topic?: string;

  @ApiPropertyOptional({ example: 'Roma' })
  @IsOptional()
  @IsString()
  destination?: string;

  @ApiPropertyOptional({ example: 'Casais em primeira viagem à Europa' })
  @IsOptional()
  @IsString()
  targetAudience?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  context?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  existingContent?: string;
}

export class PlaygroundSimulateDto {
  @ApiProperty({ example: 'Roma' })
  @IsString()
  destination: string;

  @ApiProperty({ minimum: 1, maximum: 15, example: 5 })
  @IsNumber()
  @Min(1)
  @Max(15)
  numberOfDays: number;

  @ApiPropertyOptional({ example: 'CULTURAL' })
  @IsOptional()
  @IsString()
  travelStyle?: string;

  @ApiPropertyOptional({ example: 'MODERATE' })
  @IsOptional()
  @IsString()
  budgetLevel?: string;

  @ApiPropertyOptional({ type: [String], example: ['Gastronomia', 'História'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  interests?: string[];

  @ApiPropertyOptional({ example: 'Evitar caminhadas longas à noite.' })
  @IsOptional()
  @IsString()
  additionalPrompt?: string;
}

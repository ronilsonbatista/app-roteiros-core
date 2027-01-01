import { IsString, IsOptional, IsArray, IsEnum } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ContentStatus } from '@prisma/client';

export class CreateBlogPostDto {
  @ApiProperty({ example: 'Roteiro de 5 dias em Roma' })
  @IsString()
  title: string;

  @ApiPropertyOptional({ example: 'roteiro-5-dias-roma' })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiPropertyOptional({
    example: 'Dicas práticas para sua primeira viagem a Roma.',
  })
  @IsOptional()
  @IsString()
  summary?: string;

  @ApiPropertyOptional({ example: 'Entenda a diferença entre as massas romanas.' })
  @IsOptional()
  @IsString()
  excerpt?: string;

  @ApiPropertyOptional({ example: '4 min' })
  @IsOptional()
  @IsString()
  readTime?: string;

  @ApiPropertyOptional({ example: '15 Junho 2026' })
  @IsOptional()
  @IsString()
  displayDate?: string;

  @ApiPropertyOptional({ example: '/assets/greece.png' })
  @IsOptional()
  @IsString()
  image?: string;

  @ApiProperty({ example: '<p>Conteúdo completo do artigo...</p>' })
  @IsString()
  content: string;

  @ApiPropertyOptional({ example: 'https://cdn.2go.travel/blog/roma.jpg' })
  @IsOptional()
  @IsString()
  coverImage?: string;

  @ApiPropertyOptional({ example: 'Destinos' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['europa', 'italia', 'roma'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ type: [String], example: ['Roma', 'Vaticano'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  relatedDestinations?: string[];

  @ApiPropertyOptional({ example: 'Equipe 2GO' })
  @IsOptional()
  @IsString()
  authorName?: string;

  @ApiPropertyOptional({ example: 'Roteiro de 5 dias em Roma | 2GO' })
  @IsOptional()
  @IsString()
  seoTitle?: string;

  @ApiPropertyOptional({
    example: 'Guia dia a dia de Roma com atrações e restaurantes.',
  })
  @IsOptional()
  @IsString()
  seoDescription?: string;

  @ApiPropertyOptional({
    example: 'https://2go.travel/blog/roteiro-5-dias-roma',
  })
  @IsOptional()
  @IsString()
  canonicalUrl?: string;

  @ApiPropertyOptional({ enum: ContentStatus })
  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;

  @ApiPropertyOptional({
    example: '2026-12-10T10:00:00.000Z',
    format: 'date-time',
  })
  @IsOptional()
  @IsString()
  scheduledAt?: string;
}

export class UpdateBlogPostDto {
  @ApiPropertyOptional({ example: 'Roteiro de 5 dias em Roma (Atualizado)' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ example: 'roteiro-5-dias-roma' })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  summary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  excerpt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  readTime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  displayDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  image?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  coverImage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  relatedDestinations?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authorName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  seoTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  seoDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  canonicalUrl?: string;

  @ApiPropertyOptional({ enum: ContentStatus })
  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsString()
  scheduledAt?: string;
}

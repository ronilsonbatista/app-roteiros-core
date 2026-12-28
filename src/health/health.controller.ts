import { Controller, Get, Res, HttpStatus } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiPropertyOptional,
} from '@nestjs/swagger';

export class HealthResponseDto {
  @ApiPropertyOptional({ example: 'OK', description: 'Retornado em produção' })
  status?: string;

  @ApiPropertyOptional({ example: 'OK' })
  api?: string;

  @ApiPropertyOptional({ example: 'OK', enum: ['OK', 'DOWN'] })
  database?: string;

  @ApiPropertyOptional({ example: 'OK' })
  openaiConfigured?: string;

  @ApiPropertyOptional({ example: 'OK' })
  googleMapsConfigured?: string;

  @ApiPropertyOptional({ example: 'OK' })
  uploadFolderStatus?: string;

  @ApiPropertyOptional({
    example: '2026-12-02T12:00:00.000Z',
    format: 'date-time',
  })
  timestamp?: string;
}
import { PrismaService } from '../prisma/prisma.service';
import type { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';

@ApiTags('System')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({
    summary: 'Status de saúde do sistema (sem envelope global)',
  })
  @ApiOkResponse({
    description: 'Serviço saudável',
    type: HealthResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'Banco de dados indisponível',
    type: HealthResponseDto,
  })
  async getHealth(@Res({ passthrough: true }) res: Response) {
    let dbStatus = 'OK';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'DOWN';
    }

    const isHealthy = dbStatus === 'OK';
    if (!isHealthy) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    if (process.env.NODE_ENV === 'production') {
      return {
        status: isHealthy ? 'OK' : 'DOWN',
      };
    }

    const openaiKey = process.env.OPENAI_API_KEY;
    const foursquareKey = process.env.FOURSQUARE_API_KEY;

    return {
      api: 'OK',
      database: dbStatus,
      openaiConfigured:
        openaiKey && openaiKey.length > 5 ? 'OK' : 'Not Configured',
      googleMapsConfigured:
        foursquareKey && foursquareKey.length > 5 ? 'OK' : 'Not Configured',
      uploadFolderStatus: fs.existsSync(path.join(process.cwd(), 'uploads'))
        ? 'OK'
        : 'Not Created',
      timestamp: new Date().toISOString(),
    };
  }
}

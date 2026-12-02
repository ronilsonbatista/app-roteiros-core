import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { AppService } from './app.service';

export class AppVersionJwtDto {
  @ApiProperty({ example: '8h' })
  accessExpiresIn: string;

  @ApiProperty({ example: '30d' })
  refreshExpiresIn: string;
}

export class AppVersionResponseDto {
  @ApiProperty({ example: 'app-roteiros-core' })
  name: string;

  @ApiProperty({ example: '1.0.0' })
  version: string;

  @ApiProperty({ example: 'dc551d4' })
  commit: string;

  @ApiProperty({ example: 'production' })
  environment: string;

  @ApiProperty({ type: AppVersionJwtDto })
  jwt: AppVersionJwtDto;

  @ApiProperty({ example: '2026-12-02T12:00:00.000Z', format: 'date-time' })
  timestamp: string;
}

@ApiTags('System')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({ summary: 'Mensagem de boas-vindas da API' })
  @ApiOkResponse({
    description: 'Saudação padrão da API',
    schema: { type: 'string', example: 'Hello World!' },
  })
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('version')
  @ApiOperation({
    summary:
      'Versão, commit e metadados públicos do serviço (sem envelope global)',
  })
  @ApiOkResponse({
    description: 'Informações de build e configuração pública do serviço',
    type: AppVersionResponseDto,
  })
  getVersion(): AppVersionResponseDto {
    return {
      name: 'app-roteiros-core',
      version: '1.0.0',
      commit:
        process.env.RAILWAY_GIT_COMMIT_SHA ||
        process.env.GIT_COMMIT_SHA ||
        'unknown',
      environment: process.env.NODE_ENV || 'production',
      jwt: {
        accessExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
        refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
      },
      timestamp: new Date().toISOString(),
    };
  }
}

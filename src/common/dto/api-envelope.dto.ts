import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApiSuccessEnvelopeDto {
  @ApiProperty({
    example: true,
    description: 'Indica que a requisição foi processada com sucesso',
  })
  success: boolean;

  @ApiPropertyOptional({
    description: 'Payload específico da rota (retornado pelo controller)',
    nullable: true,
  })
  data?: unknown;

  @ApiProperty({
    example: '2026-12-02T12:00:00.000Z',
    format: 'date-time',
    description: 'Timestamp ISO-8601 da resposta',
  })
  timestamp: string;
}

export class ApiErrorResponseDto {
  @ApiProperty({ example: false })
  success: boolean;

  @ApiProperty({
    example: 'BAD_REQUEST',
    description:
      'Código padronizado de erro (ex.: BAD_REQUEST, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT, TOO_MANY_REQUESTS, INTERNAL_SERVER_ERROR ou código de domínio)',
  })
  code: string;

  @ApiProperty({
    description:
      'Mensagem legível do erro (string ou lista de erros de validação)',
    oneOf: [
      { type: 'string', example: 'Dados inválidos' },
      {
        type: 'array',
        items: { type: 'string' },
        example: ['field should not be empty'],
      },
      { type: 'object' },
    ],
  })
  message: string | string[] | Record<string, unknown>;

  @ApiProperty({ example: 400 })
  statusCode: number;

  @ApiProperty({
    example: '2026-12-02T12:00:00.000Z',
    format: 'date-time',
  })
  timestamp: string;

  @ApiProperty({ example: '/trips/123' })
  path: string;
}

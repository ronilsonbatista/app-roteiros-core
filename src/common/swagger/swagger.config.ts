import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import {
  ApiErrorResponseDto,
  ApiSuccessEnvelopeDto,
} from '../dto/api-envelope.dto';

export const GUEST_TOKEN_SECURITY_NAME = 'guest-token';

export const SWAGGER_TITLE = '2GO / AppRoteiros API';
export const SWAGGER_VERSION = '1.0.0';
export const SWAGGER_DESCRIPTION =
  'API do Core 2GO / AppRoteiros (roteiros de viagem com IA, autenticação OTP, checkout, places, home, banco de imagens e painel administrativo). ' +
  'Respostas de sucesso são envelopadas em { success, data, timestamp } pelo GlobalResponseInterceptor (exceto /health, /version e /api*). ' +
  'Respostas de erro seguem o contrato padrão { success: false, code, message, statusCode, timestamp, path } do GlobalExceptionFilter.';

const HTTP_METHODS = [
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'options',
  'head',
] as const;

const ENVELOPE_EXCLUDED_PREFIXES = ['/api', '/health', '/version'];

interface JsonMediaObject {
  schema?: Record<string, unknown>;
  [key: string]: unknown;
}

interface MutableResponseObject {
  description?: string;
  content?: Record<string, JsonMediaObject>;
  $ref?: string;
  [key: string]: unknown;
}

interface MutableOperationObject {
  responses?: Record<string, MutableResponseObject>;
}

export function buildSwaggerConfig() {
  return new DocumentBuilder()
    .setTitle(SWAGGER_TITLE)
    .setDescription(SWAGGER_DESCRIPTION)
    .setVersion(SWAGGER_VERSION)
    .addBearerAuth()
    .addApiKey(
      {
        type: 'apiKey',
        name: 'X-Guest-Token',
        in: 'header',
        description:
          'Chave secreta da jornada anônima obtida em POST /planning-sessions',
      },
      GUEST_TOKEN_SECURITY_NAME,
    )
    .build();
}

export function isEnvelopeExcludedPath(pathKey: string): boolean {
  return ENVELOPE_EXCLUDED_PREFIXES.some(
    (prefix) => pathKey === prefix || pathKey.startsWith(`${prefix}/`),
  );
}

function isAlreadyEnveloped(
  schema: Record<string, unknown> | undefined,
): boolean {
  if (!schema || '$ref' in schema) return false;
  const props = schema.properties as Record<string, unknown> | undefined;
  if (!props) return false;
  return Boolean(props.success && props.data && props.timestamp);
}

function wrapInEnvelopeSchema(
  innerSchema: Record<string, unknown> | undefined,
): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      success: { type: 'boolean', example: true },
      data: innerSchema ?? { nullable: true },
      timestamp: {
        type: 'string',
        format: 'date-time',
        example: '2026-12-02T12:00:00.000Z',
      },
    },
    required: ['success', 'data', 'timestamp'],
  };
}

const ERROR_SCHEMA_REF: Record<string, unknown> = {
  $ref: '#/components/schemas/ApiErrorResponseDto',
};

export function applyGlobalEnvelopeAndErrors(
  document: OpenAPIObject,
): OpenAPIObject {
  if (!document.paths) return document;

  for (const [pathKey, pathItem] of Object.entries(document.paths)) {
    if (!pathItem) continue;
    const excluded = isEnvelopeExcludedPath(pathKey);

    for (const method of HTTP_METHODS) {
      const operation = pathItem[method] as MutableOperationObject | undefined;
      if (!operation || !operation.responses) continue;

      for (const [statusCode, rawResponse] of Object.entries(
        operation.responses,
      )) {
        if (
          !rawResponse ||
          typeof rawResponse !== 'object' ||
          '$ref' in rawResponse
        ) {
          continue;
        }
        const numericStatus = Number(statusCode);

        if (
          !excluded &&
          Number.isInteger(numericStatus) &&
          numericStatus >= 200 &&
          numericStatus < 300 &&
          numericStatus !== 204
        ) {
          const jsonContent = rawResponse.content?.['application/json'];
          const existingSchema = jsonContent?.schema;

          if (!isAlreadyEnveloped(existingSchema)) {
            rawResponse.content = {
              ...(rawResponse.content ?? {}),
              'application/json': {
                ...(jsonContent ?? {}),
                schema: wrapInEnvelopeSchema(existingSchema),
              },
            };
          }
        } else if (
          Number.isInteger(numericStatus) &&
          numericStatus >= 400 &&
          numericStatus < 600
        ) {
          const jsonContent = rawResponse.content?.['application/json'];
          if (!jsonContent?.schema) {
            rawResponse.content = {
              ...(rawResponse.content ?? {}),
              'application/json': {
                ...(jsonContent ?? {}),
                schema: ERROR_SCHEMA_REF,
              },
            };
          }
        }
      }

      if (!operation.responses.default) {
        operation.responses.default = {
          description: 'Erro padrão da API (GlobalExceptionFilter)',
          content: {
            'application/json': {
              schema: ERROR_SCHEMA_REF,
            },
          },
        };
      }
    }
  }

  return document;
}

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = buildSwaggerConfig();
  const document = SwaggerModule.createDocument(app, config, {
    extraModels: [ApiErrorResponseDto, ApiSuccessEnvelopeDto],
  });
  return applyGlobalEnvelopeAndErrors(document);
}

import type { OpenAPIObject } from '@nestjs/swagger';
import {
  GUEST_TOKEN_SECURITY_NAME,
  SWAGGER_TITLE,
  SWAGGER_VERSION,
  applyGlobalEnvelopeAndErrors,
  buildSwaggerConfig,
  isEnvelopeExcludedPath,
} from './swagger.config';

interface TestResponseWithJson {
  content?: {
    'application/json'?: {
      schema?: {
        $ref?: string;
        required?: string[];
        properties?: Record<string, unknown>;
      };
    };
  };
}

describe('swagger.config', () => {
  it('builds unified metadata with bearer and X-Guest-Token security schemes', () => {
    const config = buildSwaggerConfig();

    expect(config.info.title).toBe(SWAGGER_TITLE);
    expect(config.info.version).toBe(SWAGGER_VERSION);
    expect(config.components?.securitySchemes).toHaveProperty('bearer');
    expect(config.components?.securitySchemes).toHaveProperty(
      GUEST_TOKEN_SECURITY_NAME,
      expect.objectContaining({
        type: 'apiKey',
        in: 'header',
        name: 'X-Guest-Token',
      }),
    );
  });

  it('excludes /health, /version and /api* from global response envelope', () => {
    expect(isEnvelopeExcludedPath('/health')).toBe(true);
    expect(isEnvelopeExcludedPath('/version')).toBe(true);
    expect(isEnvelopeExcludedPath('/api')).toBe(true);
    expect(isEnvelopeExcludedPath('/api-json')).toBe(false);
    expect(isEnvelopeExcludedPath('/api/docs')).toBe(true);
    expect(isEnvelopeExcludedPath('/trips/{id}')).toBe(false);
    expect(isEnvelopeExcludedPath('/')).toBe(false);
  });

  it('wraps 2xx responses in { success, data, timestamp } and attaches ApiErrorResponseDto', () => {
    const doc: OpenAPIObject = {
      openapi: '3.0.0',
      info: { title: 'Test', version: '1.0.0' },
      paths: {
        '/trips/{id}': {
          get: {
            responses: {
              '200': {
                description: 'Trip detail',
                content: {
                  'application/json': {
                    schema: {
                      $ref: '#/components/schemas/TripDetailResponseDto',
                    },
                  },
                },
              },
              '404': {
                description: 'Not found',
              },
            },
          },
        },
        '/version': {
          get: {
            responses: {
              '200': {
                description: 'Version',
                content: {
                  'application/json': {
                    schema: {
                      $ref: '#/components/schemas/AppVersionResponseDto',
                    },
                  },
                },
              },
            },
          },
        },
      },
      components: { schemas: {} },
    };

    const result = applyGlobalEnvelopeAndErrors(doc);

    const trip200 = result.paths['/trips/{id}'].get?.responses['200'] as
      | TestResponseWithJson
      | undefined;
    const trip200Schema = trip200?.content?.['application/json']?.schema;
    expect(trip200Schema?.required).toEqual(['success', 'data', 'timestamp']);
    expect(trip200Schema?.properties?.data).toEqual({
      $ref: '#/components/schemas/TripDetailResponseDto',
    });

    const trip404 = result.paths['/trips/{id}'].get?.responses['404'] as
      | TestResponseWithJson
      | undefined;
    expect(trip404?.content?.['application/json']?.schema).toEqual({
      $ref: '#/components/schemas/ApiErrorResponseDto',
    });

    const tripDefault = result.paths['/trips/{id}'].get?.responses.default as
      | TestResponseWithJson
      | undefined;
    expect(tripDefault?.content?.['application/json']?.schema).toEqual({
      $ref: '#/components/schemas/ApiErrorResponseDto',
    });

    // /version must NOT be wrapped in envelope
    const version200 = result.paths['/version'].get?.responses['200'] as
      | TestResponseWithJson
      | undefined;
    expect(version200?.content?.['application/json']?.schema).toEqual({
      $ref: '#/components/schemas/AppVersionResponseDto',
    });
  });
});

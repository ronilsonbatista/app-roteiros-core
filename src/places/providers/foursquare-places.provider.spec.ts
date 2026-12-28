import { of, throwError } from 'rxjs';
import { HttpException, HttpStatus } from '@nestjs/common';
import { FoursquarePlacesProvider } from './foursquare-places.provider';
import { encodeGeoPlaceId } from '../place-provider.util';

describe('FoursquarePlacesProvider', () => {
  const http = { get: jest.fn() };
  const make = () => new FoursquarePlacesProvider(http as any);

  afterEach(() => {
    jest.resetAllMocks();
    delete process.env.FOURSQUARE_API_KEY;
  });

  it('falha claro sem FOURSQUARE_API_KEY e não chama a rede', async () => {
    await expect(make().autocompletePlaces('Roma')).rejects.toMatchObject({
      status: HttpStatus.SERVICE_UNAVAILABLE,
    });
    await expect(make().searchPlaces('Roma')).rejects.toBeInstanceOf(
      HttpException,
    );
    await expect(make().getPlaceDetails('abc')).rejects.toBeInstanceOf(
      HttpException,
    );
    expect(http.get).not.toHaveBeenCalled();
  });

  it('autocomplete de destino usa a API atual e devolve id que não é ChIJ', async () => {
    process.env.FOURSQUARE_API_KEY = 'test-key';
    http.get.mockReturnValue(
      of({
        data: {
          results: [
            {
              type: 'geo',
              text: { primary: 'Roma', secondary: 'Lácio, Itália' },
              geo: {
                name: 'Roma',
                type: 'city',
                cc: 'IT',
                center: { latitude: 41.9, longitude: 12.5 },
              },
            },
          ],
        },
      }),
    );

    const res = await make().autocompletePlaces('Rom');
    expect(res[0].name).toBe('Roma');
    expect(res[0].providerPlaceId.startsWith('ChIJ')).toBe(false);
    expect(res[0].types).toContain('locality');

    const [url, config] = http.get.mock.calls[0];
    expect(url).toBe('https://places-api.foursquare.com/autocomplete');
    expect(url).not.toContain('/v3/');
    expect(config.headers['X-Places-Api-Version']).toBe('2025-06-17');
    expect(config.headers.Authorization).toBe('Bearer test-key');
    expect(config.params.types).toBe('geo');
  });

  it('busca hotel com categoria de hospedagem e converte nota 0-10 para 0-5', async () => {
    process.env.FOURSQUARE_API_KEY = 'test-key';
    http.get.mockReturnValue(
      of({
        data: {
          results: [
            {
              fsq_place_id: 'fsq-hotel-1',
              name: 'Gioberti Hotel',
              latitude: 41.9,
              longitude: 12.5,
              rating: 8.6,
              location: { formatted_address: 'Via Gioberti, Roma' },
              categories: [
                {
                  fsq_category_id: '4bf58dd8d48988d1fa931735',
                  name: 'Hotel',
                },
              ],
            },
          ],
        },
      }),
    );

    const res = await make().searchPlaces('Gioberti', {
      includedType: 'lodging',
      locationBias: { latitude: 41.9, longitude: 12.5 },
    });

    expect(res[0]).toEqual(
      expect.objectContaining({
        provider: 'FOURSQUARE',
        providerPlaceId: 'fsq-hotel-1',
        rating: 4.3,
        types: expect.arrayContaining(['lodging']),
      }),
    );
    const [url, config] = http.get.mock.calls[0];
    expect(url).toBe('https://places-api.foursquare.com/places/search');
    expect(config.params.fsq_category_ids).toContain('4bf58dd8d48988d1fa931735');
    expect(config.params.ll).toBe('41.9,12.5');
  });

  it('details mapeia horário, foto e tips sem endpoint V3', async () => {
    process.env.FOURSQUARE_API_KEY = 'test-key';
    http.get.mockReturnValue(
      of({
        data: {
          fsq_place_id: 'fsq-coliseu',
          name: 'Coliseu',
          latitude: 41.89,
          longitude: 12.49,
          rating: 9.2,
          stats: { total_ratings: 1000 },
          price: 2,
          description: 'Símbolo de Roma.',
          location: { formatted_address: 'Piazza del Colosseo, 1' },
          categories: [{ name: 'Historic Site' }],
          hours: {
            regular: [{ day: 1, open: '0900', close: '1900' }],
          },
          photos: [
            {
              fsq_photo_id: 'photo-1',
              prefix: 'https://fastly.4sqi.net/img/general/',
              suffix: '/abc.jpg',
              width: 800,
              height: 600,
            },
          ],
          tips: [{ text: 'Incrível', created_at: '2026-01-01T00:00:00.000Z' }],
        },
      }),
    );

    const details = await make().getPlaceDetails('fsq-coliseu');
    expect(details).toEqual(
      expect.objectContaining({
        name: 'Coliseu',
        rating: 4.6,
        userRatingsTotal: 1000,
        priceLevelDisplay: '$$',
        editorialSummary: 'Símbolo de Roma.',
        photos: [
          expect.objectContaining({
            photoUri: 'https://fastly.4sqi.net/img/general/1200x1200/abc.jpg',
          }),
        ],
        reviews: [expect.objectContaining({ text: 'Incrível' })],
      }),
    );
    const [url] = http.get.mock.calls[0];
    expect(url).toContain('https://places-api.foursquare.com/places/');
    expect(url).not.toContain('api.foursquare.com/v3');
  });

  it('id de geo resolve coordenada sem novo pedido de details', async () => {
    process.env.FOURSQUARE_API_KEY = 'test-key';
    const id = encodeGeoPlaceId({
      name: 'Roma',
      latitude: 41.9,
      longitude: 12.5,
      geoType: 'city',
      subtitle: 'Itália',
    });
    const details = await make().getPlaceDetails(id);
    expect(details?.latitude).toBe(41.9);
    expect(http.get).not.toHaveBeenCalled();
  });

  it('busca e details caem para campos Pro quando Premium volta 429', async () => {
    process.env.FOURSQUARE_API_KEY = 'test-key';
    const premiumError = {
      response: {
        status: 429,
        data: { message: 'Your account has no API credits remaining.' },
      },
    };
    http.get.mockImplementation((url: string, config: { params?: { fields?: string } }) => {
      if (String(url).includes('/autocomplete')) {
        return of({ data: { results: [] } });
      }
      if (String(config?.params?.fields || '').includes('rating')) {
        return throwError(() => premiumError);
      }
      if (String(url).includes('/places/search')) {
        return of({
          data: {
            results: [
              {
                fsq_place_id: 'fsq-coliseu',
                name: 'Coliseu',
                latitude: 41.89,
                longitude: 12.49,
                location: { formatted_address: 'Piazza del Colosseo, Roma' },
              },
            ],
          },
        });
      }
      return of({
        data: {
          fsq_place_id: 'fsq-coliseu',
          name: 'Coliseu',
          latitude: 41.89,
          longitude: 12.49,
          location: { formatted_address: 'Piazza del Colosseo, Roma' },
        },
      });
    });

    const hits = await make().searchPlaces('Coliseu em Roma');
    expect(hits[0]).toEqual(
      expect.objectContaining({
        providerPlaceId: 'fsq-coliseu',
        name: 'Coliseu',
        latitude: 41.89,
        longitude: 12.49,
      }),
    );
    expect(hits[0].rating).toBeUndefined();

    const details = await make().getPlaceDetails('fsq-coliseu');
    expect(details).toEqual(
      expect.objectContaining({
        name: 'Coliseu',
        formattedAddress: 'Piazza del Colosseo, Roma',
        latitude: 41.89,
      }),
    );
    expect(details?.rating).toBeUndefined();
    expect(details?.photos ?? []).toEqual([]);

    const fieldSets = http.get.mock.calls
      .map((call) => call[1]?.params?.fields)
      .filter(Boolean);
    expect(fieldSets.some((fields: string) => fields.includes('rating'))).toBe(
      true,
    );
    expect(
      fieldSets.some(
        (fields: string) =>
          fields.includes('fsq_place_id') && !fields.includes('rating'),
      ),
    ).toBe(true);
    expect(JSON.stringify(http.get.mock.calls)).not.toContain('googleapis');
  });

  it('erro do provedor vira 502 sem vazar a chave', async () => {
    process.env.FOURSQUARE_API_KEY = 'secret-key-123';
    http.get.mockReturnValue(
      throwError(() => new Error('boom secret-key-123')),
    );

    await expect(make().autocompletePlaces('Rom')).rejects.toBeInstanceOf(
      HttpException,
    );
    await make()
      .autocompletePlaces('Rom')
      .catch((e: HttpException) => {
        expect(JSON.stringify(e.getResponse())).not.toContain('secret-key-123');
      });
  });
});

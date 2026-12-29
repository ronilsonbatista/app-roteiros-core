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

  it('busca hotel com categoria de hospedagem e só campos Pro', async () => {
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
        types: expect.arrayContaining(['lodging']),
      }),
    );
    expect(res[0].rating).toBeUndefined();
    const [url, config] = http.get.mock.calls[0];
    expect(url).toBe('https://places-api.foursquare.com/places/search');
    expect(config.params.fsq_category_ids).toContain('4bf58dd8d48988d1fa931735');
    expect(config.params.ll).toBe('41.9,12.5');
    expect(config.params.fields).toBe(
      'fsq_place_id,name,location,latitude,longitude,categories,website,tel',
    );
    expect(config.params.fields).not.toMatch(/rating|photos|hours|price|tips/);
  });

  it('details pede só campos Pro e não mapeia foto da Foursquare', async () => {
    process.env.FOURSQUARE_API_KEY = 'test-key';
    http.get.mockReturnValue(
      of({
        data: {
          fsq_place_id: 'fsq-coliseu',
          name: 'Coliseu',
          latitude: 41.89,
          longitude: 12.49,
          location: { formatted_address: 'Piazza del Colosseo, 1' },
          categories: [{ name: 'Historic Site' }],
          tel: '+390639967700',
          website: 'https://colosseo.it',
          photos: [
            {
              prefix: 'https://fastly.4sqi.net/img/general/',
              suffix: '/abc.jpg',
            },
          ],
        },
      }),
    );

    const details = await make().getPlaceDetails('fsq-coliseu');
    expect(details).toEqual(
      expect.objectContaining({
        name: 'Coliseu',
        formattedAddress: 'Piazza del Colosseo, 1',
        internationalPhoneNumber: '+390639967700',
        websiteUri: 'https://colosseo.it',
        photos: [],
      }),
    );
    expect(details?.rating).toBeUndefined();
    const [, config] = http.get.mock.calls[0];
    expect(config.params.fields).not.toMatch(/rating|photos|hours|price|tips/);
    expect(JSON.stringify(http.get.mock.calls)).not.toContain('googleapis');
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
        expect(e.getStatus()).toBe(HttpStatus.BAD_GATEWAY);
      });
  });

  it('conta sem crédito falha com mensagem clara e sem campo Premium', async () => {
    process.env.FOURSQUARE_API_KEY = 'secret-key-123';
    http.get.mockReturnValue(
      throwError(() => ({
        response: { status: 402, data: { message: 'no credits' } },
      })),
    );

    await make()
      .searchPlaces('Coliseu Roma')
      .catch((e: HttpException) => {
        expect(e.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expect(e.getResponse()).toEqual(
          expect.objectContaining({
            code: 'PLACES_PROVIDER_NO_CREDIT',
            message:
              'A busca de lugares está indisponível porque o provedor está sem crédito.',
          }),
        );
        expect(JSON.stringify(e.getResponse())).not.toContain('secret-key-123');
      });
    const fields = http.get.mock.calls[0]?.[1]?.params?.fields || '';
    expect(fields).not.toMatch(/rating|photos|hours|price|tips/);
  });

  it('autocomplete e hotel também falham com 503 quando a conta está sem crédito', async () => {
    process.env.FOURSQUARE_API_KEY = 'secret-key-123';
    http.get.mockReturnValue(
      throwError(() => ({
        response: { status: 429, data: { message: 'quota exceeded' } },
      })),
    );

    await make()
      .autocompletePlaces('Roma')
      .catch((e: HttpException) => {
        expect(e.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expect(e.getResponse()).toEqual(
          expect.objectContaining({ code: 'PLACES_PROVIDER_NO_CREDIT' }),
        );
      });
    await make()
      .autocompleteHotels('Artemide', {
        latitude: 41.9,
        longitude: 12.5,
      })
      .catch((e: HttpException) => {
        expect(e.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expect(JSON.stringify(e.getResponse())).not.toContain('secret-key-123');
      });
  });
});

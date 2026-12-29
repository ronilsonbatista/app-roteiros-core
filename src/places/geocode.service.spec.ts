import { of, throwError } from 'rxjs';
import { GeocodeService } from './geocode.service';

describe('GeocodeService', () => {
  const http = { get: jest.fn() };
  const make = () => new GeocodeService(http as any);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('devolve a coordenada do endereço', async () => {
    http.get.mockReturnValue(
      of({
        data: [
          {
            lat: '41.8989282',
            lon: '12.4731178',
            name: 'Piazza Navona',
            display_name: 'Piazza Navona, Roma, Italia',
          },
        ],
      }),
    );

    const hit = await make().geocode('Piazza Navona, Roma');
    expect(hit).toEqual({
      name: 'Piazza Navona',
      formattedAddress: 'Piazza Navona, Roma, Italia',
      latitude: 41.8989282,
      longitude: 12.4731178,
    });
    expect(http.get.mock.calls[0][0]).toContain('nominatim.openstreetmap.org');
  });

  it('não inventa coordenada quando a consulta falha', async () => {
    http.get.mockReturnValue(throwError(() => new Error('offline')));
    await expect(make().geocode('Piazza Navona, Roma')).resolves.toBeNull();
  });
});

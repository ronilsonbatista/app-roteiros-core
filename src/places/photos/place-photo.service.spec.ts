import { of, throwError } from 'rxjs';
import { PlacePhotoService } from './place-photo.service';

describe('PlacePhotoService', () => {
  const http = { get: jest.fn() };
  const prisma = {
    placePhotoCache: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  };
  const media = {
    uploadFile: jest.fn(),
  };

  const make = () =>
    new PlacePhotoService(http as any, prisma as any, media as any);

  const colosseumQuery = {
    name: 'Coliseu',
    latitude: 41.8902,
    longitude: 12.4922,
    providerPlaceId: 'fsq-coliseu',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.placePhotoCache.findUnique.mockResolvedValue(null);
    prisma.placePhotoCache.upsert.mockResolvedValue({});
  });

  function mockHappyPath() {
    http.get.mockImplementation((url: string) => {
      if (String(url).includes('wikipedia.org')) {
        return of({ data: { query: { pages: {} } } });
      }
      if (String(url).includes('wikidata.org') && String(url).includes('api.php')) {
        return of({
          data: {
            search: [
              {
                id: 'Q10285',
                label: 'Coliseu de Roma',
              },
            ],
            entities: {
              Q10285: {
                labels: {
                  pt: { value: 'Coliseu de Roma' },
                  en: { value: 'Colosseum' },
                },
                aliases: {},
                claims: {
                  P18: [
                    {
                      mainsnak: {
                        datavalue: { value: 'Colosseo 2020.jpg' },
                      },
                    },
                  ],
                  P625: [
                    {
                      mainsnak: {
                        datavalue: {
                          value: { latitude: 41.8902, longitude: 12.4922 },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        });
      }
      if (String(url).includes('commons.wikimedia.org')) {
        return of({
          data: {
            query: {
              pages: {
                '1': {
                  imageinfo: [
                    {
                      thumburl:
                        'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/de/Colosseo_2020.jpg/1280px-Colosseo_2020.jpg',
                      thumbwidth: 1280,
                      thumbheight: 960,
                      extmetadata: {
                        LicenseShortName: { value: 'CC BY-SA 4.0' },
                        LicenseUrl: {
                          value: 'https://creativecommons.org/licenses/by-sa/4.0',
                        },
                        UsageTerms: {
                          value: 'Creative Commons Attribution-Share Alike 4.0',
                        },
                        Artist: {
                          value:
                            '<a href="//commons.wikimedia.org/wiki/User:FeaturedPics">FeaturedPics</a>',
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        });
      }
      return of({
        data: Buffer.from('jpeg-bytes'),
        headers: { 'content-type': 'image/jpeg' },
        request: { res: { responseUrl: url } },
      });
    });
    media.uploadFile.mockResolvedValue({
      url: 'https://core.example/uploads/place-photos/colosseo.jpg',
      key: 'place-photos/colosseo.jpg',
    });
  }

  it('grava a miniatura e devolve crédito quando nome e coordenada casam', async () => {
    mockHappyPath();
    const photo = await make().resolvePhoto(colosseumQuery);
    expect(photo?.photoUri).toBe(
      'https://core.example/uploads/place-photos/colosseo.jpg',
    );
    expect(photo?.licenseName).toBe('CC BY-SA 4.0');
    expect(photo?.authorAttributions?.[0]).toEqual(
      expect.objectContaining({
        displayName: 'FeaturedPics',
        uri: expect.stringContaining('commons.wikimedia.org/wiki/File:'),
        photoUri: 'https://creativecommons.org/licenses/by-sa/4.0',
      }),
    );
    expect(media.uploadFile).toHaveBeenCalled();
    expect(prisma.placePhotoCache.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: 'HIT' }),
      }),
    );
  });

  it('não inventa foto quando o Wikidata não casa a coordenada', async () => {
    http.get.mockImplementation((url: string) => {
      if (String(url).includes('wikipedia.org') || String(url).includes('query.wikidata.org')) {
        return of({ data: { query: { pages: {} }, results: { bindings: [] } } });
      }
      if (String(url).includes('wbsearchentities') || String(url).includes('wikidata')) {
        return of({
          data: {
            search: [{ id: 'Q1' }],
            entities: {
              Q1: {
                labels: { en: { value: 'Coliseu' } },
                claims: {
                  P18: [
                    { mainsnak: { datavalue: { value: 'Outro.jpg' } } },
                  ],
                  P625: [
                    {
                      mainsnak: {
                        datavalue: {
                          value: { latitude: 48.85, longitude: 2.35 },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        });
      }
      return of({ data: {} });
    });

    const photo = await make().resolvePhoto(colosseumQuery);
    expect(photo).toBeNull();
    expect(media.uploadFile).not.toHaveBeenCalled();
    expect(prisma.placePhotoCache.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: 'MISS' }),
      }),
    );
  });

  it('não grava MISS quando a Wikimedia responde 429', async () => {
    http.get.mockReturnValue(
      throwError(() => ({ response: { status: 429 } })),
    );
    const photo = await make().resolvePhoto(colosseumQuery);
    expect(photo).toBeNull();
    expect(prisma.placePhotoCache.upsert).not.toHaveBeenCalled();
    expect(media.uploadFile).not.toHaveBeenCalled();
  });

  it('usa o cache de ausência sem nova busca', async () => {
    prisma.placePhotoCache.findUnique.mockResolvedValue({
      status: 'MISS',
      photoUri: null,
      fileName: null,
      widthPx: null,
      heightPx: null,
      authorName: null,
      licenseName: null,
      licenseUrl: null,
      sourcePageUrl: null,
      expiresAt: new Date(Date.now() + 60_000),
    });

    const photo = await make().resolvePhoto(colosseumQuery);
    expect(photo).toBeNull();
    expect(http.get).not.toHaveBeenCalled();
  });

  it('usa o cache de acerto sem nova busca', async () => {
    prisma.placePhotoCache.findUnique.mockResolvedValue({
      status: 'HIT',
      photoUri: 'https://core.example/uploads/place-photos/cached.jpg',
      fileName: 'Colosseo 2020.jpg',
      widthPx: 1200,
      heightPx: 800,
      authorName: 'FeaturedPics',
      licenseName: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      sourcePageUrl:
        'https://commons.wikimedia.org/wiki/File:Colosseo_2020.jpg',
      expiresAt: new Date(Date.now() + 60_000),
    });

    const photo = await make().resolvePhoto(colosseumQuery);
    expect(photo?.photoUri).toContain('cached.jpg');
    expect(http.get).not.toHaveBeenCalled();
  });

  it('acha a foto do Castelo quando a busca em português só devolve o homônimo longe', async () => {
    http.get.mockImplementation((url: string, config?: { params?: Record<string, string> }) => {
      const href = String(url);
      if (href.includes('wikipedia.org')) {
        return of({ data: { query: { pages: { '-1': { missing: '' } } } } });
      }
      if (href.includes('query.wikidata.org')) {
        return of({
          data: {
            results: {
              bindings: [
                { item: { value: 'http://www.wikidata.org/entity/Q486382' } },
              ],
            },
          },
        });
      }
      if (href.includes('wikidata.org') && config?.params?.action === 'wbgetentities') {
        const ids = String(config.params.ids || '');
        const entities: Record<string, unknown> = {};
        if (ids.includes('Q223509')) {
          entities.Q223509 = {
            labels: { pt: { value: "Castel Sant'Angelo" } },
            aliases: {},
            claims: {
              P18: [{ mainsnak: { datavalue: { value: 'Vicolocastello.JPG' } } }],
              P625: [
                {
                  mainsnak: {
                    datavalue: { value: { latitude: 42.4, longitude: 13.0167 } },
                  },
                },
              ],
            },
          };
        }
        if (ids.includes('Q486382')) {
          entities.Q486382 = {
            labels: {
              pt: { value: 'Castelo do Santo Anjo' },
              en: { value: "Castel Sant'Angelo" },
            },
            aliases: {
              pt: [{ value: 'Castelo do Santo Ângelo' }],
            },
            claims: {
              P18: [
                {
                  mainsnak: {
                    datavalue: { value: "Castel Sant'Angelo at Night.jpg" },
                  },
                },
              ],
              P625: [
                {
                  mainsnak: {
                    datavalue: { value: { latitude: 41.903, longitude: 12.4663 } },
                  },
                },
              ],
            },
          };
        }
        return of({ data: { entities } });
      }
      if (href.includes('wikidata.org')) {
        return of({
          data: {
            search: [{ id: 'Q223509', label: "Castel Sant'Angelo" }],
          },
        });
      }
      if (href.includes('commons.wikimedia.org')) {
        return of({
          data: {
            query: {
              pages: {
                '1': {
                  imageinfo: [
                    {
                      thumburl:
                        'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/castelo.jpg',
                      thumbwidth: 1200,
                      thumbheight: 800,
                      extmetadata: {
                        LicenseShortName: { value: 'CC BY-SA 4.0' },
                        LicenseUrl: {
                          value: 'https://creativecommons.org/licenses/by-sa/4.0',
                        },
                        UsageTerms: {
                          value: 'Creative Commons Attribution-Share Alike 4.0',
                        },
                        Artist: { value: 'Autor do Castelo' },
                      },
                    },
                  ],
                },
              },
            },
          },
        });
      }
      return of({
        data: Buffer.from('jpeg-bytes'),
        headers: { 'content-type': 'image/jpeg' },
        request: { res: { responseUrl: href } },
      });
    });
    media.uploadFile.mockResolvedValue({
      url: 'https://core.example/uploads/place-photos/castelo.jpg',
      key: 'place-photos/castelo.jpg',
    });

    const photo = await make().resolvePhoto({
      name: 'Castelo de Santo Ângelo',
      latitude: 41.903,
      longitude: 12.4663,
      providerPlaceId: 'fsq-castelo',
    });

    expect(photo?.photoUri).toBe(
      'https://core.example/uploads/place-photos/castelo.jpg',
    );
    expect(photo?.authorAttributions?.[0]?.displayName).toBe('Autor do Castelo');
    expect(prisma.placePhotoCache.findUnique).toHaveBeenCalledWith({
      where: { cacheKey: 'v2:place:fsq-castelo' },
    });
  });

  it('recusa licença NC e grava ausência de foto', async () => {
    http.get.mockImplementation((url: string) => {
      if (String(url).includes('wikipedia.org') || String(url).includes('query.wikidata.org')) {
        return of({ data: { query: { pages: {} }, results: { bindings: [] } } });
      }
      if (String(url).includes('commons.wikimedia.org')) {
        return of({
          data: {
            query: {
              pages: {
                '1': {
                  imageinfo: [
                    {
                      thumburl:
                        'https://thumb.wikimedia.org/wikipedia/commons/thumb/x.jpg',
                      extmetadata: {
                        LicenseShortName: { value: 'CC BY-NC 4.0' },
                      },
                    },
                  ],
                },
              },
            },
          },
        });
      }
      return of({
        data: {
          search: [{ id: 'Q10285' }],
          entities: {
            Q10285: {
              labels: { pt: { value: 'Coliseu' } },
              claims: {
                P18: [
                  { mainsnak: { datavalue: { value: 'Nc.jpg' } } },
                ],
                P625: [
                  {
                    mainsnak: {
                      datavalue: {
                        value: { latitude: 41.8902, longitude: 12.4922 },
                      },
                    },
                  },
                ],
              },
            },
          },
        },
      });
    });

    const photo = await make().resolvePhoto(colosseumQuery);
    expect(photo).toBeNull();
    expect(media.uploadFile).not.toHaveBeenCalled();
    expect(prisma.placePhotoCache.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: 'MISS' }),
      }),
    );
  });
});

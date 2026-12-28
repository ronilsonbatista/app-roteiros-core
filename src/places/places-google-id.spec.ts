import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { FoursquarePlacesProvider } from './providers/foursquare-places.provider';
import { PlacesService } from './places.service';

describe('PlacesService saved Google place ids', () => {
  const prisma = {
    itineraryItem: { findFirst: jest.fn() },
    tripAccommodation: { findFirst: jest.fn() },
    baseAttraction: { findFirst: jest.fn() },
    baseRestaurant: { findFirst: jest.fn() },
    baseTrip: { findFirst: jest.fn(), findMany: jest.fn() },
    destinationTip: { findFirst: jest.fn() },
  };
  const provider = {
    searchPlaces: jest.fn(),
    getPlaceDetails: jest.fn(),
  };

  let service: PlacesService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        PlacesService,
        { provide: PrismaService, useValue: prisma },
        { provide: FoursquarePlacesProvider, useValue: provider },
      ],
    }).compile();
    service = module.get(PlacesService);
  });

  it('casa id Google salvo por nome e coordenada e não apaga a viagem', async () => {
    prisma.itineraryItem.findFirst.mockResolvedValue({
      title: 'Coliseu',
      location: 'Piazza del Colosseo',
      latitude: 41.89,
      longitude: 12.49,
    });
    provider.searchPlaces.mockResolvedValue([
      {
        providerPlaceId: 'fsq-coliseu',
        name: 'Coliseu',
        latitude: 41.8902,
        longitude: 12.4922,
      },
    ]);
    provider.getPlaceDetails.mockResolvedValue({
      providerPlaceId: 'fsq-coliseu',
      name: 'Coliseu',
      latitude: 41.8902,
      longitude: 12.4922,
      rating: 4.6,
    });

    const details = await service.getPlaceDetails('ChIJcoliseu');

    expect(provider.searchPlaces).toHaveBeenCalledWith(
      'Coliseu, Piazza del Colosseo',
      {
        locationBias: {
          latitude: 41.89,
          longitude: 12.49,
          radiusMeters: 1500,
        },
      },
    );
    expect(provider.getPlaceDetails).toHaveBeenCalledWith('fsq-coliseu');
    expect(details.providerPlaceId).toBe('fsq-coliseu');
    expect(prisma.itineraryItem.findFirst).toHaveBeenCalled();
  });
});

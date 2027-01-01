import { Test, TestingModule } from '@nestjs/testing';
import { TripsService } from './trips.service';
import { PrismaService } from '../prisma/prisma.service';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { isTripLocked } from './trips.util';

import { PlacesService } from '../places/places.service';

describe('TripsService Entitlement & Security Audit (Phase M.1)', () => {
  let service: TripsService;
  let prisma: PrismaService;
  let placesServiceMock: any;

  const mockPrismaService = {
    trip: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    tripAccommodation: {
      upsert: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    tripDay: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    itineraryItem: {
      update: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  beforeEach(async () => {
    placesServiceMock = {
      getPlaceDetails: jest.fn().mockResolvedValue({
        provider: 'GOOGLE',
        providerPlaceId: 'valid-place',
        name: 'Hotel Roma',
        formattedAddress: 'Via Roma, 1',
        latitude: 41.8902,
        longitude: 12.4922,
      }),
      searchPlaces: jest.fn().mockResolvedValue([]),
      geocodeSavedPlace: jest.fn().mockResolvedValue(null),
      alignSavedPlace: jest.fn().mockResolvedValue({ changed: false }),
      manualPlaceFromKnownFields: jest.fn((input: { name: string }) => ({
        providerPlaceId: `manual:${input.name}`,
        name: input.name,
      })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TripsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: PlacesService, useValue: placesServiceMock },
      ],
    }).compile();

    service = module.get<TripsService>(TripsService);
    prisma = module.get<PrismaService>(PrismaService);
    jest.clearAllMocks();
  });

  describe('isTripLocked Policy Unit Tests', () => {
    it('should return true for unpaid product trip', () => {
      const trip = {
        createdFromGuestJourneys: [{ id: 'gj_1' }],
        purchases: [],
        premiumUnlockedAt: null,
      };
      expect(isTripLocked(trip)).toBe(true);
    });

    it('should return false for paid product trip', () => {
      const trip = {
        createdFromGuestJourneys: [{ id: 'gj_1' }],
        purchases: [{ id: 'pur_1' }],
        premiumUnlockedAt: new Date(),
      };
      expect(isTripLocked(trip)).toBe(false);
    });

    it('should return false for normal legacy trip without guest journey or purchases', () => {
      const trip = {
        createdFromGuestJourneys: [],
        purchases: [],
        premiumUnlockedAt: null,
      };
      expect(isTripLocked(trip)).toBe(false);
    });
  });

  describe('findOne Entitlement Control', () => {
    const ownerUserId = 'usr_owner_123';
    const otherUserId = 'usr_other_999';

    const mockUnpaidProductTrip = {
      id: 'trip_unpaid_1',
      userId: ownerUserId,
      title: 'Paris Preview Trip',
      destination: 'Paris',
      premiumUnlockedAt: null,
      createdFromGuestJourneys: [{ id: 'gj_100' }],
      purchases: [],
      participants: [],
      days: [
        {
          id: 'day_1',
          dayNumber: 1,
          title: 'Dia 1 - Chegada',
          items: [{ id: 'item_1_1', title: 'Torre Eiffel' }],
        },
        {
          id: 'day_2',
          dayNumber: 2,
          title: 'Dia 2 - Museu do Louvre',
          items: [{ id: 'item_2_1', title: 'Mona Lisa (Premium)' }],
        },
      ],
    };

    it('1. Owner + Unpaid: every day keeps its items', async () => {
      mockPrismaService.trip.findUnique.mockResolvedValue(mockUnpaidProductTrip);

      const result = await service.findOne(ownerUserId, 'trip_unpaid_1');

      expect(result.days.length).toBe(2);
      expect(result.days[0].items.length).toBe(1);
      expect(result.days[0].items[0].title).toBe('Torre Eiffel');
      expect(result.days[1].items.length).toBe(1);
      expect(result.days[1].items[0].title).toBe('Mona Lisa (Premium)');
    });

    it('2. Owner + PAID: All days and items returned 100%', async () => {
      const mockPaidProductTrip = {
        ...mockUnpaidProductTrip,
        premiumUnlockedAt: new Date(),
        purchases: [{ id: 'pur_paid_1' }],
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(mockPaidProductTrip);

      const result = await service.findOne(ownerUserId, 'trip_unpaid_1');

      expect(result.days[0].items.length).toBe(1);
      expect(result.days[1].items.length).toBe(1);
      expect(result.days[1].items[0].title).toBe('Mona Lisa (Premium)');
    });

    it('3. Legacy Trip: Normal legacy trip returned 100% without entitlement blocking', async () => {
      const mockLegacyTrip = {
        id: 'trip_legacy_1',
        userId: ownerUserId,
        title: 'Minha Viagem Antiga',
        destination: 'Roma',
        premiumUnlockedAt: null,
        createdFromGuestJourneys: [],
        purchases: [],
        participants: [],
        days: [
          { id: 'd1', dayNumber: 1, items: [{ id: 'i1', title: 'Coliseu' }] },
          { id: 'd2', dayNumber: 2, items: [{ id: 'i2', title: 'Vaticano' }] },
        ],
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(mockLegacyTrip);

      const result = await service.findOne(ownerUserId, 'trip_legacy_1');

      expect(result.days[0].items.length).toBe(1);
      expect(result.days[1].items.length).toBe(1);
    });

    it('4. Other User: Non-owner gets ForbiddenException', async () => {
      mockPrismaService.trip.findUnique.mockResolvedValue(mockUnpaidProductTrip);

      await expect(
        service.findOne(otherUserId, 'trip_unpaid_1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('5. Missing coordinates are filled from Places and persisted', async () => {
      const trip = {
        id: 'trip_coords_1',
        userId: ownerUserId,
        title: 'Roma',
        destination: 'Roma',
        premiumUnlockedAt: null,
        createdFromGuestJourneys: [],
        purchases: [],
        participants: [],
        accommodation: null,
        days: [
          {
            id: 'd1',
            dayNumber: 1,
            items: [
              {
                id: 'item_coliseu',
                title: 'Coliseu',
                category: 'TOURIST_ATTRACTION',
                latitude: null,
                longitude: null,
                location: null,
                providerPlaceId: null,
                placeProvider: null,
                googleMapsLink: null,
              },
            ],
          },
        ],
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(trip);
      placesServiceMock.searchPlaces.mockResolvedValue([
        {
          latitude: 41.8902,
          longitude: 12.4922,
          providerPlaceId: 'place-coliseu',
          formattedAddress: 'Piazza del Colosseo',
          googleMapsUri: 'https://maps.google.com/?cid=1',
        },
      ]);

      const result = await service.findOne(ownerUserId, 'trip_coords_1');

      expect(placesServiceMock.searchPlaces).toHaveBeenCalled();
      expect(mockPrismaService.itineraryItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'item_coliseu' },
          data: expect.objectContaining({
            latitude: 41.8902,
            longitude: 12.4922,
          }),
        }),
      );
      expect(result.days[0].items[0].latitude).toBe(41.8902);
      expect(result.days[0].items[0].longitude).toBe(12.4922);
    });

    it('preenche coordenada pelo endereço quando a busca de lugares falha', async () => {
      const trip = {
        id: 'trip_coords_geo',
        userId: ownerUserId,
        title: 'Roma',
        destination: 'Roma',
        premiumUnlockedAt: null,
        createdFromGuestJourneys: [],
        purchases: [],
        participants: [],
        accommodation: null,
        days: [
          {
            id: 'd1',
            dayNumber: 1,
            items: [
              {
                id: 'item_castelo',
                title: 'Castelo de Santo Ângelo',
                category: 'TOURIST_ATTRACTION',
                latitude: null,
                longitude: null,
                location: 'Lungotevere Castello, 50',
                providerPlaceId: null,
                placeProvider: null,
                googleMapsLink: null,
              },
            ],
          },
        ],
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(trip);
      placesServiceMock.searchPlaces.mockRejectedValue(new Error('no credit'));
      placesServiceMock.geocodeSavedPlace.mockResolvedValue({
        name: 'Castelo de Santo Ângelo',
        formattedAddress: 'Lungotevere Castello, 50, Roma',
        latitude: 41.903,
        longitude: 12.4663,
      });

      const result = await service.findOne(ownerUserId, 'trip_coords_geo');

      expect(placesServiceMock.geocodeSavedPlace).toHaveBeenCalled();
      expect(result.days[0].items[0].latitude).toBe(41.903);
      expect(result.days[0].items[0].longitude).toBe(12.4663);
    });

    it('fills lodging coordinates when place search has no credit', async () => {
      const trip = {
        id: 'trip_stay_geo',
        userId: ownerUserId,
        title: 'Roma',
        destination: 'Roma',
        premiumUnlockedAt: null,
        createdFromGuestJourneys: [],
        purchases: [],
        participants: [],
        accommodation: {
          id: 'stay-1',
          name: 'Via Nazionale',
          address:
            'Via Nazionale, 22 · Quartiere Monti Esquilino Viminale Castro Pretorio e dintorni del centro storico · 00184',
          latitude: null,
          longitude: null,
          providerPlaceId: null,
        },
        days: [
          {
            id: 'd2',
            dayNumber: 2,
            items: [],
          },
        ],
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(trip);
      placesServiceMock.searchPlaces.mockRejectedValue(new Error('no credit'));
      placesServiceMock.geocodeSavedPlace.mockImplementation(
        async (query: string) => {
          if (String(query).includes('Via Nazionale, 22')) {
            return {
              name: 'Hotel Artemide',
              formattedAddress: 'Via Nazionale, 22, Roma',
              latitude: 41.9008,
              longitude: 12.4936,
            };
          }
          return null;
        },
      );

      const result = await service.findOne(ownerUserId, 'trip_stay_geo');

      expect(result.accommodation.latitude).toBe(41.9008);
      expect(result.accommodation.longitude).toBe(12.4936);
      expect(mockPrismaService.tripAccommodation.update).toHaveBeenCalled();
    });

    it('repairs a day whose clock was clamped to 23:59', async () => {
      const dinner = {
        id: 'dinner',
        title: 'Jantar',
        category: 'RESTAURANT',
        period: 'night',
        order: 1,
        duration: 120,
        timeLabel: '23:59 - 23:59',
        latitude: 41.89,
        longitude: 12.49,
        tripDayId: 'd1',
      };
      const trip = {
        id: 'trip_clock_1',
        userId: ownerUserId,
        title: 'Roma',
        destination: 'Roma',
        premiumUnlockedAt: new Date(),
        createdFromGuestJourneys: [],
        purchases: [{ id: 'pur_1' }],
        participants: [],
        accommodation: null,
        days: [{ id: 'd1', dayNumber: 1, items: [dinner] }],
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(trip);
      mockPrismaService.itineraryItem.findMany.mockImplementation(async () => [
        { ...dinner },
      ]);
      mockPrismaService.itineraryItem.update.mockImplementation(
        async ({ where, data }: { where: { id: string }; data: { timeLabel?: string } }) => {
          if (where.id === dinner.id && data.timeLabel) {
            dinner.timeLabel = data.timeLabel;
          }
          return { ...dinner, ...data };
        },
      );

      const result = await service.findOne(ownerUserId, 'trip_clock_1');

      expect(result.days[0].items[0].timeLabel).toBe('19:30 - 21:30');
    });

    it('6. A stop pinned far from the trip is moved back to the destination', async () => {
      const trip = {
        id: 'trip_coords_far',
        userId: ownerUserId,
        title: 'Roma',
        destination: 'Roma',
        premiumUnlockedAt: null,
        createdFromGuestJourneys: [],
        purchases: [],
        participants: [],
        accommodation: {
          id: 'stay-1',
          name: 'Hotel Artemide',
          address: 'Via Nazionale',
          latitude: 41.9028,
          longitude: 12.4964,
          providerPlaceId: null,
        },
        days: [
          {
            id: 'd1',
            dayNumber: 1,
            items: [
              {
                id: 'item_cafe',
                title: 'D’Angelo Caffè',
                category: 'CAFE',
                latitude: 41.9,
                longitude: 12.48,
                location: 'Roma',
                providerPlaceId: null,
                placeProvider: null,
                googleMapsLink: null,
              },
              {
                id: 'item_far',
                title: 'ROMA RISTORANTE',
                category: 'RESTAURANT',
                latitude: 40.7128,
                longitude: -74.006,
                location: null,
                providerPlaceId: null,
                placeProvider: null,
                googleMapsLink: null,
              },
            ],
          },
        ],
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(trip);
      placesServiceMock.searchPlaces.mockResolvedValue([
        {
          latitude: 41.895,
          longitude: 12.47,
          providerPlaceId: 'place-roma-ristorante',
          formattedAddress: 'Roma',
          googleMapsUri: 'https://maps.google.com/?cid=2',
        },
      ]);

      const result = await service.findOne(ownerUserId, 'trip_coords_far');

      expect(mockPrismaService.itineraryItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'item_far' },
          data: expect.objectContaining({
            latitude: 41.895,
            longitude: 12.47,
          }),
        }),
      );
      expect(result.days[0].items[1].latitude).toBe(41.895);
      expect(result.days[0].items[1].longitude).toBe(12.47);
    });

    it('7. A far stop is repaired when the biased Places search fails', async () => {
      const trip = {
        id: 'trip_coords_retry',
        userId: ownerUserId,
        title: 'Roma',
        destination: 'Roma',
        premiumUnlockedAt: null,
        createdFromGuestJourneys: [],
        purchases: [],
        participants: [],
        accommodation: {
          id: 'stay-1',
          name: 'Hotel Artemide',
          address: 'Via Nazionale',
          latitude: 41.9028,
          longitude: 12.4964,
          providerPlaceId: null,
        },
        days: [
          {
            id: 'd1',
            dayNumber: 1,
            items: [
              {
                id: 'item_far_retry',
                title: 'ROMA RISTORANTE',
                category: 'RESTAURANT',
                latitude: 40.7128,
                longitude: -74.006,
                location: null,
                providerPlaceId: null,
                placeProvider: null,
                googleMapsLink: null,
              },
            ],
          },
        ],
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(trip);
      placesServiceMock.searchPlaces.mockImplementation(
        async (_query: string, opts?: { locationBias?: unknown }) => {
          if (opts?.locationBias) {
            throw new Error('bias rejected');
          }
          return [
            {
              latitude: 41.895,
              longitude: 12.47,
              providerPlaceId: 'place-roma-ristorante',
              formattedAddress: 'Roma',
            },
          ];
        },
      );

      const result = await service.findOne(ownerUserId, 'trip_coords_retry');
      expect(result.days[0].items[0].latitude).toBe(41.895);
      expect(result.days[0].items[0].longitude).toBe(12.47);
    });

    it('8. A Paris stop stays in Paris when the stay is in Rome', async () => {
      const louvre = {
        id: 'item_louvre',
        title: 'Museu do Louvre',
        category: 'MUSEUM',
        latitude: 48.8606,
        longitude: 2.3376,
        location: 'Paris',
        providerPlaceId: null,
        placeProvider: null,
        googleMapsLink: null,
      };
      const trip = {
        id: 'trip_roma_paris',
        userId: ownerUserId,
        title: 'Roma e Paris',
        destination: 'Roma',
        preferences: {
          destinations: [
            {
              name: 'Roma',
              arrivalDate: '2026-12-20',
              departureDate: '2026-12-23',
            },
            {
              name: 'Paris',
              arrivalDate: '2026-12-23',
              departureDate: '2026-12-27',
            },
          ],
        },
        premiumUnlockedAt: null,
        createdFromGuestJourneys: [],
        purchases: [],
        participants: [],
        accommodation: {
          id: 'stay-rome',
          name: 'Hotel Artemide',
          address: 'Via Nazionale',
          latitude: 41.9028,
          longitude: 12.4964,
          providerPlaceId: null,
        },
        days: [
          {
            id: 'd1',
            dayNumber: 1,
            date: new Date('2026-12-21T00:00:00.000Z'),
            items: [
              {
                id: 'item_coliseu',
                title: 'Coliseu',
                category: 'TOURIST_ATTRACTION',
                latitude: 41.8902,
                longitude: 12.4922,
                location: 'Roma',
                providerPlaceId: null,
                placeProvider: null,
                googleMapsLink: null,
              },
            ],
          },
          {
            id: 'd4',
            dayNumber: 4,
            date: new Date('2026-12-25T00:00:00.000Z'),
            items: [louvre],
          },
        ],
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(trip);
      placesServiceMock.searchPlaces.mockImplementation(async (query: string) => {
        const text = String(query || '').toLowerCase();
        if (text.includes('paris') || text.includes('louvre')) {
          return [
            {
              latitude: 48.8566,
              longitude: 2.3522,
              providerPlaceId: 'place-paris',
              formattedAddress: 'Paris',
            },
          ];
        }
        return [
          {
            latitude: 41.8902,
            longitude: 12.4922,
            providerPlaceId: 'place-rome',
            formattedAddress: 'Roma',
          },
        ];
      });

      const result = await service.findOne(ownerUserId, 'trip_roma_paris');

      expect(result.days[1].items[0].latitude).toBe(48.8606);
      expect(result.days[1].items[0].longitude).toBe(2.3376);
      expect(mockPrismaService.itineraryItem.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'item_louvre' },
        }),
      );
    });
  });

  describe('Trip Accommodation Management (Phase 3)', () => {
    it('should upsert accommodation for trip owner and validate Place ID', async () => {
      const mockTrip = {
        id: 'trip_acc_1',
        userId: 'owner_user',
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(mockTrip);
      mockPrismaService.tripAccommodation.upsert.mockResolvedValue({
        id: 'acc_1',
        name: 'Hotel Roma',
        providerPlaceId: 'valid-place',
      });
      mockPrismaService.tripDay.findFirst.mockResolvedValue(null);

      const result = await service.upsertAccommodation(
        { userId: 'owner_user' },
        'trip_acc_1',
        {
          name: 'Hotel Roma',
          providerPlaceId: 'valid-place',
        },
      );

      expect(mockPrismaService.tripAccommodation.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tripId: 'trip_acc_1' },
          create: expect.objectContaining({
            name: 'Hotel Roma',
            providerPlaceId: 'valid-place',
          }),
        }),
      );
      expect(result.id).toBe('acc_1');
    });

    it('should persist date-only trip dates as Date objects', async () => {
      mockPrismaService.trip.create.mockResolvedValue({ id: 'trip_dates' });

      await service.create('usr_owner_123', {
        title: 'Paris',
        destination: 'Paris',
        startDate: '2027-08-01',
        endDate: '2027-08-03',
      });

      expect(mockPrismaService.trip.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          startDate: new Date('2027-08-01T00:00:00.000Z'),
          endDate: new Date('2027-08-03T00:00:00.000Z'),
          userId: 'usr_owner_123',
        }),
      });
    });

    it('should geocode a manual address that arrives without coordinates', async () => {
      mockPrismaService.trip.findUnique.mockResolvedValue({
        id: 'trip_acc_1',
        userId: 'owner_user',
        destination: 'Roma',
      });
      placesServiceMock.geocodeSavedPlace.mockResolvedValue({
        providerPlaceId: 'manual-place',
        name: 'Via Nazionale',
        formattedAddress: 'Via Nazionale, 22, Roma',
        latitude: 41.901,
        longitude: 12.494,
      });
      mockPrismaService.tripAccommodation.upsert.mockResolvedValue({
        id: 'acc_manual',
        latitude: 41.901,
        longitude: 12.494,
      });
      mockPrismaService.tripDay.findFirst.mockResolvedValue(null);

      await service.upsertAccommodation(
        { userId: 'owner_user' },
        'trip_acc_1',
        {
          name: 'Via Nazionale',
          address: 'Via Nazionale, 22 · Centro · 00184',
          neighborhood: 'Centro',
          zipCode: '00184',
        },
      );

      expect(placesServiceMock.geocodeSavedPlace).toHaveBeenCalled();
      expect(mockPrismaService.tripAccommodation.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            latitude: 41.901,
            longitude: 12.494,
            providerPlaceId: 'manual-place',
          }),
        }),
      );
    });

    it('should forbid non-owner non-admin from modifying accommodation', async () => {
      const mockTrip = {
        id: 'trip_acc_1',
        userId: 'owner_user',
      };
      mockPrismaService.trip.findUnique.mockResolvedValue(mockTrip);

      await expect(
        service.upsertAccommodation(
          { userId: 'intruder_user' },
          'trip_acc_1',
          { name: 'Hotel Fake' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});

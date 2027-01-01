import { Test, TestingModule } from '@nestjs/testing';
import { ItineraryService } from './itinerary.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlacesService } from '../places/places.service';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { BaseTripStatus, ItineraryCategory, TicketStatus, TransitMode } from '@prisma/client';

describe('ItineraryService (Phase 3 Controls & Substitutions)', () => {
  let service: ItineraryService;
  let prismaMock: any;
  let placesServiceMock: any;

  beforeEach(async () => {
    prismaMock = {
      itineraryItem: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      trip: {
        update: jest.fn(),
      },
      tripDay: {
        findUnique: jest.fn(),
      },
      baseTrip: {
        findMany: jest.fn(),
      },
      $transaction: jest.fn((promises) => Promise.all(promises)),
    };

    placesServiceMock = {
      getPlaceDetails: jest.fn().mockImplementation((placeId: string) => {
        if (placeId === 'fake-id') {
          return Promise.reject(new NotFoundException('Place not found'));
        }
        return Promise.resolve({
          provider: 'GOOGLE',
          providerPlaceId: placeId,
          name: 'Coliseu Romano',
          formattedAddress: 'Piazza del Colosseo, 1, 00184 Roma',
          rating: 4.8,
          userRatingsTotal: 345000,
          googleMapsUri: 'https://maps.google.com/?cid=123',
          priceLevel: 'PRICE_LEVEL_MODERATE',
          priceLevelDisplay: '$$',
          openingHoursText: '09:00-19:00',
          editorialSummary: 'O maior anfiteatro do mundo.',
          photos: [
            {
              name: 'places/x/photos/y',
              photoUri: 'https://lh3.googleusercontent.com/photo',
            },
          ],
          reviews: [
            {
              rating: 4,
              text: 'Experiência incrível',
              authorName: 'Rachel Mendonça',
            },
          ],
          latitude: 41.8902,
          longitude: 12.4922,
        });
      }),
      searchPlaces: jest.fn().mockResolvedValue([
        {
          name: 'Panteão de Roma',
          formattedAddress: 'Piazza della Rotonda, 00186 Roma',
          providerPlaceId: 'place-panteao',
          rating: 4.8,
          userRatingsTotal: 120000,
        },
      ]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ItineraryService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: PlacesService, useValue: placesServiceMock },
      ],
    }).compile();

    service = module.get<ItineraryService>(ItineraryService);
    jest.clearAllMocks();
  });

  describe('findOne (Verified Item Detail)', () => {
    it('should return item with verified Google Places data when providerPlaceId exists', async () => {
      const mockItem = {
        id: 'item-coliseu',
        title: 'Coliseu',
        providerPlaceId: 'place-coliseu',
        ticketStatus: TicketStatus.TICKET_REQUIRED,
        tripDay: {
          dayNumber: 1,
          trip: { userId: 'user-1', createdFromGuestJourneys: [], purchases: [] },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);

      const result = await service.findOne({ userId: 'user-1' }, 'item-coliseu');

      expect(result.verifiedDetails).toEqual(
        expect.objectContaining({
          name: 'Coliseu Romano',
          rating: 4.8,
          formattedAddress: expect.any(String),
          priceLevelDisplay: '$$',
          openingHoursText: '09:00-19:00',
          photos: expect.arrayContaining([
            expect.objectContaining({
              photoUri: 'https://lh3.googleusercontent.com/photo',
            }),
          ]),
          reviews: expect.arrayContaining([
            expect.objectContaining({ authorName: 'Rachel Mendonça' }),
          ]),
        }),
      );
      expect(result.ticketStatus).toBe(TicketStatus.TICKET_REQUIRED);
    });

    it('devolve a foto gravada da refeição escolhida', async () => {
      prismaMock.itineraryItem.findUnique.mockResolvedValue({
        id: 'item-margutta',
        title: 'Ristorante Il Margutta RistorArte',
        description: 'Vegetariano',
        location: 'Via Margutta, 118, Roma',
        latitude: 41.909,
        longitude: 12.479,
        category: 'RESTAURANT',
        providerPlaceId: 'fsq-margutta',
        externalLink: 'https://core.example/uploads/place-photos/margutta.jpg',
        tripDay: {
          dayNumber: 1,
          trip: {
            userId: 'user-1',
            createdFromGuestJourneys: [],
            purchases: [],
          },
        },
      });
      placesServiceMock.getPlaceDetails.mockRejectedValue(
        new Error('provider down'),
      );

      const result = await service.findOne(
        { userId: 'user-1' },
        'item-margutta',
      );

      expect(result.imageUrl).toBe(
        'https://core.example/uploads/place-photos/margutta.jpg',
      );
      expect(result.verifiedDetails.photos).toEqual([
        expect.objectContaining({
          photoUri: 'https://core.example/uploads/place-photos/margutta.jpg',
        }),
      ]);
    });

    it('devolve o lugar salvo quando o item não tem providerPlaceId', async () => {
      const mockItem = {
        id: 'item-plain',
        title: 'Caminhada',
        location: 'Piazza Navona, Roma',
        latitude: 41.8989,
        longitude: 12.4731,
        providerPlaceId: null,
        tripDay: {
          dayNumber: 1,
          trip: { userId: 'user-1', createdFromGuestJourneys: [], purchases: [] },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);

      const result = await service.findOne({ userId: 'user-1' }, 'item-plain');

      expect(result.verifiedDetails).toEqual(
        expect.objectContaining({
          name: 'Caminhada',
          formattedAddress: 'Piazza Navona, Roma',
          latitude: 41.8989,
          longitude: 12.4731,
        }),
      );
    });

    it('não usa detalhe de outro lugar quando o nome salvo é outro', async () => {
      prismaMock.itineraryItem.findUnique.mockResolvedValue({
        id: 'item-regoli',
        title: 'Pasticceria Regoli',
        description: 'O Coliseu é um dos símbolos mais icônicos de Roma.',
        location: 'Piazza del Colosseo, 1',
        latitude: 41.8902,
        longitude: 12.4922,
        category: 'RESTAURANT',
        providerPlaceId: 'place-coliseu',
        tripDay: {
          dayNumber: 1,
          trip: {
            userId: 'user-1',
            destination: 'Roma',
            createdFromGuestJourneys: [],
            purchases: [],
          },
        },
      });
      placesServiceMock.alignSavedPlace = jest.fn().mockResolvedValue({
        location: 'Via dello Statuto, 60, Roma',
        description: null,
        latitude: 41.8949,
        longitude: 12.5009,
        providerPlaceId: null,
        changed: true,
      });
      prismaMock.itineraryItem.update.mockResolvedValue({});

      const result = await service.findOne({ userId: 'user-1' }, 'item-regoli');

      expect(result.title).toBe('Pasticceria Regoli');
      expect(result.location).toBe('Via dello Statuto, 60, Roma');
      expect(result.description).toBeNull();
      expect(result.latitude).toBe(41.8949);
      expect(result.verifiedDetails.name).toBe('Pasticceria Regoli');
      expect(result.verifiedDetails.formattedAddress).toBe(
        'Via dello Statuto, 60, Roma',
      );
    });

    it('anexa foto e crédito quando o Core já tem a imagem do lugar', async () => {
      prismaMock.itineraryItem.findUnique.mockResolvedValue({
        id: 'item-campo',
        title: "Campo de' Fiori",
        description: 'Mercado',
        location: 'Campo de\' Fiori, Roma',
        latitude: 41.8956,
        longitude: 12.4722,
        category: 'TOURIST_ATTRACTION',
        providerPlaceId: 'ChIJcampo',
        tripDay: {
          dayNumber: 1,
          trip: { userId: 'user-1', createdFromGuestJourneys: [], purchases: [] },
        },
      });
      placesServiceMock.getPlaceDetails.mockRejectedValue(new Error('provider down'));
      placesServiceMock.resolveFreePhoto = jest.fn().mockResolvedValue({
        name: 'Campo de Fiori.jpg',
        photoUri: 'https://core.example/uploads/place-photos/campo.jpg',
        licenseName: 'CC BY-SA 4.0',
        authorAttributions: [
          {
            displayName: 'Autor',
            uri: 'https://commons.wikimedia.org/wiki/File:Campo.jpg',
            photoUri: 'https://creativecommons.org/licenses/by-sa/4.0',
          },
        ],
      });

      const result = await service.findOne({ userId: 'user-1' }, 'item-campo');

      expect(result.verifiedDetails.photos).toEqual([
        expect.objectContaining({
          photoUri: 'https://core.example/uploads/place-photos/campo.jpg',
          authorAttributions: [
            expect.objectContaining({ displayName: 'Autor' }),
          ],
        }),
      ]);
    });

    it('devolve site e mapa já gravados, sem inventar avaliação', async () => {
      prismaMock.itineraryItem.findUnique.mockResolvedValue({
        id: 'item-enzo',
        title: 'Trattoria Da Enzo al 29',
        description: 'Carbonara',
        location: 'Via dei Vascellari, 29',
        latitude: 41.888,
        longitude: 12.478,
        category: 'RESTAURANT',
        providerPlaceId: null,
        externalLink: 'https://www.enzoal29.com/',
        googleMapsLink: 'https://maps.google.com/?q=41.888,12.478',
        tripDay: {
          dayNumber: 1,
          trip: { userId: 'user-1', createdFromGuestJourneys: [], purchases: [] },
        },
      });

      const result = await service.findOne({ userId: 'user-1' }, 'item-enzo');

      expect(result.verifiedDetails.websiteUri).toBe('https://www.enzoal29.com/');
      expect(result.verifiedDetails.googleMapsUri).toBe(
        'https://maps.google.com/?q=41.888,12.478',
      );
      expect(result.verifiedDetails.reviews).toEqual([]);
    });

    it('não usa a foto da refeição fixada como site', async () => {
      prismaMock.itineraryItem.findUnique.mockResolvedValue({
        id: 'item-enzo-foto',
        title: 'Trattoria Da Enzo al 29',
        description: 'Carbonara',
        location: 'Via dei Vascellari, 29',
        latitude: 41.888,
        longitude: 12.478,
        category: 'RESTAURANT',
        providerPlaceId: null,
        externalLink: 'https://cdn.example/enzo.jpg',
        googleMapsLink: null,
        tripDay: {
          dayNumber: 1,
          trip: { userId: 'user-1', createdFromGuestJourneys: [], purchases: [] },
        },
      });

      const result = await service.findOne({ userId: 'user-1' }, 'item-enzo-foto');

      expect(result.verifiedDetails.websiteUri).toBeUndefined();
      expect(result.verifiedDetails.googleMapsUri).toContain('google.com/maps');
      expect(result.verifiedDetails.reviews).toEqual([]);
    });

    it('lets an accepted guest open the itinerary item', async () => {
      const mockItem = {
        id: 'item-guest',
        title: 'Coliseu',
        providerPlaceId: null,
        tripDay: {
          dayNumber: 1,
          trip: {
            userId: 'user-owner',
            createdFromGuestJourneys: [],
            purchases: [],
            participants: [
              { accepted: true, acceptedById: 'user-guest' },
            ],
          },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);

      const result = await service.findOne(
        { userId: 'user-guest' },
        'item-guest',
      );

      expect(result.title).toBe('Coliseu');
    });

    it('rejects a user who is neither owner nor accepted guest', async () => {
      const mockItem = {
        id: 'item-guest',
        title: 'Coliseu',
        providerPlaceId: null,
        tripDay: {
          dayNumber: 1,
          trip: {
            userId: 'user-owner',
            createdFromGuestJourneys: [],
            purchases: [],
            participants: [],
          },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);

      await expect(
        service.findOne({ userId: 'user-stranger' }, 'item-guest'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('update (Duration & Schedule Recalculation)', () => {
    it('should update duration and recalculate subsequent day timeLabels', async () => {
      const mockItem = {
        id: 'item-1',
        tripDayId: 'day-1',
        duration: 60,
        tripDay: {
          dayNumber: 1,
          trip: { userId: 'user-1', createdFromGuestJourneys: [], purchases: [] },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);
      prismaMock.itineraryItem.findMany.mockResolvedValue([
        { id: 'item-1', timeLabel: '09:00 - 10:00', duration: 90, transitDurationMinutes: 15 },
        { id: 'item-2', timeLabel: '10:15 - 11:15', duration: 60, transitDurationMinutes: 10 },
      ]);
      prismaMock.itineraryItem.update.mockResolvedValue({ id: 'item-1', duration: 90 });

      await service.update({ userId: 'user-1' }, 'item-1', { duration: 90 });

      expect(prismaMock.itineraryItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'item-1' },
          data: expect.objectContaining({ duration: 90, isUserModified: true }),
        }),
      );
    });
  });

  describe('reorder', () => {
    it('moves an item onto the neighbor order and renumbers the day', async () => {
      const mockItem = {
        id: 'item-2',
        order: 2,
        tripDayId: 'day-1',
        tripDay: {
          dayNumber: 1,
          trip: { userId: 'user-1', createdFromGuestJourneys: [], purchases: [] },
        },
      };
      prismaMock.itineraryItem.findUnique
        .mockResolvedValueOnce(mockItem)
        .mockResolvedValueOnce({ id: 'item-2', order: 1 });
      prismaMock.itineraryItem.findMany.mockResolvedValue([
        { id: 'item-1', order: 1 },
        { id: 'item-2', order: 2 },
        { id: 'item-3', order: 3 },
      ]);
      prismaMock.itineraryItem.update.mockImplementation(({ where, data }) =>
        Promise.resolve({ id: where.id, order: data.order }),
      );
      prismaMock.tripDay.findUnique.mockResolvedValue({
        id: 'day-1',
        dayNumber: 1,
        trip: { accommodation: null },
        items: [],
      });

      const result = await service.reorder({ userId: 'user-1' }, 'item-2', { order: 1 });

      expect(result).toEqual({ id: 'item-2', order: 1 });
      expect(prismaMock.itineraryItem.update).toHaveBeenCalledWith({
        where: { id: 'item-2' },
        data: { order: 1 },
      });
      expect(prismaMock.itineraryItem.update).toHaveBeenCalledWith({
        where: { id: 'item-1' },
        data: { order: 2 },
      });
    });
  });

  describe('remove', () => {
    it('renumbers the remaining items after a delete', async () => {
      const mockItem = {
        id: 'item-1',
        order: 1,
        tripDayId: 'day-1',
        tripDay: {
          dayNumber: 1,
          trip: { userId: 'user-1', createdFromGuestJourneys: [], purchases: [] },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);
      prismaMock.itineraryItem.delete.mockResolvedValue(mockItem);
      prismaMock.itineraryItem.findMany.mockResolvedValue([
        { id: 'item-2', order: 2, timeLabel: '12:00 - 13:00', duration: 60 },
        { id: 'item-3', order: 3, timeLabel: '14:00 - 15:00', duration: 60 },
      ]);
      prismaMock.itineraryItem.update.mockImplementation(({ where, data }) =>
        Promise.resolve({ id: where.id, ...data }),
      );
      prismaMock.tripDay.findUnique.mockResolvedValue({
        id: 'day-1',
        dayNumber: 1,
        trip: { accommodation: null },
        items: [],
      });

      const result = await service.remove({ userId: 'user-1' }, 'item-1');

      expect(result).toEqual(mockItem);
      expect(prismaMock.itineraryItem.update).toHaveBeenCalledWith({
        where: { id: 'item-2' },
        data: { order: 1 },
      });
      expect(prismaMock.itineraryItem.update).toHaveBeenCalledWith({
        where: { id: 'item-3' },
        data: { order: 2 },
      });
    });
  });

  describe('getAlternatives & substitute (Swap Quota)', () => {
    it('should return alternatives from published base trips and Places with current quota', async () => {
      const mockItem = {
        id: 'item-swap-1',
        title: 'Atração Atual',
        category: ItineraryCategory.TOURIST_ATTRACTION,
        tripDayId: 'day-1',
        tripDay: {
          dayNumber: 1,
          trip: {
            id: 'trip-1',
            userId: 'user-1',
            destination: 'Roma',
            allowedSwapsCount: 4,
            usedSwapsCount: 1,
            createdFromGuestJourneys: [],
            purchases: [],
          },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);
      prismaMock.itineraryItem.findMany.mockResolvedValue([{ title: 'Atração Atual' }]);
      prismaMock.baseTrip.findMany.mockResolvedValue([
        {
          id: 'base-1',
          days: [
            {
              attractions: [
                {
                  id: 'attr-1',
                  name: 'Fórum Romano',
                  category: ItineraryCategory.TOURIST_ATTRACTION,
                  address: 'Via dei Fori Imperiali',
                  providerPlaceId: 'place-forum',
                  requiresTicket: true,
                  duration: 90,
                  goodForKids: true,
                  goodForRainyDays: false,
                  accessibility: 'rampas',
                },
                {
                  id: 'attr-2',
                  name: 'Museu do Vaticano',
                  category: ItineraryCategory.MUSEUM,
                  address: 'Vaticano',
                  providerPlaceId: 'place-vat',
                  requiresTicket: true,
                  duration: 180,
                  goodForKids: false,
                  goodForRainyDays: true,
                  accessibility: 'elevadores',
                },
              ],
            },
          ],
        },
      ]);

      const result = await service.getAlternatives({ userId: 'user-1' }, 'item-swap-1');

      expect(result.quota).toEqual({
        allowedSwapsCount: 4,
        usedSwapsCount: 1,
        remainingSwaps: 3,
      });
      expect(result.items.some((i: any) => i.title === 'Fórum Romano')).toBe(true);
      expect(result.items.some((i: any) => i.title === 'Panteão de Roma')).toBe(true);
      expect(result.facets.categories.length).toBeGreaterThan(0);
      expect(result.items.find((i: any) => i.title === 'Fórum Romano')).toMatchObject({
        accessible: true,
        goodForKids: true,
        goodForRainyDays: false,
      });
    });

    it('should filter alternatives by Filtrar por query params', async () => {
      const mockItem = {
        id: 'item-swap-1',
        title: 'Atração Atual',
        category: ItineraryCategory.TOURIST_ATTRACTION,
        tripDayId: 'day-1',
        tripDay: {
          dayNumber: 1,
          trip: {
            id: 'trip-1',
            userId: 'user-1',
            destination: 'Roma',
            allowedSwapsCount: 4,
            usedSwapsCount: 0,
            createdFromGuestJourneys: [],
            purchases: [],
          },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);
      prismaMock.itineraryItem.findMany.mockResolvedValue([{ title: 'Atração Atual' }]);
      prismaMock.baseTrip.findMany.mockResolvedValue([
        {
          id: 'base-1',
          days: [
            {
              attractions: [
                {
                  id: 'attr-1',
                  name: 'Fórum Romano',
                  category: ItineraryCategory.TOURIST_ATTRACTION,
                  address: 'Via dei Fori Imperiali',
                  providerPlaceId: 'place-forum',
                  requiresTicket: true,
                  duration: 90,
                  cost: 16,
                  goodForKids: true,
                  goodForRainyDays: false,
                  accessibility: null,
                },
                {
                  id: 'attr-2',
                  name: 'Museu do Vaticano',
                  category: ItineraryCategory.MUSEUM,
                  address: 'Vaticano',
                  providerPlaceId: 'place-vat',
                  requiresTicket: true,
                  duration: 180,
                  cost: 20,
                  goodForKids: false,
                  goodForRainyDays: true,
                  accessibility: 'elevadores',
                },
              ],
            },
          ],
        },
      ]);
      placesServiceMock.searchPlaces.mockResolvedValue([]);

      const rainy = await service.getAlternatives(
        { userId: 'user-1' },
        'item-swap-1',
        { goodForRainyDays: true },
      );
      expect(rainy.items.map((i: any) => i.title)).toEqual(['Museu do Vaticano']);

      const museum = await service.getAlternatives(
        { userId: 'user-1' },
        'item-swap-1',
        { category: ItineraryCategory.MUSEUM },
      );
      expect(museum.items.map((i: any) => i.title)).toEqual(['Museu do Vaticano']);

      const freeOnly = await service.getAlternatives(
        { userId: 'user-1' },
        'item-swap-1',
        { free: true, paid: false },
      );
      expect(freeOnly.items).toEqual([]);

      const kidsAccessible = await service.getAlternatives(
        { userId: 'user-1' },
        'item-swap-1',
        { goodForKids: true, accessible: true },
      );
      expect(kidsAccessible.items).toEqual([]);
    });

    it('searches alternatives in the city of a later multi-destination day', async () => {
      const mockItem = {
        id: 'item-louvre',
        title: 'Museu do Louvre',
        category: ItineraryCategory.MUSEUM,
        tripDayId: 'day-paris',
        latitude: 48.8606,
        longitude: 2.3376,
        tripDay: {
          id: 'day-paris',
          dayNumber: 4,
          date: new Date('2026-12-25T00:00:00.000Z'),
          trip: {
            id: 'trip-roma-paris',
            userId: 'user-1',
            destination: 'Roma',
            allowedSwapsCount: 4,
            usedSwapsCount: 0,
            createdFromGuestJourneys: [],
            purchases: [],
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
            accommodation: {
              latitude: 41.9028,
              longitude: 12.4964,
            },
          },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);
      prismaMock.itineraryItem.findMany.mockResolvedValue([
        { title: 'Museu do Louvre', latitude: 48.8606, longitude: 2.3376 },
      ]);
      prismaMock.baseTrip.findMany.mockResolvedValue([]);
      placesServiceMock.searchPlaces.mockResolvedValue([
        {
          name: 'Musée d’Orsay',
          formattedAddress: 'Paris',
          providerPlaceId: 'place-orsay',
          latitude: 48.86,
          longitude: 2.3266,
        },
      ]);

      const result = await service.getAlternatives(
        { userId: 'user-1' },
        'item-louvre',
      );

      expect(prismaMock.baseTrip.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [
              { destination: { contains: 'Paris', mode: 'insensitive' } },
              { city: { contains: 'Paris', mode: 'insensitive' } },
            ],
          }),
        }),
      );
      expect(placesServiceMock.searchPlaces).toHaveBeenCalledWith(
        expect.stringContaining('Paris'),
        expect.objectContaining({
          locationBias: expect.objectContaining({
            latitude: 48.8606,
            longitude: 2.3376,
          }),
        }),
      );
      expect(result.items.some((item: any) => item.title === 'Musée d’Orsay')).toBe(
        true,
      );
    });

    it('should substitute item, decrement remaining quota (increment usedSwapsCount), and recalculate schedule', async () => {
      const mockItem = {
        id: 'item-swap-1',
        tripDayId: 'day-1',
        tripDay: {
          id: 'day-1',
          dayNumber: 1,
          trip: {
            id: 'trip-1',
            userId: 'user-1',
            allowedSwapsCount: 4,
            usedSwapsCount: 2,
            accommodation: null,
            createdFromGuestJourneys: [],
            purchases: [],
          },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);
      prismaMock.tripDay.findUnique.mockResolvedValue({
        id: 'day-1',
        dayNumber: 1,
        trip: { accommodation: null },
        items: [],
      });
      prismaMock.itineraryItem.findMany.mockResolvedValue([]);

      const result = await service.substitute({ userId: 'user-1' }, 'item-swap-1', {
        title: 'Fórum Romano',
        category: ItineraryCategory.TOURIST_ATTRACTION,
        providerPlaceId: 'place-forum',
        duration: 90,
      });

      expect(prismaMock.trip.update).toHaveBeenCalledWith({
        where: { id: 'trip-1' },
        data: { usedSwapsCount: 3 },
      });
      expect(result.quota).toEqual({
        allowedSwapsCount: 4,
        usedSwapsCount: 3,
        remainingSwaps: 1,
      });
    });

    it('replaces a far-away substitute with a place near the trip', async () => {
      const mockItem = {
        id: 'item-swap-1',
        title: 'Almoço',
        location: 'Roma',
        tripDayId: 'day-1',
        tripDay: {
          id: 'day-1',
          dayNumber: 1,
          trip: {
            id: 'trip-1',
            userId: 'user-1',
            destination: 'Roma',
            allowedSwapsCount: 4,
            usedSwapsCount: 0,
            accommodation: {
              latitude: 41.9028,
              longitude: 12.4964,
            },
            createdFromGuestJourneys: [],
            purchases: [],
          },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);
      prismaMock.tripDay.findUnique.mockResolvedValue({
        id: 'day-1',
        dayNumber: 1,
        trip: { accommodation: null },
        items: [],
      });
      prismaMock.itineraryItem.findMany.mockResolvedValue([]);
      placesServiceMock.getPlaceDetails.mockResolvedValue({
        providerPlaceId: 'place-far',
        latitude: 40.7128,
        longitude: -74.006,
        formattedAddress: 'New York',
      });
      placesServiceMock.searchPlaces.mockResolvedValue([
        {
          name: 'ROMA RISTORANTE',
          latitude: 41.895,
          longitude: 12.47,
          providerPlaceId: 'place-roma',
          formattedAddress: 'Roma',
        },
      ]);

      await service.substitute({ userId: 'user-1' }, 'item-swap-1', {
        title: 'ROMA RISTORANTE',
        category: ItineraryCategory.RESTAURANT,
        providerPlaceId: 'place-far',
        latitude: 40.7128,
        longitude: -74.006,
      });

      expect(prismaMock.itineraryItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'item-swap-1' },
          data: expect.objectContaining({
            latitude: 41.895,
            longitude: 12.47,
          }),
        }),
      );
    });

    it('should reject substitution when quota is exhausted', async () => {
      const mockItem = {
        id: 'item-swap-exhausted',
        tripDay: {
          dayNumber: 1,
          trip: {
            id: 'trip-1',
            userId: 'user-1',
            allowedSwapsCount: 4,
            usedSwapsCount: 4, // exhausted!
            createdFromGuestJourneys: [],
            purchases: [],
          },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);

      await expect(
        service.substitute({ userId: 'user-1' }, 'item-swap-exhausted', {
          title: 'Outro Local',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('pinMeal (Fixing Recommended Meal)', () => {
    it('should pin recommended restaurant onto meal item with verified data', async () => {
      const mockItem = {
        id: 'item-meal-1',
        tripDayId: 'day-1',
        category: ItineraryCategory.RESTAURANT,
        tripDay: {
          id: 'day-1',
          dayNumber: 1,
          trip: { userId: 'user-1', accommodation: null, createdFromGuestJourneys: [], purchases: [] },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);
      prismaMock.tripDay.findUnique.mockResolvedValue({
        id: 'day-1',
        dayNumber: 1,
        trip: { accommodation: null },
        items: [],
      });
      prismaMock.itineraryItem.findMany.mockResolvedValue([]);
      prismaMock.itineraryItem.update.mockResolvedValue({
        id: 'item-meal-1',
        title: 'Trattoria Da Enzo al 29',
        category: ItineraryCategory.RESTAURANT,
      });

      const result = await service.pinMeal({ userId: 'user-1' }, 'item-meal-1', {
        title: 'Trattoria Da Enzo al 29',
        location: 'Via dei Vascellari, 29',
        providerPlaceId: 'place-enzo-123',
        imageUrl: 'https://cdn.example/enzo.jpg',
        priceRange: '$$',
        rating: 4.7,
        notes: 'Carbonara',
      });

      expect(result.message).toContain('sucesso');
      expect(prismaMock.itineraryItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'item-meal-1' },
          data: expect.objectContaining({
            title: 'Trattoria Da Enzo al 29',
            category: ItineraryCategory.RESTAURANT,
            ticketStatus: TicketStatus.FREE,
            isUserModified: true,
            externalLink: 'https://cdn.example/enzo.jpg',
          }),
        }),
      );
      const notes = prismaMock.itineraryItem.update.mock.calls[0][0].data.notes;
      expect(notes).toContain('2go-meal-pin:');
      expect(notes).toContain('Carbonara');
    });

    it('should unpin meal and restore Café/Almoço/Jantar slot', async () => {
      const mockItem = {
        id: 'item-meal-1',
        tripDayId: 'day-1',
        title: 'Trattoria Da Enzo al 29',
        period: 'Jantar',
        category: ItineraryCategory.RESTAURANT,
        notes: '2go-meal-pin:{"dish":"Carbonara","mealSlotTitle":"Jantar","mealSlotCategory":"RESTAURANT"}',
        tripDay: {
          id: 'day-1',
          dayNumber: 1,
          trip: { userId: 'user-1', accommodation: null, createdFromGuestJourneys: [], purchases: [] },
        },
      };
      prismaMock.itineraryItem.findUnique.mockResolvedValue(mockItem);
      prismaMock.tripDay.findUnique.mockResolvedValue({
        id: 'day-1',
        dayNumber: 1,
        trip: { accommodation: null },
        items: [],
      });
      prismaMock.itineraryItem.findMany.mockResolvedValue([]);
      prismaMock.itineraryItem.update.mockResolvedValue({
        id: 'item-meal-1',
        title: 'Jantar',
        category: ItineraryCategory.RESTAURANT,
      });

      const result = await service.unpinMeal({ userId: 'user-1' }, 'item-meal-1');
      expect(result.message).toContain('restaurado');
      expect(prismaMock.itineraryItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'item-meal-1' },
          data: expect.objectContaining({
            title: 'Jantar',
            providerPlaceId: null,
            externalLink: null,
            notes: null,
            isUserModified: true,
          }),
        }),
      );
    });
  });
});

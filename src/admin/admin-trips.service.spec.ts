import { BadRequestException } from '@nestjs/common';
import { ItineraryCategory } from '@prisma/client';
import { AdminTripsService } from './admin-trips.service';
import * as scheduleUtil from '../trips/itinerary-schedule.util';

describe('AdminTripsService', () => {
  const prisma = {
    tripDay: {
      findUnique: jest.fn(),
    },
    itineraryItem: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    trip: {
      findUnique: jest.fn(),
    },
    tripParticipant: {
      findUnique: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
    },
  };

  const placesService = {
    getPlaceDetails: jest.fn(),
    manualPlaceFromKnownFields: jest.fn((input: { name: string }) => ({
      providerPlaceId: `manual:${input.name}`,
      name: input.name,
    })),
  };

  const service = new AdminTripsService(
    prisma as never,
    placesService as never,
  );

  let transitSpy: jest.SpyInstance;
  let timeLabelsSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    transitSpy = jest
      .spyOn(scheduleUtil, 'recalculateDayTransits')
      .mockResolvedValue(undefined);
    timeLabelsSpy = jest
      .spyOn(scheduleUtil, 'recalculateDayTimeLabels')
      .mockResolvedValue(undefined);
  });

  afterEach(() => {
    transitSpy.mockRestore();
    timeLabelsSpy.mockRestore();
  });

  describe('createItineraryItem', () => {
    it('validates providerPlaceId via PlacesService, enriches coordinates/address/mapsLink, and recalculates transits and timeLabels', async () => {
      prisma.tripDay.findUnique.mockResolvedValue({ id: 'day-1', tripId: 't-1' });
      placesService.getPlaceDetails.mockResolvedValue({
        providerPlaceId: 'ChIJ_CANONICAL',
        name: 'Coliseu',
        formattedAddress: 'Piazza del Colosseo, 1, Roma',
        latitude: 41.8902,
        longitude: 12.4922,
        googleMapsUri: 'https://maps.google.com/?cid=123',
      });
      prisma.itineraryItem.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'item-1', ...data }),
      );
      prisma.itineraryItem.findUnique.mockResolvedValue({
        id: 'item-1',
        title: 'Coliseu',
        providerPlaceId: 'ChIJ_CANONICAL',
        placeProvider: 'GOOGLE',
        latitude: 41.8902,
        longitude: 12.4922,
        location: 'Piazza del Colosseo, 1, Roma',
        googleMapsLink: 'https://maps.google.com/?cid=123',
        timeLabel: '09:00 - 11:00',
      });

      const result = await service.createItineraryItem('day-1', {
        title: 'Coliseu',
        category: ItineraryCategory.TOURIST_ATTRACTION,
        order: 1,
        duration: 120,
        providerPlaceId: '  ChIJ_RAW  ',
      });

      expect(placesService.getPlaceDetails).toHaveBeenCalledWith('ChIJ_RAW');
      expect(prisma.itineraryItem.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tripDayId: 'day-1',
          providerPlaceId: 'ChIJ_CANONICAL',
          placeProvider: 'GOOGLE',
          latitude: 41.8902,
          longitude: 12.4922,
          location: 'Piazza del Colosseo, 1, Roma',
          googleMapsLink: 'https://maps.google.com/?cid=123',
          isUserModified: true,
        }),
      });
      expect(transitSpy).toHaveBeenCalledWith('day-1', prisma);
      expect(timeLabelsSpy).toHaveBeenCalledWith('day-1', prisma);
      expect(result.timeLabel).toBe('09:00 - 11:00');
    });

    it('keeps a manual local place when PlacesService returns null or throws, and still recalculates schedule', async () => {
      prisma.tripDay.findUnique.mockResolvedValue({ id: 'day-1', tripId: 't-1' });
      placesService.getPlaceDetails.mockRejectedValue(new Error('not found'));
      prisma.itineraryItem.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'item-2', ...data }),
      );
      prisma.itineraryItem.findUnique.mockResolvedValue(null);

      const result = await service.createItineraryItem('day-1', {
        title: 'Passeio Livre',
        category: ItineraryCategory.FREE_ACTIVITY,
        order: 2,
        providerPlaceId: 'invalid-place',
        placeProvider: 'GOOGLE',
      });

      expect(prisma.itineraryItem.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          providerPlaceId: 'manual:Passeio Livre',
          placeProvider: 'MANUAL',
          tripDayId: 'day-1',
        }),
      });
      expect(transitSpy).toHaveBeenCalledWith('day-1', prisma);
      expect(timeLabelsSpy).toHaveBeenCalledWith('day-1', prisma);
      expect(result.providerPlaceId).toBe('manual:Passeio Livre');
    });
  });

  describe('inviteParticipant', () => {
    it('normalizes email with toLowerCase().trim() before lookup and create', async () => {
      prisma.trip.findUnique.mockResolvedValue({
        id: 'trip-1',
        userId: 'owner-1',
      });
      prisma.tripParticipant.findUnique.mockResolvedValue(null);
      prisma.tripParticipant.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'part-1', ...data }),
      );

      const created = await service.inviteParticipant(
        'trip-1',
        { email: '  Convidado.Teste@Email.COM  ' },
        'admin-1',
      );

      expect(prisma.tripParticipant.findUnique).toHaveBeenCalledWith({
        where: {
          tripId_email: {
            tripId: 'trip-1',
            email: 'convidado.teste@email.com',
          },
        },
      });
      expect(prisma.tripParticipant.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tripId: 'trip-1',
          email: 'convidado.teste@email.com',
          invitedById: 'owner-1',
        }),
      });
      expect(created.email).toBe('convidado.teste@email.com');
    });

    it('rejects duplicate normalized email', async () => {
      prisma.trip.findUnique.mockResolvedValue({
        id: 'trip-1',
        userId: 'owner-1',
      });
      prisma.tripParticipant.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(
        service.inviteParticipant(
          'trip-1',
          { email: ' USER@Email.com ' },
          'admin-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});

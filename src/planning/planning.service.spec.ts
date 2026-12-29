import { Test, TestingModule } from '@nestjs/testing';
import { PlanningService } from './planning.service';
import { PrismaService } from '../prisma/prisma.service';
import { AiService } from '../ai/ai.service';
import { PlacesService } from '../places/places.service';
import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { GuestJourneyStatus, BudgetLevel, ProductType, ItineraryCategory } from '@prisma/client';
import { PlanningInterest } from './enums/planning-interests.enum';

describe('PlanningService', () => {
  let service: PlanningService;
  let prismaMock: any;
  let aiServiceMock: any;

  beforeEach(async () => {
    prismaMock = {
      guestJourney: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      product: {
        findFirst: jest.fn(),
      },
      baseTrip: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    aiServiceMock = {
      generateGuestItinerary: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PlanningService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: AiService, useValue: aiServiceMock },
      ],
    }).compile();

    service = module.get<PlanningService>(PlanningService);
  });

  describe('createSession', () => {
    it('should create guest session, return raw token ONCE, and store SHA-256 hash', async () => {
      const mockCreated = {
        id: 'journey-uuid-1',
        guestTokenHash: 'mock-sha256-hash',
        status: GuestJourneyStatus.COLLECTING,
        answersVersion: 1,
        currentStep: 1,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      prismaMock.guestJourney.create.mockResolvedValue(mockCreated);

      const result = await service.createSession({ answersVersion: 1 });

      expect(result.id).toBe('journey-uuid-1');
      expect(result.guestToken).toBeDefined();
      expect(result.guestToken.length).toBe(64); // 32 bytes hex = 64 chars
      expect(prismaMock.guestJourney.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('getSession', () => {
    it('should return session data when valid', async () => {
      const mockJourney = {
        id: 'journey-uuid-1',
        status: GuestJourneyStatus.COLLECTING,
        answersVersion: 1,
        currentStep: 2,
        expiresAt: new Date(Date.now() + 100000),
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = await service.getSession('journey-uuid-1', mockJourney);
      expect(result.id).toBe('journey-uuid-1');
      expect(result.currentStep).toBe(2);
    });

    it('should throw PLANNING_JOURNEY_EXPIRED if session expired', async () => {
      const mockJourney = {
        id: 'journey-uuid-1',
        status: GuestJourneyStatus.COLLECTING,
        expiresAt: new Date(Date.now() - 1000),
      };

      prismaMock.guestJourney.update.mockResolvedValue({});

      await expect(
        service.getSession('journey-uuid-1', mockJourney),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('updateProgress', () => {
    it('should update destinations and validate dates', async () => {
      const mockJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.COLLECTING,
        expiresAt: new Date(Date.now() + 100000),
      };

      const validDestinations = [
        {
          name: 'Roma',
          arrivalDate: '2026-07-25',
          arrivalTime: '11:00',
          departureDate: '2026-07-28',
          departureTime: '19:00',
        },
      ];

      prismaMock.guestJourney.update.mockResolvedValue({
        ...mockJourney,
        destinations: validDestinations,
        currentStep: 2,
      });

      const result = await service.updateProgress(
        'journey-1',
        { destinations: validDestinations, currentStep: 2 },
        mockJourney,
      );

      expect(result.destinations).toEqual(validDestinations);
      expect(result.currentStep).toBe(2);
    });

    it('should throw BadRequestException if arrivalDate >= departureDate', async () => {
      const mockJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.COLLECTING,
        expiresAt: new Date(Date.now() + 100000),
      };

      const invalidDestinations = [
        {
          name: 'Roma',
          arrivalDate: '2026-07-28',
          arrivalTime: '11:00',
          departureDate: '2026-07-25',
          departureTime: '19:00',
        },
      ];

      await expect(
        service.updateProgress(
          'journey-1',
          { destinations: invalidDestinations },
          mockJourney,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if total travelers <= 0', async () => {
      const mockJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.COLLECTING,
        expiresAt: new Date(Date.now() + 100000),
      };

      await expect(
        service.updateProgress(
          'journey-1',
          { travelers: { adults: 0, children: 0, elders: 0 } },
          mockJourney,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should update and persist activityHours when passed via activityHours', async () => {
      const mockJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.COLLECTING,
        expiresAt: new Date(Date.now() + 100000),
      };

      prismaMock.guestJourney.update.mockResolvedValue({
        ...mockJourney,
        activityHours: { startTime: '09:00', endTime: '19:00' },
      });

      const result = await service.updateProgress(
        'journey-1',
        { activityHours: { startTime: '09:00', endTime: '19:00' } },
        mockJourney,
      );

      expect(prismaMock.guestJourney.update).toHaveBeenCalledWith({
        where: { id: 'journey-1' },
        data: expect.objectContaining({
          activityHours: { startTime: '09:00', endTime: '19:00' },
        }),
      });
      expect(result.activityHours).toEqual({ startTime: '09:00', endTime: '19:00' });
    });

    it('should update and persist activityHours when passed via legacy alias activityWindow', async () => {
      const mockJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.COLLECTING,
        expiresAt: new Date(Date.now() + 100000),
      };

      prismaMock.guestJourney.update.mockResolvedValue({
        ...mockJourney,
        activityHours: { startTime: '08:30', endTime: '20:00' },
      });

      const result = await service.updateProgress(
        'journey-1',
        { activityWindow: { startTime: '08:30', endTime: '20:00' } },
        mockJourney,
      );

      expect(prismaMock.guestJourney.update).toHaveBeenCalledWith({
        where: { id: 'journey-1' },
        data: expect.objectContaining({
          activityHours: { startTime: '08:30', endTime: '20:00' },
        }),
      });
      expect(result.activityHours).toEqual({ startTime: '08:30', endTime: '20:00' });
      expect(result.activityWindow).toEqual({ startTime: '08:30', endTime: '20:00' });
    });

    it('should throw PLANNING_JOURNEY_LOCKED if status is READY_TO_GENERATE', async () => {
      const mockJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.READY_TO_GENERATE,
        expiresAt: new Date(Date.now() + 100000),
      };

      await expect(
        service.updateProgress(
          'journey-1',
          { currentStep: 3 },
          mockJourney,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('finalizeQuestionnaire', () => {
    it('should throw PLANNING_INCOMPLETE if required sections missing and cite activityHours', async () => {
      const incompleteJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.COLLECTING,
        expiresAt: new Date(Date.now() + 100000),
        destinations: [{ name: 'Roma', arrivalDate: '2026-07-25', departureDate: '2026-07-28' }],
        travelers: { adults: 2, children: 0, elders: 0 },
        interests: ['culture'],
        activityHours: null, // missing activityHours
        budgetLevel: BudgetLevel.MEDIUM,
      };

      try {
        await service.finalizeQuestionnaire('journey-1', incompleteJourney);
        fail('Should have thrown BadRequestException');
      } catch (err: any) {
        expect(err.message).toContain('activityHours');
        expect(err.message).not.toContain('activityWindow');
      }
    });

    it('should finalize complete questionnaire and transition status to READY_TO_GENERATE', async () => {
      const completeJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.COLLECTING,
        expiresAt: new Date(Date.now() + 100000),
        destinations: [{ name: 'Roma', arrivalDate: '2026-07-25', departureDate: '2026-07-28' }],
        travelers: { adults: 2, children: 1, elders: 0 },
        interests: [PlanningInterest.GASTRONOMY, PlanningInterest.NATURE],
        activityHours: { startTime: '09:00', endTime: '18:30' },
        budgetLevel: BudgetLevel.MEDIUM,
      };

      prismaMock.guestJourney.update.mockResolvedValue({
        ...completeJourney,
        status: GuestJourneyStatus.READY_TO_GENERATE,
        currentStep: 6,
      });

      const result = await service.finalizeQuestionnaire('journey-1', completeJourney);

      expect(result.status).toBe(GuestJourneyStatus.READY_TO_GENERATE);
      expect(result.currentStep).toBe(6);
    });
  });

  describe('startGeneration', () => {
    it('should start generation asynchronously when status is READY_TO_GENERATE', async () => {
      const readyJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.READY_TO_GENERATE,
        expiresAt: new Date(Date.now() + 100000),
        destinations: [{ city: 'Paris', country: 'France', days: 3 }],
        travelers: { adults: 2, children: 0 },
        interests: ['culture', 'food'],
        activityHours: { start: '09:00', end: '20:00' },
        travelStyle: 'BALANCED',
        budgetLevel: 'MEDIUM',
      };

      const generatingJourney = {
        ...readyJourney,
        status: GuestJourneyStatus.GENERATING,
        generationStartedAt: new Date(),
      };

      prismaMock.guestJourney.findUnique.mockResolvedValue(generatingJourney);

      const result = await service.startGeneration('journey-1', readyJourney);

      expect(result.status).toBe(GuestJourneyStatus.GENERATING);
      expect(prismaMock.guestJourney.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'journey-1',
          status: {
            in: [GuestJourneyStatus.READY_TO_GENERATE, GuestJourneyStatus.FAILED],
          },
        },
        data: expect.objectContaining({
          status: GuestJourneyStatus.GENERATING,
        }),
      });
      expect(aiServiceMock.generateGuestItinerary).toHaveBeenCalled();
    });

    it('should return current status idempotently when already GENERATING', async () => {
      const generatingJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.GENERATING,
        generationStartedAt: new Date(),
        expiresAt: new Date(Date.now() + 100000),
      };

      const result = await service.startGeneration('journey-1', generatingJourney);

      expect(result.status).toBe(GuestJourneyStatus.GENERATING);
      expect(prismaMock.guestJourney.update).not.toHaveBeenCalled();
    });

    it('should throw PLANNING_NOT_READY_FOR_GENERATION if status is COLLECTING', async () => {
      const collectingJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.COLLECTING,
        expiresAt: new Date(Date.now() + 100000),
      };

      await expect(
        service.startGeneration('journey-1', collectingJourney),
      ).rejects.toThrow(BadRequestException);
    });

    it('should enforce 60s cooldown if status is FAILED and generationFailedAt is recent', async () => {
      const failedJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.FAILED,
        generationFailedAt: new Date(Date.now() - 10000), // 10s ago
        expiresAt: new Date(Date.now() + 100000),
      };

      await expect(
        service.startGeneration('journey-1', failedJourney),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getGenerationStatus', () => {
    it('should return generation metadata without full itinerary', async () => {
      const generatingJourney = {
        id: 'journey-1',
        status: GuestJourneyStatus.GENERATING,
        generationStartedAt: new Date('2026-08-18T15:00:00Z'),
        expiresAt: new Date(Date.now() + 100000),
      };

      const result = await service.getGenerationStatus('journey-1', generatingJourney);

      expect(result.id).toBe('journey-1');
      expect(result.status).toBe(GuestJourneyStatus.GENERATING);
      expect(result).not.toHaveProperty('generatedItinerary');
    });
  });

  describe('getPreview (Phase H1 Core Preview & Server-Side Anti-Leakage)', () => {
    const mockMultiDayItinerary = {
      days: [
        {
          dayNumber: 1,
          date: '2026-07-25',
          destination: 'Roma',
          title: 'Dia 1: Chegada em Roma',
          description: 'Primeiro dia de passeios',
          items: [
            {
              title: 'Coliseu',
              description: 'Visita guiada ao monumento histórico',
              category: ItineraryCategory.TOURIST_ATTRACTION,
              period: 'Manhã',
              cost: 20,
              order: 1,
              location: 'Piazza del Colosseo',
              latitude: 41.8902,
              longitude: 12.4922,
              providerPlaceId: 'place-coliseu-123',
              sourceType: 'BASE_ATTRACTION',
              sourceId: 'base-attr-coliseu',
            },
          ],
        },
        {
          dayNumber: 2,
          date: '2026-07-26',
          destination: 'Roma',
          title: 'Dia 2: Arte Sacra no Vaticano',
          description: 'Visita aos Museus do Vaticano',
          items: [
            {
              title: 'Museu do Louvre Secreto de Roma',
              description: 'Galeria privada e secreta',
              category: ItineraryCategory.MUSEUM,
              period: 'Manhã',
              cost: 30,
              order: 1,
            },
          ],
        },
        {
          dayNumber: 3,
          date: '2026-07-27',
          destination: 'Roma',
          title: 'Dia 3: Torre Eiffel Fictícia',
          description: 'Passeio noturno privado',
          items: [
            {
              title: 'Torre Eiffel Romana',
              description: 'Jantar romântico secreto',
              category: ItineraryCategory.RESTAURANT,
              period: 'Noite',
              cost: 100,
              order: 1,
            },
          ],
        },
      ],
    };

    it('CALENDAR ALIGN: preview totalDays/dates follow user span even if AI over-generated', async () => {
      const inflated = {
        days: Array.from({ length: 18 }, (_, i) => ({
          dayNumber: i + 1,
          date: `2026-10-${String((i % 28) + 1).padStart(2, '0')}`,
          destination: 'Wrong',
          title: `Dia ${i + 1}`,
          description: '',
          items:
            i === 0
              ? [
                  {
                    title: 'Louvre',
                    category: ItineraryCategory.MUSEUM,
                    period: 'Manhã',
                    cost: 20,
                    order: 1,
                    sourceType: 'AI',
                  },
                ]
              : [
                  {
                    title: `Secret ${i}`,
                    category: ItineraryCategory.TOURIST_ATTRACTION,
                    period: 'Tarde',
                    cost: 10,
                    order: 1,
                    sourceType: 'AI',
                  },
                ],
        })),
      };

      const readyJourney = {
        id: 'journey-preview-calendar',
        status: GuestJourneyStatus.PREVIEW_READY,
        expiresAt: new Date(Date.now() + 100000),
        destinations: [
          {
            name: 'Paris',
            order: 1,
            arrivalDate: '2026-12-10',
            departureDate: '2026-12-15',
          },
          {
            name: 'Amsterdã',
            order: 2,
            arrivalDate: '2026-12-15',
            departureDate: '2026-12-20',
          },
          {
            name: 'Londres',
            order: 3,
            arrivalDate: '2026-12-20',
            departureDate: '2026-12-25',
          },
        ],
        generatedItinerary: inflated,
      };

      prismaMock.product.findFirst.mockResolvedValue({
        id: 'prod-full-access',
        type: ProductType.ITINERARY_FULL_ACCESS,
        name: 'Desbloqueio Completo 2GO',
        price: 29.9,
        currency: 'BRL',
        active: true,
      });

      const result = await service.getPreview(
        'journey-preview-calendar',
        readyJourney,
      );

      expect(result.summary.totalDays).toBe(16);
      expect(result.visibleDays).toHaveLength(1);
      expect(result.lockedDays).toHaveLength(15);
      expect(result.visibleDays[0].date).toBe('2026-12-10');
      expect(result.visibleDays[0].destination).toBe('Paris');
      expect(result.lockedDays[0].date).toBe('2026-12-11');
      expect(result.unlockOffer.tier).toBe('FROM_13');
      expect(result.unlockOffer.amount).toBe(139.9);
      expect(result.unlockOffer.days).toBe(16);
    });

    it('preenche coordenada vazia da prévia pelo endereço salvo', async () => {
      const geocodeSavedPlace = jest.fn().mockResolvedValue({
        name: 'Castelo de Santo Ângelo',
        formattedAddress: 'Lungotevere Castello, 50, Roma',
        latitude: 41.903,
        longitude: 12.4663,
      });
      const module = await Test.createTestingModule({
        providers: [
          PlanningService,
          { provide: PrismaService, useValue: prismaMock },
          { provide: AiService, useValue: aiServiceMock },
          { provide: PlacesService, useValue: { geocodeSavedPlace } },
        ],
      }).compile();
      const planning = module.get(PlanningService);
      prismaMock.guestJourney.update.mockResolvedValue({});
      prismaMock.product.findFirst.mockResolvedValue(null);
      prismaMock.baseTrip.findFirst.mockResolvedValue(null);

      const readyJourney = {
        id: 'journey-preview-coords',
        status: GuestJourneyStatus.PREVIEW_READY,
        expiresAt: new Date(Date.now() + 100000),
        destinations: [{ name: 'Roma', arrivalDate: '2026-07-25', departureDate: '2026-07-27' }],
        generatedItinerary: {
          days: [
            {
              dayNumber: 1,
              destination: 'Roma',
              items: [
                {
                  title: 'Castelo de Santo Ângelo',
                  location: 'Lungotevere Castello, 50',
                  category: ItineraryCategory.TOURIST_ATTRACTION,
                },
              ],
            },
          ],
        },
      };

      const result = await planning.getPreview('journey-preview-coords', readyJourney);

      expect(geocodeSavedPlace).toHaveBeenCalled();
      expect(result.visibleDays[0].activities[0].latitude).toBe(41.903);
      expect(result.visibleDays[0].activities[0].longitude).toBe(12.4663);
      expect(prismaMock.guestJourney.update).toHaveBeenCalled();
    });

    it('SERVER-SIDE ANTI-LEAKAGE: should return Day 1 visible and ZERO private activity content for locked days in JSON', async () => {
      const readyJourney = {
        id: 'journey-preview-123',
        status: GuestJourneyStatus.PREVIEW_READY,
        expiresAt: new Date(Date.now() + 100000),
        destinations: [{ name: 'Roma', arrivalDate: '2026-07-25', departureDate: '2026-07-27' }],
        generatedItinerary: mockMultiDayItinerary,
      };

      prismaMock.product.findFirst.mockResolvedValue({
        id: 'prod-full-access',
        type: ProductType.ITINERARY_FULL_ACCESS,
        name: 'Desbloqueio Completo 2GO',
        price: 19.99,
        currency: 'BRL',
        active: true,
      });

      const result = await service.getPreview('journey-preview-123', readyJourney);

      expect(result.id).toBe('journey-preview-123');
      expect(result.status).toBe(GuestJourneyStatus.PREVIEW_READY);
      expect(result.visibleDays).toHaveLength(1);
      expect(result.lockedDays).toHaveLength(2);

      // Check Visible Day 1
      expect(result.visibleDays[0].dayNumber).toBe(1);
      expect(result.visibleDays[0].activities[0].title).toBe('Coliseu');
      expect(result.visibleDays[0].activities[0].sourceType).toBe('BASE_ATTRACTION');
      expect(result.visibleDays[0].activities[0].providerPlaceId).toBe('place-coliseu-123');
      expect(result.visibleDays[0].activities[0].latitude).toBe(41.8902);
      expect(result.visibleDays[0].activities[0].longitude).toBe(12.4922);

      // Check Locked Days (Day 2 & 3) minimal metadata
      expect(result.lockedDays[0].dayNumber).toBe(2);
      expect(result.lockedDays[0].locked).toBe(true);
      expect(result.lockedDays[0]).not.toHaveProperty('activities');
      expect(result.lockedDays[1].dayNumber).toBe(3);
      expect(result.lockedDays[1].locked).toBe(true);
      expect(result.lockedDays[1]).not.toHaveProperty('activities');

      // CRITICAL ANTI-LEAKAGE ASSERTION: Serialized JSON MUST NOT CONTAIN locked day titles/activities
      const serializedJson = JSON.stringify(result);
      expect(serializedJson).toContain('Coliseu');
      expect(serializedJson).not.toContain('Museu do Louvre Secreto de Roma');
      expect(serializedJson).not.toContain('Torre Eiffel Romana');
      expect(serializedJson).not.toContain('Galeria privada e secreta');
      expect(serializedJson).not.toContain('Jantar romântico secreto');
    });

    it('POLICY CONFIGURABILITY: should respect visibleDayCount when policy is changed in Core', async () => {
      const readyJourney = {
        id: 'journey-preview-config',
        status: GuestJourneyStatus.PREVIEW_READY,
        expiresAt: new Date(Date.now() + 100000),
        destinations: [{ name: 'Roma' }],
        generatedItinerary: mockMultiDayItinerary,
      };

      prismaMock.product.findFirst.mockResolvedValue(null);

      // Change policy configuration in Core to 2 visible days
      service.setVisibleDayCountConfig(2);

      const result = await service.getPreview('journey-preview-config', readyJourney);

      expect(result.previewPolicy.visibleDayCount).toBe(2);
      expect(result.visibleDays).toHaveLength(2);
      expect(result.lockedDays).toHaveLength(1);

      // Reset policy to 1 day default
      service.setVisibleDayCountConfig(1);
    });

    it('PRODUCT OFFER: should load active product from database or use available=false fallback if missing', async () => {
      const readyJourney = {
        id: 'journey-preview-product',
        status: GuestJourneyStatus.PREVIEW_READY,
        expiresAt: new Date(Date.now() + 100000),
        destinations: [{ name: 'Roma' }],
        generatedItinerary: mockMultiDayItinerary,
      };

      // Case 1: Active Product in Database
      prismaMock.product.findFirst.mockResolvedValue({
        id: 'prod-custom-99',
        type: ProductType.ITINERARY_FULL_ACCESS,
        name: 'Acesso Premium Especial',
        price: 24.9,
        currency: 'BRL',
        active: true,
      });

      const res1 = await service.getPreview('journey-preview-product', readyJourney);
      expect(res1.unlockOffer.available).toBe(true);
      // 3-day itinerary → UP_TO_7 → R$ 99,90 (ignores Product.price)
      expect(res1.unlockOffer.price).toBe(99.9);
      expect(res1.unlockOffer.amount).toBe(99.9);
      expect(res1.unlockOffer.days).toBe(3);
      expect(res1.unlockOffer.tier).toBe('UP_TO_7');
      expect(res1.unlockOffer.name).toBe('Acesso Premium Especial');

      // Case 2: Inactive or Missing Product in Database
      prismaMock.product.findFirst.mockResolvedValue(null);

      const res2 = await service.getPreview('journey-preview-product', readyJourney);
      expect(res2.unlockOffer.available).toBe(false);
      expect(res2.unlockOffer.code).toBe(ProductType.ITINERARY_FULL_ACCESS);
      expect(res2.unlockOffer.amount).toBe(99.9);
      expect(res2.unlockOffer.tier).toBe('UP_TO_7');
    });

    it('SECURITY & STATUS CONSTRAINTS: should reject preview when status is not PREVIEW_READY or CLAIMED', async () => {
      const collectingJourney = {
        id: 'journey-preview-invalid',
        status: GuestJourneyStatus.COLLECTING,
        expiresAt: new Date(Date.now() + 100000),
      };

      await expect(
        service.getPreview('journey-preview-invalid', collectingJourney),
      ).rejects.toThrow(BadRequestException);

      const failedJourney = {
        id: 'journey-preview-failed',
        status: GuestJourneyStatus.FAILED,
        expiresAt: new Date(Date.now() + 100000),
      };

      await expect(
        service.getPreview('journey-preview-failed', failedJourney),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('claimJourney (Phase I1 Core Guest Journey Claim + Materialization)', () => {
    const mockFullItinerary = {
      days: [
        {
          dayNumber: 1,
          date: '2026-07-25',
          destination: 'Roma',
          title: 'Dia 1: Chegada em Roma',
          items: [
            {
              title: 'Coliseu de Roma',
              description: 'Passeio Histórico Guiado',
              category: ItineraryCategory.TOURIST_ATTRACTION,
              period: 'Manhã',
              cost: 25.0,
              order: 1,
              sourceType: 'BASE_ATTRACTION',
              providerPlaceId: 'coliseu-place-1',
            },
          ],
        },
        {
          dayNumber: 2,
          date: '2026-07-26',
          destination: 'Roma',
          title: 'Dia 2: Vaticano',
          items: [
            {
              title: 'Museus do Vaticano',
              description: 'Capela Sistina',
              category: ItineraryCategory.MUSEUM,
              period: 'Tarde',
              cost: 30.0,
              order: 1,
              sourceType: 'BASE_ATTRACTION',
              providerPlaceId: 'vaticano-place-2',
            },
          ],
        },
      ],
    };

    it('ATOMIC MATERIALIZATION: should materialize Trip, TripDays, ItineraryItems and update status to CLAIMED with premiumUnlockedAt=null', async () => {
      const readyJourney = {
        id: 'journey-claim-1',
        status: GuestJourneyStatus.PREVIEW_READY,
        expiresAt: new Date(Date.now() + 100000),
        destinations: [{ name: 'Roma', arrivalDate: '2026-07-25', departureDate: '2026-07-26' }],
        generatedItinerary: mockFullItinerary,
        claimedUserId: null,
        createdTripId: null,
      };

      const mockCreatedTrip = {
        id: 'trip-materialized-123',
        userId: 'user-auth-456',
        title: 'Viagem para Roma',
        destination: 'Roma',
        premiumUnlockedAt: null,
      };

      const mockCreatedDay1 = { id: 'day-1-uuid', tripId: 'trip-materialized-123', dayNumber: 1 };
      const mockCreatedDay2 = { id: 'day-2-uuid', tripId: 'trip-materialized-123', dayNumber: 2 };

      const txMock = {
        guestJourney: {
          findUnique: jest.fn().mockResolvedValue(readyJourney),
          update: jest.fn().mockResolvedValue({ ...readyJourney, status: GuestJourneyStatus.CLAIMED, claimedUserId: 'user-auth-456', createdTripId: 'trip-materialized-123' }),
        },
        baseTrip: { findFirst: jest.fn().mockResolvedValue(null) },
        trip: { create: jest.fn().mockResolvedValue(mockCreatedTrip) },
        tripDay: {
          create: jest.fn()
            .mockResolvedValueOnce(mockCreatedDay1)
            .mockResolvedValueOnce(mockCreatedDay2),
        },
        itineraryItem: { create: jest.fn().mockResolvedValue({}) },
      };

      prismaMock.$transaction = jest.fn().mockImplementation((cb) => cb(txMock));

      const result = await service.claimJourney('journey-claim-1', 'user-auth-456', readyJourney);

      expect(result.journeyId).toBe('journey-claim-1');
      expect(result.tripId).toBe('trip-materialized-123');
      expect(result.status).toBe(GuestJourneyStatus.CLAIMED);
      expect(result.nextAction).toBe('CHECKOUT');

      // Assert zero AI calls during claim
      expect(aiServiceMock.generateGuestItinerary).not.toHaveBeenCalled();

      // Assert Trip materialized with user owner from JWT and premiumUnlockedAt=null
      expect(txMock.trip.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-auth-456',
          destination: 'Roma',
          premiumUnlockedAt: null,
        }),
      });

      // Assert all days materialized
      expect(txMock.tripDay.create).toHaveBeenCalledTimes(2);
      expect(txMock.itineraryItem.create).toHaveBeenCalledTimes(2);

      // Assert GuestJourney linked and status updated to CLAIMED
      expect(txMock.guestJourney.update).toHaveBeenCalledWith({
        where: { id: 'journey-claim-1' },
        data: {
          claimedUserId: 'user-auth-456',
          createdTripId: 'trip-materialized-123',
          status: GuestJourneyStatus.CLAIMED,
        },
      });
    });

    it('MULTI-DESTINATION: should preserve all destination cities and arrival/departure dateTimes with hours on Trip creation', async () => {
      const multiDestJourney = {
        id: 'journey-multi-claim',
        status: GuestJourneyStatus.PREVIEW_READY,
        expiresAt: new Date(Date.now() + 100000),
        destinations: [
          { name: 'Tóquio', arrivalDate: '2026-10-01', arrivalTime: '14:30', departureDate: '2026-10-05', departureTime: '10:00' },
          { name: 'Quioto', arrivalDate: '2026-10-05', arrivalTime: '12:00', departureDate: '2026-10-08', departureTime: '09:00' },
          { name: 'Osaka', arrivalDate: '2026-10-08', arrivalTime: '11:00', departureDate: '2026-10-10', departureTime: '18:00' },
        ],
        generatedItinerary: mockFullItinerary,
        claimedUserId: null,
        createdTripId: null,
      };

      const txMock = {
        guestJourney: {
          findUnique: jest.fn().mockResolvedValue(multiDestJourney),
          update: jest.fn().mockResolvedValue({ ...multiDestJourney, status: GuestJourneyStatus.CLAIMED, claimedUserId: 'user-456', createdTripId: 'trip-multi-123' }),
        },
        baseTrip: { findFirst: jest.fn().mockResolvedValue(null) },
        trip: { create: jest.fn().mockResolvedValue({ id: 'trip-multi-123', userId: 'user-456' }) },
        tripDay: {
          create: jest.fn().mockResolvedValue({ id: 'day-1', tripId: 'trip-multi-123', dayNumber: 1 }),
        },
        itineraryItem: { create: jest.fn().mockResolvedValue({}) },
      };

      prismaMock.$transaction = jest.fn().mockImplementation((cb) => cb(txMock));

      await service.claimJourney('journey-multi-claim', 'user-456', multiDestJourney);

      expect(txMock.trip.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-456',
          destination: 'Tóquio',
          allowedSwapsCount: 4,
          usedSwapsCount: 0,
          arrivalDateTime: new Date('2026-10-01T14:30:00'),
          departureDateTime: new Date('2026-10-10T18:00:00'),
          preferences: expect.objectContaining({
            destinations: expect.arrayContaining([
              expect.objectContaining({ name: 'Tóquio' }),
              expect.objectContaining({ name: 'Quioto' }),
              expect.objectContaining({ name: 'Osaka' }),
            ]),
          }),
        }),
      });
    });

    it('IDEMPOTENCY (SAME USER): re-claiming by same user returns existing tripId without creating new Trip', async () => {
      const alreadyClaimedJourney = {
        id: 'journey-claim-idempotent',
        status: GuestJourneyStatus.CLAIMED,
        expiresAt: new Date(Date.now() + 100000),
        claimedUserId: 'user-auth-456',
        createdTripId: 'trip-existing-999',
        generatedItinerary: mockFullItinerary,
      };

      const result = await service.claimJourney(
        'journey-claim-idempotent',
        'user-auth-456',
        alreadyClaimedJourney,
      );

      expect(result.journeyId).toBe('journey-claim-idempotent');
      expect(result.tripId).toBe('trip-existing-999');
      expect(result.status).toBe(GuestJourneyStatus.CLAIMED);
      expect(result.nextAction).toBe('CHECKOUT');
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it('REJECTION (DIFFERENT USER): claiming a journey already claimed by another user throws PLANNING_JOURNEY_ALREADY_CLAIMED', async () => {
      const claimedByOtherUser = {
        id: 'journey-claimed-other',
        status: GuestJourneyStatus.CLAIMED,
        expiresAt: new Date(Date.now() + 100000),
        claimedUserId: 'user-original-owner-111',
        createdTripId: 'trip-other-user',
      };

      await expect(
        service.claimJourney('journey-claimed-other', 'user-intruder-999', claimedByOtherUser),
      ).rejects.toThrow(BadRequestException);
    });

    it('INELIGIBLE STATUS: claiming in status GENERATING or FAILED throws PLANNING_JOURNEY_NOT_CLAIMABLE', async () => {
      const generatingJourney = {
        id: 'journey-generating',
        status: GuestJourneyStatus.GENERATING,
        expiresAt: new Date(Date.now() + 100000),
      };

      await expect(
        service.claimJourney('journey-generating', 'user-1', generatingJourney),
      ).rejects.toThrow(BadRequestException);
    });
  });
});


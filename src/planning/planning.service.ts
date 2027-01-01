import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
  Logger,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePlanningSessionDto } from './dto/create-planning-session.dto';
import { UpdatePlanningSessionDto } from './dto/update-planning-session.dto';
import {
  PlanningSessionResponseDto,
  CreatePlanningSessionResponseDto,
  GenerationStatusResponseDto,
} from './dto/planning-session-response.dto';
import {
  PlanningPreviewResponseDto,
  PlanningVisibleActivityDto,
  PlanningVisibleDayDto,
  PlanningLockedDayDto,
} from './dto/planning-preview-response.dto';
import { ClaimGuestJourneyResponseDto } from './dto/claim-guest-journey-response.dto';
import { GuestJourneyStatus, ProductType, ItineraryCategory, TripStatus, TransitMode, TicketStatus } from '@prisma/client';
import { AiService } from '../ai/ai.service';
import { PlacesService } from '../places/places.service';
import { placeProviderForId } from '../places/place-provider.util';
import {
  isGenericMealTitle,
  savedPlaceQuery,
} from '../places/saved-place-align.util';
import { resolveTripPricing } from '../billing/trip-pricing';
import {
  alignGeneratedDaysToCalendar,
  resolveGuestJourneyDayCount,
} from './guest-journey-calendar';
import * as crypto from 'crypto';

function finiteCoord(value: unknown): number | undefined {
  if (value == null || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

@Injectable()
export class PlanningService {
  private readonly logger = new Logger(PlanningService.name);

  // Configurable policy settings in Core (Admin Policy Gaps registered)
  private visibleDayCountConfig = Number.POSITIVE_INFINITY;
  private autoPaywallDelaySecondsConfig = 10;

  constructor(
    private prisma: PrismaService,
    private aiService: AiService,
    @Optional() private placesService?: PlacesService,
  ) {}

  // Helper method for testing configurable policy
  setVisibleDayCountConfig(count: number) {
    this.visibleDayCountConfig = count;
  }

  async createSession(
    dto: CreatePlanningSessionDto,
  ): Promise<CreatePlanningSessionResponseDto> {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');

    const ttlDays = 7;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + ttlDays);

    const initialData: any = {
      guestTokenHash: tokenHash,
      status: GuestJourneyStatus.COLLECTING,
      answersVersion: dto.answersVersion || 1,
      currentStep: dto.initialStep || 1,
      expiresAt,
    };

    if (dto.destinations) initialData.destinations = dto.destinations;
    if (dto.travelers) initialData.travelers = dto.travelers;
    if (dto.interests) initialData.interests = dto.interests;
    const effectiveHours = dto.activityHours || dto.activityWindow;
    if (effectiveHours) {
      initialData.activityHours = {
        startTime: effectiveHours.startTime || effectiveHours.start || '09:00',
        endTime: effectiveHours.endTime || effectiveHours.end || '18:30',
      };
    }
    if (dto.travelStyle) initialData.travelStyle = dto.travelStyle;
    if (dto.budgetLevel) initialData.budgetLevel = dto.budgetLevel;

    const journey = await this.prisma.guestJourney.create({
      data: initialData,
    });

    return {
      ...this.mapToResponse(journey),
      guestToken: rawToken,
    };
  }

  async getSession(
    id: string,
    journeyFromGuard?: any,
  ): Promise<PlanningSessionResponseDto> {
    const journey = journeyFromGuard || (await this.findAndValidate(id));

    this.checkExpiration(journey);

    return this.mapToResponse(journey);
  }

  async updateProgress(
    id: string,
    dto: UpdatePlanningSessionDto,
    journeyFromGuard?: any,
  ): Promise<PlanningSessionResponseDto> {
    const journey = journeyFromGuard || (await this.findAndValidate(id));

    this.checkExpiration(journey);
    this.checkEditableState(journey);

    // Business rules validation
    if (dto.destinations) {
      this.validateDestinations(dto.destinations);
    }
    if (dto.travelers) {
      this.validateTravelers(dto.travelers);
    }
    const effectiveActivityHours = dto.activityHours || dto.activityWindow;
    if (effectiveActivityHours) {
      this.validateActivityWindow(effectiveActivityHours);
    }

    const updateData: any = {};
    if (dto.currentStep !== undefined) updateData.currentStep = dto.currentStep;
    if (dto.destinations !== undefined) updateData.destinations = dto.destinations as any;
    if (dto.travelers !== undefined) updateData.travelers = dto.travelers as any;
    if (dto.interests !== undefined) updateData.interests = dto.interests;
    if (effectiveActivityHours !== undefined) {
      updateData.activityHours = {
        startTime: effectiveActivityHours.startTime || effectiveActivityHours.start,
        endTime: effectiveActivityHours.endTime || effectiveActivityHours.end,
      };
    }
    if (dto.travelStyle !== undefined) updateData.travelStyle = dto.travelStyle;
    if (dto.budgetLevel !== undefined) updateData.budgetLevel = dto.budgetLevel;

    const updated = await this.prisma.guestJourney.update({
      where: { id },
      data: updateData,
    });

    return this.mapToResponse(updated);
  }

  async finalizeQuestionnaire(
    id: string,
    journeyFromGuard?: any,
  ): Promise<PlanningSessionResponseDto> {
    const journey = journeyFromGuard || (await this.findAndValidate(id));

    this.checkExpiration(journey);
    this.checkEditableState(journey);

    // Validate completeness
    const missing: string[] = [];

    const destinations = journey.destinations as any[];
    if (!destinations || !Array.isArray(destinations) || destinations.length === 0) {
      missing.push('destinations');
    }

    const travelers = journey.travelers as any;
    if (!travelers || (travelers.adults + travelers.children + travelers.elders) <= 0) {
      missing.push('travelers');
    }

    const interests = journey.interests as string[];
    if (!interests || !Array.isArray(interests) || interests.length === 0) {
      missing.push('interests');
    }

    const activityHours = journey.activityHours as any;
    const hasStartTime = activityHours?.startTime || activityHours?.start;
    const hasEndTime = activityHours?.endTime || activityHours?.end;
    if (!activityHours || !hasStartTime || !hasEndTime) {
      missing.push('activityHours');
    }

    if (!journey.budgetLevel && !journey.travelStyle) {
      missing.push('budgetLevel/travelStyle');
    }

    if (missing.length > 0) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_INCOMPLETE',
        message: `Questionário incompleto para finalização. Seções pendentes: ${missing.join(', ')}`,
      });
    }

    const finalized = await this.prisma.guestJourney.update({
      where: { id },
      data: {
        status: GuestJourneyStatus.READY_TO_GENERATE,
        currentStep: 6,
      },
    });

    return this.mapToResponse(finalized);
  }

  private async findAndValidate(id: string) {
    const journey = await this.prisma.guestJourney.findUnique({
      where: { id },
    });
    if (!journey) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'PLANNING_JOURNEY_NOT_FOUND',
        message: 'Jornada de planejamento não encontrada',
      });
    }
    return journey;
  }

  private checkExpiration(journey: any) {
    if (journey.expiresAt && new Date() > new Date(journey.expiresAt)) {
      if (journey.status === GuestJourneyStatus.COLLECTING) {
        this.prisma.guestJourney
          .update({
            where: { id: journey.id },
            data: { status: GuestJourneyStatus.EXPIRED },
          })
          .catch((err) =>
            this.logger.error(`Erro ao atualizar status expirado para ${journey.id}`, err),
          );
      }
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'PLANNING_JOURNEY_EXPIRED',
        message: 'Sessão de planejamento expirada',
      });
    }
  }

  private checkEditableState(journey: any) {
    if (journey.status !== GuestJourneyStatus.COLLECTING) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_JOURNEY_LOCKED',
        message:
          'Após a finalização, não é possível alterar as informações do questionário.',
      });
    }
  }

  private validateDestinations(destinations: any[]) {
    if (!Array.isArray(destinations) || destinations.length === 0) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_INVALID_DESTINATIONS',
        message: 'Lista de destinos não pode ser vazia',
      });
    }

    for (const dest of destinations) {
      if (!dest.name) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'PLANNING_INVALID_DESTINATIONS',
          message: 'Nome do destino é obrigatório',
        });
      }
      if (dest.arrivalDate && dest.departureDate) {
        const arrivalTime = dest.arrivalTime || '00:00';
        const departureTime = dest.departureTime || '00:00';
        const arrival = new Date(`${dest.arrivalDate}T${arrivalTime}:00`);
        const departure = new Date(`${dest.departureDate}T${departureTime}:00`);
        if (!(arrival < departure)) {
          throw new BadRequestException({
            statusCode: 400,
            code: 'PLANNING_INVALID_DESTINATIONS',
            message: `Chegada (${dest.arrivalDate} ${arrivalTime}) deve ser anterior à partida (${dest.departureDate} ${departureTime}) no destino ${dest.name}`,
          });
        }
      }
    }
  }

  private validateTravelers(travelers: any) {
    const total =
      (travelers.adults || 0) +
      (travelers.children || 0) +
      (travelers.elders || 0);

    if (total <= 0) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_INVALID_TRAVELERS',
        message: 'Quantidade total de viajantes deve ser maior que zero',
      });
    }
    if (travelers.adults < 0 || travelers.children < 0 || travelers.elders < 0) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_INVALID_TRAVELERS',
        message: 'Contagem de viajantes não pode ser negativa',
      });
    }
  }

  private validateActivityWindow(window: any) {
    const startTime = window?.startTime || window?.start;
    const endTime = window?.endTime || window?.end;
    if (startTime && endTime) {
      if (startTime >= endTime) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'PLANNING_INVALID_ACTIVITY_HOURS',
          message: `Horário de início (${startTime}) deve ser anterior ao horário de fim (${endTime})`,
        });
      }
    }
  }

  async startGeneration(
    id: string,
    journeyFromGuard?: any,
  ): Promise<GenerationStatusResponseDto> {
    const journey = journeyFromGuard || (await this.findAndValidate(id));

    this.checkExpiration(journey);

    // Idempotency: if PREVIEW_READY or CLAIMED, return status
    if (
      journey.status === GuestJourneyStatus.PREVIEW_READY ||
      journey.status === GuestJourneyStatus.CLAIMED
    ) {
      return this.mapToGenerationStatusResponse(journey);
    }

    // Active generation check: never restart while first call is in GENERATING status
    if (journey.status === GuestJourneyStatus.GENERATING) {
      return this.mapToGenerationStatusResponse(journey);
    }

    if (
      journey.status !== GuestJourneyStatus.READY_TO_GENERATE &&
      journey.status !== GuestJourneyStatus.FAILED
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_NOT_READY_FOR_GENERATION',
        message: `Status atual (${journey.status}) não permite iniciar geração. A jornada deve estar no status READY_TO_GENERATE ou FAILED.`,
      });
    }

    // Validate completeness before generation: incomplete guest cannot generate
    const missing: string[] = [];
    const destinations = journey.destinations as any[];
    if (!destinations || !Array.isArray(destinations) || destinations.length === 0) {
      missing.push('destinations');
    }
    const travelers = journey.travelers as any;
    if (
      !travelers ||
      ((travelers.adults || 0) + (travelers.children || 0) + (travelers.elders || 0)) <= 0
    ) {
      missing.push('travelers');
    }
    const interests = journey.interests as string[];
    if (!interests || !Array.isArray(interests) || interests.length === 0) {
      missing.push('interests');
    }
    const activityHours = journey.activityHours as any;
    const hasStartTime = activityHours?.startTime || activityHours?.start;
    const hasEndTime = activityHours?.endTime || activityHours?.end;
    if (!activityHours || !hasStartTime || !hasEndTime) {
      missing.push('activityHours');
    }
    if (!journey.budgetLevel && !journey.travelStyle) {
      missing.push('budgetLevel/travelStyle');
    }
    if (missing.length > 0) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_INCOMPLETE',
        message: `Questionário incompleto para geração. Seções pendentes: ${missing.join(', ')}`,
      });
    }

    // Cooldown check for retries after failure
    if (journey.status === GuestJourneyStatus.FAILED && journey.generationFailedAt) {
      const elapsedSeconds =
        (new Date().getTime() - new Date(journey.generationFailedAt).getTime()) / 1000;
      if (elapsedSeconds < 60) {
        const remaining = Math.ceil(60 - elapsedSeconds);
        throw new BadRequestException({
          statusCode: 400,
          code: 'PLANNING_GENERATION_COOLDOWN',
          message: `Aguarde ${remaining} segundos antes de tentar gerar novamente.`,
        });
      }
    }

    // CAS (Compare-and-Swap): atomically transition from READY_TO_GENERATE or FAILED to GENERATING
    const casResult = await this.prisma.guestJourney.updateMany({
      where: {
        id,
        status: {
          in: [GuestJourneyStatus.READY_TO_GENERATE, GuestJourneyStatus.FAILED],
        },
      },
      data: {
        status: GuestJourneyStatus.GENERATING,
        generationStartedAt: new Date(),
        generationFailedAt: null,
        generationErrorCode: null,
      },
    });

    if (casResult.count === 0) {
      // Concurrency race: another call already claimed or started generation
      const current = await this.findAndValidate(id);
      return this.mapToGenerationStatusResponse(current);
    }

    const updated = await this.findAndValidate(id);

    this.aiService
      .generateGuestItinerary(updated)
      .catch((err) =>
        this.logger.error(`Erro ao disparar geração assíncrona para ${id}`, err),
      );

    return this.mapToGenerationStatusResponse(updated);
  }

  async getGenerationStatus(
    id: string,
    journeyFromGuard?: any,
  ): Promise<GenerationStatusResponseDto> {
    const journey = journeyFromGuard || (await this.findAndValidate(id));

    this.checkExpiration(journey);

    return this.mapToGenerationStatusResponse(journey);
  }

  async getPreview(
    id: string,
    journeyFromGuard?: any,
  ): Promise<PlanningPreviewResponseDto> {
    const journey = journeyFromGuard || (await this.findAndValidate(id));

    this.checkExpiration(journey);

    if (journey.status === GuestJourneyStatus.FAILED) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_GENERATION_FAILED',
        message: 'A geração do roteiro falhou. Tente gerar novamente.',
      });
    }

    if (
      journey.status !== GuestJourneyStatus.PREVIEW_READY &&
      journey.status !== GuestJourneyStatus.CLAIMED
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_NOT_READY_FOR_PREVIEW',
        message: `Status atual (${journey.status}) não permite visualizar o preview. Aguarde a conclusão da geração.`,
      });
    }

    const generatedItinerary = journey.generatedItinerary as any;
    if (!generatedItinerary || !Array.isArray(generatedItinerary.days)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_ITINERARY_NOT_FOUND',
        message: 'Roteiro gerado não encontrado na jornada.',
      });
    }

    const destinations: any[] = (journey.destinations as any[]) || [];
    // Align to user calendar so preview chips match requested month/year and
    // totalDays does not reflect AI over-generation / transfer-day double count.
    await this.fillMissingPreviewCoordinates(
      generatedItinerary.days,
      destinations[0]?.name,
      journey.id,
      generatedItinerary,
    );
    const allDays: any[] = alignGeneratedDaysToCalendar(
      generatedItinerary.days,
      destinations,
    );
    const calendarDayCount = resolveGuestJourneyDayCount(destinations);

    // Summary metadata
    const startDate = destinations[0]?.arrivalDate || undefined;
    const endDate = destinations[destinations.length - 1]?.departureDate || undefined;

    // Cover image resolution
    let coverImageUrl: string | undefined = undefined;
    if (destinations.length > 0) {
      const baseTripMatch = await this.prisma.baseTrip.findFirst({
        where: {
          destination: {
            contains: destinations[0].name,
            mode: 'insensitive',
          },
          coverImage: { not: null },
        },
        select: { coverImage: true },
      });
      if (baseTripMatch?.coverImage) {
        coverImageUrl = baseTripMatch.coverImage;
      }
    }

    const summary = {
      destinations,
      startDate,
      endDate,
      totalDays:
        calendarDayCount > 0 ? calendarDayCount : allDays.length,
      coverImageUrl,
    };

    const visibleDayCount = Number.isFinite(this.visibleDayCountConfig)
      ? this.visibleDayCountConfig
      : allDays.length;

    // Todos os dias voltam com atividades. O corte que escondia o dia 2+ foi removido.
    const visibleDays: PlanningVisibleDayDto[] = allDays
      .slice(0, visibleDayCount)
      .map((day: any, idx: number) => ({
        dayNumber: day.dayNumber || idx + 1,
        date: day.date,
        destination: day.destination || destinations[0]?.name || 'Destino',
        title: day.title || `Dia ${idx + 1}`,
        description: day.description || '',
        activities: (day.items || []).map((item: any, itemIdx: number) => {
          const categoryMatch = Object.values(ItineraryCategory).find(
            (c) => c === item.category,
          );
          return {
            title: item.title || 'Atividade',
            description: item.description || '',
            category: categoryMatch || ItineraryCategory.TOURIST_ATTRACTION,
            period: item.period || 'Manhã',
            timeLabel: item.timeLabel || undefined,
            duration: item.duration || undefined,
            cost: Number(item.cost || item.estimatedCost || 0),
            order: item.order || itemIdx + 1,
            location: item.location || '',
            latitude: finiteCoord(item.latitude),
            longitude: finiteCoord(item.longitude),
            providerPlaceId: item.providerPlaceId || undefined,
            imageUrl: item.imageUrl || undefined,
            reservationUrl: item.reservationUrl || undefined,
            ticketUrl: item.ticketUrl || undefined,
            sourceType: item.sourceType || 'AI',
            sourceId: item.sourceId || undefined,
          };
        }),
      }));

    // SERVER-SIDE FILTERING: Locked Days (MINIMAL METADATA, ZERO ACTIVITY LEAKAGE)
    const lockedDays: PlanningLockedDayDto[] = allDays
      .slice(visibleDayCount)
      .map((day: any, idx: number) => ({
        dayNumber: day.dayNumber || visibleDayCount + idx + 1,
        date: day.date,
        destination: day.destination || destinations[0]?.name || 'Destino',
        title: day.title || `Dia ${visibleDayCount + idx + 1}`,
        locked: true,
      }));

    // Unlock offer: product identity from DB + duration-based list price (canonical)
    const product = await this.prisma.product.findFirst({
      where: { type: ProductType.ITINERARY_FULL_ACCESS, active: true },
      orderBy: { createdAt: 'desc' },
    });

    const listPrice = resolveTripPricing(
      calendarDayCount > 0 ? calendarDayCount : allDays.length,
    );

    const unlockOffer = product
      ? {
          productId: product.id,
          code: product.type,
          name: product.name,
          price: listPrice.amount,
          amount: listPrice.amount,
          currency: listPrice.currency,
          days: listPrice.days,
          tier: listPrice.tier,
          available: product.active,
        }
      : {
          code: ProductType.ITINERARY_FULL_ACCESS,
          name: 'Acesso Completo ao Roteiro',
          price: listPrice.amount,
          amount: listPrice.amount,
          currency: listPrice.currency,
          days: listPrice.days,
          tier: listPrice.tier,
          available: false,
        };

    return {
      id: journey.id,
      status: journey.status,
      summary,
      previewPolicy: {
        visibleDayCount,
        autoPaywallDelaySeconds: this.autoPaywallDelaySecondsConfig,
      },
      visibleDays,
      lockedDays,
      unlockOffer,
    };
  }

  async claimJourney(
    id: string,
    userId: string,
    journeyFromGuard?: any,
  ): Promise<ClaimGuestJourneyResponseDto> {
    const journey =
      journeyFromGuard ||
      (await this.prisma.guestJourney.findUnique({
        where: { id },
      }));

    if (!journey) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'PLANNING_JOURNEY_NOT_FOUND',
        message: 'Jornada de planejamento não encontrada',
      });
    }

    // Expiration check
    if (journey.expiresAt && new Date() > new Date(journey.expiresAt)) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'PLANNING_JOURNEY_EXPIRED',
        message: 'Sessão de planejamento expirada',
      });
    }

    // 1. Claim by another user check
    if (journey.claimedUserId && journey.claimedUserId !== userId) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_JOURNEY_ALREADY_CLAIMED',
        message: 'Jornada já vinculada a outra conta',
      });
    }

    // 2. Idempotent re-claim by the SAME user check
    if (journey.claimedUserId === userId && journey.createdTripId) {
      return {
        journeyId: journey.id,
        tripId: journey.createdTripId,
        status: GuestJourneyStatus.CLAIMED,
        nextAction: 'CHECKOUT',
      };
    }

    // 3. Status eligibility check
    if (
      journey.status !== GuestJourneyStatus.PREVIEW_READY &&
      journey.status !== GuestJourneyStatus.CLAIMED
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_JOURNEY_NOT_CLAIMABLE',
        message:
          'Jornada de planejamento não está elegível para reivindicação (status deve ser PREVIEW_READY)',
      });
    }

    // 4. Validate generatedItinerary structure
    let generatedItinerary = journey.generatedItinerary as any;
    if (
      !generatedItinerary ||
      !Array.isArray(generatedItinerary.days) ||
      generatedItinerary.days.length === 0
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PLANNING_JOURNEY_NOT_CLAIMABLE',
        message: 'Roteiro gerado não encontrado ou inválido para materialização',
      });
    }

    const claimDestinations = Array.isArray(journey.destinations)
      ? (journey.destinations as any[])
      : [];
    const repaired = await this.fillMissingPreviewCoordinates(
      generatedItinerary.days,
      claimDestinations[0]?.name,
      journey.id,
      generatedItinerary,
    );
    if (repaired) generatedItinerary = repaired;

    // Atomic transaction for Trip creation and GuestJourney linking with safe timeout
    return this.prisma.$transaction(
      async (tx) => {
        // Re-fetch inside transaction for concurrency safety
        const currentJourney = await tx.guestJourney.findUnique({
          where: { id },
        });

        if (!currentJourney) {
          throw new NotFoundException({
            statusCode: 404,
            code: 'PLANNING_JOURNEY_NOT_FOUND',
            message: 'Jornada não encontrada',
          });
        }

        // Check again inside transaction for race conditions
        if (
          currentJourney.claimedUserId &&
          currentJourney.claimedUserId !== userId
        ) {
          throw new BadRequestException({
            statusCode: 400,
            code: 'PLANNING_JOURNEY_ALREADY_CLAIMED',
            message: 'Jornada já vinculada a outra conta',
          });
        }

        if (currentJourney.createdTripId) {
          return {
            journeyId: currentJourney.id,
            tripId: currentJourney.createdTripId,
            status: GuestJourneyStatus.CLAIMED,
            nextAction: 'CHECKOUT',
          };
        }

        const destinations = Array.isArray(currentJourney.destinations)
          ? (currentJourney.destinations as any[])
          : [];
        const persistedItinerary = (currentJourney.generatedItinerary ||
          generatedItinerary) as any;
        generatedItinerary = persistedItinerary;
        const primaryDestination = destinations[0]?.name || 'Destino';
        const tripTitle =
          destinations.length > 0
            ? `Viagem para ${destinations.map((d: any) => d.name).join(' & ')}`
            : 'Minha Viagem 2GO';

        let coverImage: string | null = destinations[0]?.coverImage || null;
        if (!coverImage && primaryDestination) {
          const baseMatch = await tx.baseTrip.findFirst({
            where: {
              destination: { contains: primaryDestination, mode: 'insensitive' },
              coverImage: { not: null },
            },
            select: { coverImage: true },
          });
          if (baseMatch?.coverImage) {
            coverImage = baseMatch.coverImage;
          }
        }

        const firstDest = destinations[0];
        const lastDest = destinations[destinations.length - 1];

        const startDateStr = firstDest?.arrivalDate;
        const endDateStr = lastDest?.departureDate;
        const startDate =
          startDateStr && !isNaN(new Date(startDateStr).getTime())
            ? new Date(startDateStr)
            : null;
        const endDate =
          endDateStr && !isNaN(new Date(endDateStr).getTime())
            ? new Date(endDateStr)
            : null;

        let arrivalDateTime: Date | null = null;
        if (firstDest?.arrivalDate) {
          const rawArrival = firstDest.arrivalTime
            ? new Date(`${firstDest.arrivalDate}T${firstDest.arrivalTime}:00`)
            : new Date(`${firstDest.arrivalDate}T00:00:00`);
          if (!isNaN(rawArrival.getTime())) arrivalDateTime = rawArrival;
        }

        let departureDateTime: Date | null = null;
        if (lastDest?.departureDate) {
          const rawDeparture = lastDest.departureTime
            ? new Date(`${lastDest.departureDate}T${lastDest.departureTime}:00`)
            : new Date(`${lastDest.departureDate}T00:00:00`);
          if (!isNaN(rawDeparture.getTime())) departureDateTime = rawDeparture;
        }

        // Materialize Trip
        const trip = await tx.trip.create({
          data: {
            userId,
            title: tripTitle,
            destination: primaryDestination,
            coverImage,
            startDate,
            endDate,
            arrivalDateTime,
            departureDateTime,
            allowedSwapsCount: 4,
            usedSwapsCount: 0,
            status: TripStatus.DRAFT,
            premiumUnlockedAt: null,
            preferences: {
              travelers: currentJourney.travelers,
              interests: currentJourney.interests,
              activityHours: currentJourney.activityHours,
              budgetLevel: currentJourney.budgetLevel,
              travelStyle: currentJourney.travelStyle,
              destinations, // Preservar lista completa multi-destino incluindo cidades intermediárias
            },
          },
        });

        // Materialize Days & Items (calendar-aligned length/dates)
        const alignedDays = alignGeneratedDaysToCalendar(
          generatedItinerary.days,
          destinations,
        );
        const usedDates = new Set<string>();
        for (const [dayIdx, day] of alignedDays.entries()) {
          const dayNumber = day.dayNumber || dayIdx + 1;
          let dayDate: Date | null = null;
          if (day.date) {
            const parsed = new Date(`${day.date}T00:00:00.000Z`);
            if (!isNaN(parsed.getTime())) dayDate = parsed;
          } else if (startDate) {
            const calc = new Date(startDate);
            calc.setUTCDate(calc.getUTCDate() + (dayNumber - 1));
            dayDate = calc;
          }

          if (dayDate) {
            let dateKey = dayDate.toISOString().slice(0, 10);
            while (usedDates.has(dateKey)) {
              dayDate.setDate(dayDate.getDate() + 1);
              dateKey = dayDate.toISOString().slice(0, 10);
            }
            usedDates.add(dateKey);
          }

          const tripDay = await tx.tripDay.create({
            data: {
              tripId: trip.id,
              dayNumber,
              date: dayDate,
              title: day.title || `Dia ${dayNumber}`,
              description: day.description || null,
            },
          });

          const items = Array.isArray(day.items) ? day.items : [];
          await Promise.all(
            items.map((item: any, itemIdx: number) => {
              const categoryMatch =
                Object.values(ItineraryCategory).find((c) => c === item.category) ||
                ItineraryCategory.TOURIST_ATTRACTION;

              const transitModeMatch =
                Object.values(TransitMode).find((m) => m === item.transitMode) ||
                TransitMode.WALKING;

              const ticketStatusMatch =
                Object.values(TicketStatus).find((s) => s === item.ticketStatus) ||
                (item.requiresTicket ? TicketStatus.TICKET_REQUIRED : TicketStatus.UNKNOWN);

              return tx.itineraryItem.create({
                data: {
                  tripDayId: tripDay.id,
                  title: String(item.title || 'Atividade').trim(),
                  description: item.description ? String(item.description).trim() : null,
                  category: categoryMatch,
                  location: item.location ? String(item.location).trim() : null,
                  googleMapsLink: item.googleMapsLink || null,
                  latitude: item.latitude != null && !isNaN(Number(item.latitude)) ? Number(item.latitude) : null,
                  longitude: item.longitude != null && !isNaN(Number(item.longitude)) ? Number(item.longitude) : null,
                  timeLabel: item.timeLabel || item.period || null,
                  period: item.period ? String(item.period).trim() : null,
                  duration: item.duration != null && !isNaN(Number(item.duration)) ? Math.round(Number(item.duration)) : null,
                  cost: item.cost != null && !isNaN(Number(item.cost)) ? Number(item.cost) : null,
                  currency: item.currency ? String(item.currency).toUpperCase().trim().slice(0, 3) : 'EUR',
                  notes: item.notes ? String(item.notes).trim() : null,
                  externalLink:
                    item.ticketUrl ||
                    item.reservationUrl ||
                    item.externalLink ||
                    null,
                  order: Number.isFinite(Number(item.order)) ? Number(item.order) : itemIdx + 1,
                  providerPlaceId: item.providerPlaceId || null,
                  placeProvider:
                    item.sourceType === 'PLACES' || item.providerPlaceId
                      ? placeProviderForId(item.providerPlaceId) || 'FOURSQUARE'
                      : null,
                  transitDistanceMeters:
                    item.transitDistanceMeters != null && !isNaN(Number(item.transitDistanceMeters))
                      ? Math.round(Number(item.transitDistanceMeters))
                      : null,
                  transitDurationMinutes:
                    item.transitDurationMinutes != null && !isNaN(Number(item.transitDurationMinutes))
                      ? Math.round(Number(item.transitDurationMinutes))
                      : null,
                  transitMode: transitModeMatch,
                  ticketStatus: ticketStatusMatch,
                },
              });
            }),
          );
        }

        // Link GuestJourney to User and Trip and set status CLAIMED
        await tx.guestJourney.update({
          where: { id },
          data: {
            claimedUserId: userId,
            createdTripId: trip.id,
            status: GuestJourneyStatus.CLAIMED,
          },
        });

        return {
          journeyId: currentJourney.id,
          tripId: trip.id,
          status: GuestJourneyStatus.CLAIMED,
          nextAction: 'CHECKOUT',
        };
      },
      {
        maxWait: 15000,
        timeout: 30000,
      },
    );
  }

  /**
   * Prévia e claim precisam da coordenada gravada. Se a geração deixou
   * latitude/longitude vazias, geocodifica o texto salvo e persiste no JSON.
   * Refeição genérica usa o endereço, sem escolher um estabelecimento.
   */
  private async fillMissingPreviewCoordinates(
    days: any[],
    destination: string | undefined,
    journeyId: string,
    generatedItinerary: any,
  ): Promise<any | null> {
    if (!this.placesService?.geocodeSavedPlace) return null;
    let changed = false;
    for (const day of days || []) {
      const placeOfDay = day?.destination || destination;
      for (const item of day?.items || []) {
        if (finiteCoord(item?.latitude) != null && finiteCoord(item?.longitude) != null) {
          continue;
        }
        if (String(item?.category || '') === 'TRANSPORT') continue;
        const query = savedPlaceQuery({
          title: item?.title,
          location: item?.location,
          destination: placeOfDay,
        });
        if (query.length < 3) continue;
        if (isGenericMealTitle(item?.title) && !String(item?.location || '').trim()) {
          continue;
        }
        try {
          const hit = await this.placesService.geocodeSavedPlace(query, undefined, {
            requireNameMatch: !isGenericMealTitle(item?.title),
          });
          const latitude = finiteCoord(hit?.latitude);
          const longitude = finiteCoord(hit?.longitude);
          if (latitude == null || longitude == null) continue;
          item.latitude = latitude;
          item.longitude = longitude;
          if (!item.location && hit?.formattedAddress) {
            item.location = hit.formattedAddress;
          }
          changed = true;
        } catch (err: any) {
          this.logger.warn(
            `Coordenada da prévia não preenchida para "${item?.title}": ${err?.message || err}`,
          );
        }
      }
    }
    if (!changed) return null;
    const next = { ...(generatedItinerary || {}), days };
    try {
      await this.prisma.guestJourney.update({
        where: { id: journeyId },
        data: { generatedItinerary: next },
      });
    } catch (err: any) {
      this.logger.warn(
        `Não gravou coordenada da prévia: ${err?.message || err}`,
      );
    }
    return next;
  }

  private mapToResponse(journey: any): PlanningSessionResponseDto {
    const activityHours = journey.activityHours
      ? {
          startTime: journey.activityHours.startTime || journey.activityHours.start,
          endTime: journey.activityHours.endTime || journey.activityHours.end,
        }
      : undefined;

    return {
      id: journey.id,
      status: journey.status,
      answersVersion: journey.answersVersion,
      currentStep: journey.currentStep,
      destinations: journey.destinations || undefined,
      travelers: journey.travelers || undefined,
      interests: journey.interests || undefined,
      activityHours,
      activityWindow: activityHours,
      travelStyle: journey.travelStyle || undefined,
      budgetLevel: journey.budgetLevel || undefined,
      expiresAt: journey.expiresAt,
      createdAt: journey.createdAt,
      updatedAt: journey.updatedAt,
    };
  }

  private mapToGenerationStatusResponse(journey: any): GenerationStatusResponseDto {
    return {
      id: journey.id,
      status: journey.status,
      generationStartedAt: journey.generationStartedAt || undefined,
      generationCompletedAt: journey.generationCompletedAt || undefined,
      generationFailedAt: journey.generationFailedAt || undefined,
      generationErrorCode: journey.generationErrorCode || undefined,
    };
  }
}

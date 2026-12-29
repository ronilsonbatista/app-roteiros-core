import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlacesService } from '../places/places.service';
import {
  PLACE_PROVIDER_MANUAL,
  placeProviderForId,
} from '../places/place-provider.util';
import { CreateTripDto } from '../trips/dto/create-trip.dto';
import { UpdateTripDto } from '../trips/dto/update-trip.dto';
import { CreateTripDayDto } from '../trip-days/dto/create-trip-day.dto';
import { UpdateTripDayDto } from '../trip-days/dto/update-trip-day.dto';
import { CreateItineraryItemDto } from '../itinerary/dto/create-itinerary-item.dto';
import { UpdateItineraryItemDto } from '../itinerary/dto/update-itinerary-item.dto';
import { ReorderItineraryItemDto } from '../itinerary/dto/reorder-itinerary-item.dto';
import { InviteParticipantDto } from '../participants/dto/invite-participant.dto';
import { TripStatus } from '@prisma/client';
import { randomUUID } from 'crypto';
import {
  recalculateDayTimeLabels,
  recalculateDayTransits,
} from '../trips/itinerary-schedule.util';
import { toPrismaDateTime } from '../common/datetime/prisma-datetime';

@Injectable()
export class AdminTripsService {
  constructor(
    private prisma: PrismaService,
    private placesService: PlacesService,
  ) {}

  async findAll(filters: {
    userId?: string;
    destination?: string;
    status?: TripStatus;
    premium?: boolean;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) {
    const {
      userId,
      destination,
      status,
      premium,
      startDate,
      endDate,
      page = 1,
      limit = 10,
    } = filters;
    const skip = (page - 1) * limit;

    const where: any = {};

    if (userId) {
      where.userId = userId;
    }

    if (destination) {
      where.destination = { contains: destination, mode: 'insensitive' };
    }

    if (status) {
      where.status = status;
    }

    if (premium !== undefined) {
      if (premium) {
        where.premiumUnlockedAt = { not: null };
      } else {
        where.premiumUnlockedAt = null;
      }
    }

    if (startDate) {
      where.startDate = { gte: new Date(startDate) };
    }

    if (endDate) {
      where.endDate = { lte: new Date(endDate) };
    }

    const [trips, total] = await Promise.all([
      this.prisma.trip.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              fullName: true,
              photoUrl: true,
            },
          },
          _count: {
            select: {
              days: true,
              participants: true,
            },
          },
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.trip.count({ where }),
    ]);

    return {
      data: trips,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(tripId: string) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            photoUrl: true,
            blockedAt: true,
          },
        },
        days: {
          include: {
            items: {
              orderBy: { order: 'asc' },
            },
          },
          orderBy: { dayNumber: 'asc' },
        },
        participants: {
          include: {
            invitedBy: {
              select: { id: true, email: true, fullName: true },
            },
            acceptedBy: {
              select: { id: true, email: true, fullName: true },
            },
          },
        },
        accommodation: true,
        purchases: true,
      },
    });

    if (!trip) {
      throw new NotFoundException('Viagem não encontrada');
    }

    return trip;
  }

  async create(userId: string, dto: CreateTripDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const { startDate, endDate, arrivalDateTime, departureDateTime, ...rest } = dto;

    return this.prisma.trip.create({
      data: {
        ...rest,
        startDate: startDate ? new Date(startDate) : undefined,
        endDate: endDate ? new Date(endDate) : undefined,
        arrivalDateTime: arrivalDateTime ? new Date(arrivalDateTime) : undefined,
        departureDateTime: departureDateTime ? new Date(departureDateTime) : undefined,
        userId,
      },
    });
  }

  async update(tripId: string, dto: UpdateTripDto) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) {
      throw new NotFoundException('Viagem não encontrada');
    }

    const { startDate, endDate, arrivalDateTime, departureDateTime, ...rest } = dto;
    const updateData: any = { ...rest };

    if (startDate !== undefined) {
      updateData.startDate = startDate ? new Date(startDate) : null;
    }
    if (endDate !== undefined) {
      updateData.endDate = endDate ? new Date(endDate) : null;
    }
    if (arrivalDateTime !== undefined) {
      updateData.arrivalDateTime = arrivalDateTime ? new Date(arrivalDateTime) : null;
    }
    if (departureDateTime !== undefined) {
      updateData.departureDateTime = departureDateTime ? new Date(departureDateTime) : null;
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: updateData,
    });
  }

  async remove(tripId: string) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) {
      throw new NotFoundException('Viagem não encontrada');
    }

    return this.prisma.trip.delete({
      where: { id: tripId },
    });
  }

  async createDay(tripId: string, dto: CreateTripDayDto) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) {
      throw new NotFoundException('Viagem não encontrada');
    }

    const { date, ...rest } = dto;
    return this.prisma.tripDay.create({
      data: {
        ...rest,
        date: date ? toPrismaDateTime(date) ?? undefined : undefined,
        tripId,
      },
    });
  }

  async updateDay(dayId: string, dto: UpdateTripDayDto) {
    const day = await this.prisma.tripDay.findUnique({ where: { id: dayId } });
    if (!day) {
      throw new NotFoundException('Dia de viagem não encontrado');
    }

    const { date, ...rest } = dto;
    const data: Record<string, unknown> = { ...rest };
    if (date !== undefined) {
      data.date = toPrismaDateTime(date);
    }

    return this.prisma.tripDay.update({
      where: { id: dayId },
      data,
    });
  }

  async removeDay(dayId: string) {
    const day = await this.prisma.tripDay.findUnique({ where: { id: dayId } });
    if (!day) {
      throw new NotFoundException('Dia de viagem não encontrado');
    }

    return this.prisma.tripDay.delete({
      where: { id: dayId },
    });
  }

  async createItineraryItem(tripDayId: string, dto: CreateItineraryItemDto) {
    const day = await this.prisma.tripDay.findUnique({
      where: { id: tripDayId },
    });
    if (!day) {
      throw new NotFoundException('Dia de viagem não encontrado');
    }

    let providerPlaceId = dto.providerPlaceId?.trim() || null;
    let placeProvider = dto.placeProvider?.trim() || null;
    let latitude = dto.latitude ?? null;
    let longitude = dto.longitude ?? null;
    let location = dto.location ?? null;
    let googleMapsLink = dto.googleMapsLink ?? null;

    if (providerPlaceId) {
      try {
        const details =
          await this.placesService.getPlaceDetails(providerPlaceId);
        if (details) {
          providerPlaceId = details.providerPlaceId || providerPlaceId;
          placeProvider = placeProviderForId(providerPlaceId);
          if (details.latitude != null && details.longitude != null) {
            latitude = details.latitude;
            longitude = details.longitude;
          }
          if (details.formattedAddress && !location) {
            location = details.formattedAddress;
          }
          if (details.googleMapsUri && !googleMapsLink) {
            googleMapsLink = details.googleMapsUri;
          }
        } else if (dto.title) {
          const manual = this.placesService.manualPlaceFromKnownFields({
            name: dto.title,
            address: location,
            latitude,
            longitude,
          });
          providerPlaceId = manual.providerPlaceId || null;
          placeProvider = PLACE_PROVIDER_MANUAL;
        } else {
          providerPlaceId = null;
          placeProvider = null;
        }
      } catch {
        if (dto.title) {
          const manual = this.placesService.manualPlaceFromKnownFields({
            name: dto.title,
            address: location,
            latitude,
            longitude,
          });
          providerPlaceId = manual.providerPlaceId || null;
          placeProvider = PLACE_PROVIDER_MANUAL;
        } else {
          providerPlaceId = null;
          placeProvider = null;
        }
      }
    }

    const { providerPlaceId: _p, placeProvider: _pp, order, ...rest } = dto;
    let resolvedOrder = order;
    if (resolvedOrder == null) {
      const last = await this.prisma.itineraryItem.findFirst({
        where: { tripDayId },
        orderBy: { order: 'desc' },
        select: { order: true },
      });
      resolvedOrder = (last?.order ?? 0) + 1;
    }
    const item = await this.prisma.itineraryItem.create({
      data: {
        ...rest,
        order: resolvedOrder,
        location: location ?? undefined,
        latitude: latitude ?? undefined,
        longitude: longitude ?? undefined,
        googleMapsLink: googleMapsLink ?? undefined,
        providerPlaceId,
        placeProvider,
        tripDayId,
        isUserModified: dto.isUserModified ?? true,
      },
    });

    await recalculateDayTransits(tripDayId, this.prisma);
    await recalculateDayTimeLabels(tripDayId, this.prisma);

    return (
      (await this.prisma.itineraryItem.findUnique({
        where: { id: item.id },
      })) ?? item
    );
  }

  async updateItineraryItem(itemId: string, dto: UpdateItineraryItemDto) {
    const item = await this.prisma.itineraryItem.findUnique({
      where: { id: itemId },
    });
    if (!item) {
      throw new NotFoundException('Item de itinerário não encontrado');
    }

    const updated = await this.prisma.itineraryItem.update({
      where: { id: itemId },
      data: {
        ...dto,
        isUserModified: true,
      },
    });

    if (dto.duration !== undefined) {
      await recalculateDayTimeLabels(item.tripDayId, this.prisma);
    }
    if (
      dto.duration !== undefined ||
      dto.latitude !== undefined ||
      dto.longitude !== undefined ||
      dto.location !== undefined
    ) {
      await recalculateDayTransits(item.tripDayId, this.prisma);
    }

    return updated;
  }

  async removeItineraryItem(itemId: string) {
    const item = await this.prisma.itineraryItem.findUnique({
      where: { id: itemId },
    });
    if (!item) {
      throw new NotFoundException('Item de itinerário não encontrado');
    }

    const result = await this.prisma.itineraryItem.delete({
      where: { id: itemId },
    });

    await recalculateDayTransits(item.tripDayId, this.prisma);
    await recalculateDayTimeLabels(item.tripDayId, this.prisma);

    return result;
  }

  async reorderItineraryItem(itemId: string, dto: ReorderItineraryItemDto) {
    const item = await this.prisma.itineraryItem.findUnique({
      where: { id: itemId },
    });
    if (!item) {
      throw new NotFoundException('Item de itinerário não encontrado');
    }

    const updated = await this.prisma.itineraryItem.update({
      where: { id: itemId },
      data: {
        order: dto.order,
      },
    });

    await recalculateDayTransits(item.tripDayId, this.prisma);
    await recalculateDayTimeLabels(item.tripDayId, this.prisma);

    return updated;
  }

  async findParticipants(tripId: string) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) {
      throw new NotFoundException('Viagem não encontrada');
    }

    return this.prisma.tripParticipant.findMany({
      where: { tripId },
      include: {
        invitedBy: {
          select: { id: true, email: true, fullName: true },
        },
        acceptedBy: {
          select: { id: true, email: true, fullName: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async inviteParticipant(
    tripId: string,
    dto: InviteParticipantDto,
    adminId: string,
  ) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) {
      throw new NotFoundException('Viagem não encontrada');
    }

    const email = dto.email.toLowerCase().trim();

    const existing = await this.prisma.tripParticipant.findUnique({
      where: { tripId_email: { tripId, email } },
    });
    if (existing) {
      throw new BadRequestException('E-mail já convidado para esta viagem');
    }

    const guestCount = await this.prisma.tripParticipant.count({
      where: { tripId },
    });
    if (1 + guestCount >= 8) {
      throw new BadRequestException(
        'O roteiro aceita no máximo 8 pessoas, contando o dono e os convidados.',
      );
    }

    const inviteToken = randomUUID();

    return this.prisma.tripParticipant.create({
      data: {
        tripId,
        email,
        invitedById: trip.userId, // Definido como o dono da viagem para consistência do convite
        inviteToken,
      },
    });
  }

  async removeParticipant(tripId: string, participantId: string) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) {
      throw new NotFoundException('Viagem não encontrada');
    }

    const participant = await this.prisma.tripParticipant.findUnique({
      where: { id: participantId },
    });
    if (!participant || participant.tripId !== tripId) {
      throw new NotFoundException('Participante não encontrado nesta viagem');
    }

    return this.prisma.tripParticipant.delete({
      where: { id: participantId },
    });
  }

  async unlockPremium(tripId: string) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) {
      throw new NotFoundException('Viagem não encontrada');
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: {
        premiumUnlockedAt: new Date(),
      },
    });
  }

  async lockPremium(tripId: string) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) {
      throw new NotFoundException('Viagem não encontrada');
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: {
        premiumUnlockedAt: null,
      },
    });
  }
}

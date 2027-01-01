import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlacesService } from '../places/places.service';
import {
  PLACE_PROVIDER_MANUAL,
  placeProviderForId,
} from '../places/place-provider.util';
import { CreateTripDto } from './dto/create-trip.dto';
import { UpdateTripDto } from './dto/update-trip.dto';
import { UpsertAccommodationDto } from './dto/upsert-accommodation.dto';
import { CreateTripDayDto } from '../trip-days/dto/create-trip-day.dto';
import { Role } from '@prisma/client';
import {
  isCollapsedTimeLabel,
  recalculateDayTimeLabels,
  recalculateDayTransits,
} from './itinerary-schedule.util';
import { toPrismaDateTime } from '../common/datetime/prisma-datetime';
import { weatherIconFromCode } from './trip-weather';
import {
  destinationForDay,
  isNearAnchor,
  PlaceCoord,
  readCoord,
  resolveAnchor,
  tripDestinationNames,
} from '../itinerary/place-anchor.util';
import {
  isGenericMealTitle,
  savedPlaceQuery,
} from '../places/saved-place-align.util';

@Injectable()
export class TripsService {
  constructor(
    private prisma: PrismaService,
    private placesService: PlacesService,
  ) {}

  async create(userId: string, dto: CreateTripDto) {
    const { startDate, endDate, arrivalDateTime, departureDateTime, ...rest } =
      dto;
    return this.prisma.trip.create({
      data: {
        ...rest,
        startDate: startDate ? toPrismaDateTime(startDate) ?? undefined : undefined,
        endDate: endDate ? toPrismaDateTime(endDate) ?? undefined : undefined,
        arrivalDateTime: arrivalDateTime
          ? toPrismaDateTime(arrivalDateTime) ?? undefined
          : undefined,
        departureDateTime: departureDateTime
          ? toPrismaDateTime(departureDateTime) ?? undefined
          : undefined,
        userId,
      },
    });
  }

  async findAll(userId: string) {
    return this.prisma.trip.findMany({
      where: { userId },
      include: { days: true },
    });
  }

  async findOne(userId: string, tripId: string, allowViewer: boolean = false) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        days: {
          orderBy: { dayNumber: 'asc' },
          include: { items: { orderBy: { order: 'asc' } } },
        },
        accommodation: true,
        participants: true,
        createdFromGuestJourneys: true,
        purchases: true,
      },
    });

    if (!trip) throw new NotFoundException('Viagem não encontrada');

    const isOwner = trip.userId === userId;
    let isViewer = false;

    if (!isOwner && allowViewer) {
      const participant = trip.participants.find(
        (p) => p.acceptedById === userId && p.accepted === true,
      );
      if (participant) {
        isViewer = true;
      }
    }

    if (!isOwner && !isViewer) {
      throw new ForbiddenException('Acesso negado');
    }

    await this.fillMissingCoordinates(trip);
    await this.repairCollapsedDayTimes(trip);

    // Remove internal relations before returning
    const { participants, createdFromGuestJourneys, purchases, ...tripData } =
      trip;

    const withGuestFlag = <T extends object>(payload: T) => ({
      ...payload,
      isGuest: isViewer,
      isOwner,
    });

    await this.placesService.attachTripItemPhotos?.(tripData);
    return withGuestFlag(tripData);
  }

  private async repairCollapsedDayTimes(trip: {
    days: Array<{
      id: string;
      items: Array<{
        id: string;
        timeLabel?: string | null;
        duration?: number | null;
      }>;
    }>;
  }) {
    for (const day of trip.days || []) {
      const collapsed = (day.items || []).some((item) =>
        isCollapsedTimeLabel(item.timeLabel, item.duration),
      );
      if (!collapsed || !day.id) continue;
      await recalculateDayTimeLabels(day.id, this.prisma);
      const refreshed = await this.prisma.itineraryItem.findMany({
        where: { tripDayId: day.id },
        orderBy: { order: 'asc' },
      });
      const byId = new Map(refreshed.map((item) => [item.id, item.timeLabel]));
      for (const item of day.items || []) {
        if (byId.has(item.id)) item.timeLabel = byId.get(item.id) ?? item.timeLabel;
      }
    }
  }

  async getWeather(userId: string, tripId: string) {
    const trip = await this.findOne(userId, tripId, true);
    const days = Array.isArray((trip as any).days) ? (trip as any).days : [];
    let latitude: number | null = null;
    let longitude: number | null = null;
    for (const day of days) {
      for (const item of day.items || []) {
        if (item?.latitude != null && item?.longitude != null) {
          latitude = Number(item.latitude);
          longitude = Number(item.longitude);
          break;
        }
      }
      if (latitude != null && longitude != null) break;
    }
    if (latitude == null || longitude == null) {
      const destination = String((trip as any).destination || '').trim();
      if (destination) {
        try {
          const hits = await this.placesService.searchPlaces(destination);
          const hit = (hits || []).find(
            (place) => place?.latitude != null && place?.longitude != null,
          );
          if (hit) {
            latitude = Number(hit.latitude);
            longitude = Number(hit.longitude);
          }
        } catch {
          // Sem coordenada, o app simplesmente não mostra ícone.
        }
      }
    }
    if (latitude == null || longitude == null) {
      return { days: [] };
    }

    const url =
      'https://api.open-meteo.com/v1/forecast' +
      `?latitude=${encodeURIComponent(String(latitude))}` +
      `&longitude=${encodeURIComponent(String(longitude))}` +
      '&daily=weather_code,temperature_2m_max' +
      '&timezone=auto&forecast_days=16';
    const response = await fetch(url);
    if (!response.ok) {
      return { days: [] };
    }
    const payload = (await response.json()) as {
      daily?: { time?: string[]; weather_code?: number[]; temperature_2m_max?: number[] };
    };
    const times = payload.daily?.time || [];
    return {
      days: times.map((date, index) => {
        const code = payload.daily?.weather_code?.[index] ?? null;
        return {
          date,
          weatherCode: code,
          icon: weatherIconFromCode(code),
          temperatureMax: payload.daily?.temperature_2m_max?.[index] ?? null,
        };
      }),
    };
  }

  async update(userId: string, tripId: string, dto: UpdateTripDto) {
    await this.findOne(userId, tripId, false); // verifica se existe e pertence ao user (apenas owner)
    const { startDate, endDate, arrivalDateTime, departureDateTime, ...rest } =
      dto;
    const data: Record<string, unknown> = { ...rest };
    if (startDate !== undefined) {
      data.startDate = toPrismaDateTime(startDate);
    }
    if (endDate !== undefined) {
      data.endDate = toPrismaDateTime(endDate);
    }
    if (arrivalDateTime !== undefined) {
      data.arrivalDateTime = toPrismaDateTime(arrivalDateTime);
    }
    if (departureDateTime !== undefined) {
      data.departureDateTime = toPrismaDateTime(departureDateTime);
    }
    return this.prisma.trip.update({
      where: { id: tripId },
      data,
    });
  }

  async remove(userId: string, tripId: string) {
    await this.findOne(userId, tripId, false); // apenas owner
    return this.prisma.trip.delete({
      where: { id: tripId },
    });
  }

  async createDay(userId: string, tripId: string, dto: CreateTripDayDto) {
    await this.findOne(userId, tripId, false); // apenas owner
    const { date, ...rest } = dto;
    return this.prisma.tripDay.create({
      data: {
        ...rest,
        date: date ? toPrismaDateTime(date) ?? undefined : undefined,
        tripId,
      },
    });
  }

  async getAccommodation(user: any, tripId: string) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: { accommodation: true },
    });
    if (!trip) throw new NotFoundException('Viagem não encontrada');

    const currentUserId = typeof user === 'string' ? user : user?.userId || user?.id || user?.sub;
    const isOwner = trip.userId === currentUserId;
    const isAdmin = user?.role === 'ADMIN' || user?.role === Role.ADMIN;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('Acesso negado');
    }

    return trip.accommodation;
  }

  async upsertAccommodation(
    user: any,
    tripId: string,
    dto: UpsertAccommodationDto,
  ) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: { accommodation: true },
    });
    if (!trip) throw new NotFoundException('Viagem não encontrada');

    const currentUserId = typeof user === 'string' ? user : user?.userId || user?.id || user?.sub;
    const isOwner = trip.userId === currentUserId;
    const isAdmin = user?.role === 'ADMIN' || user?.role === Role.ADMIN;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('Acesso negado');
    }

    // Validate providerPlaceId if provided (strip fake place ID)
    let validatedPlaceId = dto.providerPlaceId || null;
    let latitude = dto.latitude ?? null;
    let longitude = dto.longitude ?? null;
    let address = dto.address ?? null;

    if (validatedPlaceId) {
      try {
        const details =
          await this.placesService.getPlaceDetails(validatedPlaceId);
        if (details) {
          validatedPlaceId = details.providerPlaceId || validatedPlaceId;
          if (details.latitude != null && details.longitude != null) {
            latitude = details.latitude;
            longitude = details.longitude;
          }
          if (details.formattedAddress && !address) {
            address = details.formattedAddress;
          }
        } else if (dto.name) {
          const manual = this.placesService.manualPlaceFromKnownFields({
            name: dto.name,
            address,
            latitude,
            longitude,
          });
          validatedPlaceId = manual.providerPlaceId || null;
        } else {
          validatedPlaceId = null;
        }
      } catch {
        if (dto.name) {
          const manual = this.placesService.manualPlaceFromKnownFields({
            name: dto.name,
            address,
            latitude,
            longitude,
          });
          validatedPlaceId = manual.providerPlaceId || null;
        } else {
          validatedPlaceId = null;
        }
      }
    }

    // Manual addresses arrive without coordinates. Resolve them so the map,
    // directions and day transit can use the saved lodging.
    if (latitude == null || longitude == null) {
      const query = [
        dto.name,
        address,
        dto.neighborhood,
        dto.zipCode,
        trip.destination,
      ]
        .map((part) => String(part || '').trim())
        .filter(Boolean)
        .join(', ');
      if (query) {
        try {
          const hit =
            (await this.placesService.geocodeSavedPlace?.(query, undefined, {
              requireNameMatch: false,
            })) ||
            null;
          if (hit?.latitude != null && hit?.longitude != null) {
            latitude = Number(hit.latitude);
            longitude = Number(hit.longitude);
            if (!validatedPlaceId && hit.providerPlaceId) {
              validatedPlaceId = hit.providerPlaceId;
            }
            if (!address && hit.formattedAddress) {
              address = hit.formattedAddress;
            }
          } else {
            const hits = await this.placesService.searchPlaces(query);
            const searchHit = (hits || []).find(
              (place) => place?.latitude != null && place?.longitude != null,
            );
            if (searchHit?.latitude != null && searchHit?.longitude != null) {
              latitude = Number(searchHit.latitude);
              longitude = Number(searchHit.longitude);
              if (!validatedPlaceId && searchHit.providerPlaceId) {
                validatedPlaceId = searchHit.providerPlaceId;
              }
              if (!address && searchHit.formattedAddress) {
                address = searchHit.formattedAddress;
              }
            }
          }
        } catch {
          // Keep the typed address when geocoding is unavailable.
        }
      }
    }

    if (!validatedPlaceId && dto.name) {
      const manual = this.placesService.manualPlaceFromKnownFields({
        name: dto.name,
        address,
        latitude,
        longitude,
      });
      validatedPlaceId = manual.providerPlaceId || null;
    }

    const accommodation = await this.prisma.tripAccommodation.upsert({
      where: { tripId },
      create: {
        tripId,
        name: dto.name,
        address,
        neighborhood: dto.neighborhood,
        zipCode: dto.zipCode,
        latitude,
        longitude,
        providerPlaceId: validatedPlaceId,
        checkInDateTime: dto.checkInDateTime
          ? new Date(dto.checkInDateTime)
          : null,
        checkOutDateTime: dto.checkOutDateTime
          ? new Date(dto.checkOutDateTime)
          : null,
        checkInDate: dto.checkInDate ? new Date(dto.checkInDate) : null,
        checkInTime: dto.checkInTime,
        checkOutDate: dto.checkOutDate ? new Date(dto.checkOutDate) : null,
        checkOutTime: dto.checkOutTime,
      },
      update: {
        name: dto.name,
        address,
        neighborhood: dto.neighborhood,
        zipCode: dto.zipCode,
        latitude,
        longitude,
        providerPlaceId: validatedPlaceId,
        checkInDateTime: dto.checkInDateTime
          ? new Date(dto.checkInDateTime)
          : null,
        checkOutDateTime: dto.checkOutDateTime
          ? new Date(dto.checkOutDateTime)
          : null,
        checkInDate: dto.checkInDate ? new Date(dto.checkInDate) : null,
        checkInTime: dto.checkInTime,
        checkOutDate: dto.checkOutDate ? new Date(dto.checkOutDate) : null,
        checkOutTime: dto.checkOutTime,
      },
    });

    // Recalculate transit for Day 1
    const day1 = await this.prisma.tripDay.findFirst({
      where: { tripId, dayNumber: 1 },
    });
    if (day1) {
      await recalculateDayTransits(day1.id, this.prisma);
    }

    return accommodation;
  }

  async removeAccommodation(user: any, tripId: string) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: { accommodation: true },
    });
    if (!trip) throw new NotFoundException('Viagem não encontrada');

    const currentUserId = typeof user === 'string' ? user : user?.userId || user?.id || user?.sub;
    const isOwner = trip.userId === currentUserId;
    const isAdmin = user?.role === 'ADMIN' || user?.role === Role.ADMIN;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('Acesso negado');
    }

    await this.prisma.tripAccommodation.deleteMany({
      where: { tripId },
    });

    const day1 = await this.prisma.tripDay.findFirst({
      where: { tripId, dayNumber: 1 },
    });
    if (day1) {
      await recalculateDayTransits(day1.id, this.prisma);
    }

    return { message: 'Hospedagem removida com sucesso' };
  }

  /**
   * Existing itineraries can reach the map with empty coordinates.
   * Look the place up once, persist it, and return the filled item.
   */
  private async searchNearbyPlace(
    query: string,
    anchor: { latitude: number; longitude: number } | null,
    bias:
      | {
          locationBias: {
            latitude: number;
            longitude: number;
            radiusMeters: number;
          };
        }
      | undefined,
  ) {
    const attempts = bias ? [bias, undefined] : [undefined];
    for (const opts of attempts) {
      try {
        const hits = await this.placesService.searchPlaces(query, opts);
        const hit = (hits || []).find((place) => {
          const coord = readCoord(place?.latitude, place?.longitude);
          if (!coord) return false;
          if (!anchor) return true;
          return isNearAnchor(coord, anchor);
        });
        if (hit) return hit;
      } catch {
        // Tenta de novo sem o viés de mapa.
      }
    }
    if (this.placesService.geocodeSavedPlace) {
      try {
        const geo = await this.placesService.geocodeSavedPlace(
          query,
          bias?.locationBias,
          { requireNameMatch: true },
        );
        const coord = readCoord(geo?.latitude, geo?.longitude);
        if (coord && (!anchor || isNearAnchor(coord, anchor))) {
          return {
            latitude: coord.latitude,
            longitude: coord.longitude,
            providerPlaceId: geo?.providerPlaceId || null,
            formattedAddress: geo?.formattedAddress || null,
            googleMapsUri: null,
          };
        }
      } catch {
        return null;
      }
    }
    return null;
  }

  /** One Places lookup per city for the whole repair pass. */
  private async cityCoord(
    city: string,
    cache: Map<string, PlaceCoord | null>,
  ): Promise<PlaceCoord | null> {
    const key = city.trim().toLowerCase();
    if (!key) return null;
    if (cache.has(key)) return cache.get(key) ?? null;
    let coord: PlaceCoord | null = null;
    try {
      const hits = await this.placesService.searchPlaces(city);
      const hit = (hits || []).find((place) =>
        readCoord(place?.latitude, place?.longitude),
      );
      coord = hit ? readCoord(hit.latitude, hit.longitude) : null;
    } catch {
      coord = null;
    }
    if (!coord && this.placesService.geocodeSavedPlace) {
      try {
        const geo = await this.placesService.geocodeSavedPlace(city, undefined, {
          requireNameMatch: false,
        });
        coord = geo ? readCoord(geo.latitude, geo.longitude) : null;
      } catch {
        coord = null;
      }
    }
    cache.set(key, coord);
    return coord;
  }

  private async fillMissingCoordinates(trip: {
    destination: string;
    preferences?: unknown;
    days: Array<{
      id?: string;
      date?: Date | string | null;
      dayNumber?: number;
      items: Array<{
        id: string;
        title: string;
        description?: string | null;
        category?: string | null;
        latitude: unknown;
        longitude: unknown;
        transitDistanceMeters?: number | null;
        transitDurationMinutes?: number | null;
        transitMode?: string | null;
        location?: string | null;
        providerPlaceId?: string | null;
        placeProvider?: string | null;
        googleMapsLink?: string | null;
      }>;
    }>;
    accommodation?: {
      id?: string;
      name?: string | null;
      address?: string | null;
      latitude: unknown;
      longitude: unknown;
      providerPlaceId?: string | null;
    } | null;
  }) {
    const destination = String(trip.destination || '').trim();
    const allItems = (trip.days || []).flatMap((day) => day.items || []);
    const cityCache = new Map<string, PlaceCoord | null>();
    let tripAnchor = resolveAnchor(trip.accommodation, allItems);
    if (!tripAnchor && destination) {
      tripAnchor = await this.cityCoord(destination, cityCache);
    }
    // A multi-destination trip has one city per day. A stop in Paris is not
    // "far" just because the stay or the first city is Rome.
    const cities = tripDestinationNames(trip.preferences, destination);
    const multiCity = cities.length > 1;
    const cityAnchors: PlaceCoord[] = [];
    if (multiCity) {
      for (const city of cities) {
        const coord = await this.cityCoord(city, cityCache);
        if (coord) cityAnchors.push(coord);
      }
    }
    const nearAnyCity = (coord: PlaceCoord | null) =>
      cityAnchors.some((city) => isNearAnchor(coord, city));

    for (const day of trip.days || []) {
      const dayCity = destinationForDay(trip.preferences, day);
      let anchor = tripAnchor;
      if (dayCity && dayCity.toLowerCase() !== destination.toLowerCase()) {
        anchor =
          resolveAnchor(null, day.items || []) ??
          (await this.cityCoord(dayCity, cityCache)) ??
          tripAnchor;
      } else if (dayCity) {
        anchor = tripAnchor ?? (await this.cityCoord(dayCity, cityCache));
      }
      const bias = anchor
        ? {
            locationBias: {
              latitude: anchor.latitude,
              longitude: anchor.longitude,
              radiusMeters: 50000,
            },
          }
        : undefined;
      const placeOfDay = dayCity || destination;
      for (const item of day.items || []) {
        if (item.category === 'TRANSPORT') continue;
        if (this.placesService.alignSavedPlace) {
          try {
            const aligned = await this.placesService.alignSavedPlace({
              title: item.title,
              location: item.location,
              latitude: item.latitude as number | null,
              longitude: item.longitude as number | null,
              destination: placeOfDay,
              providerPlaceId: item.providerPlaceId,
              category: item.category,
            });
            if (aligned.changed) {
              await this.prisma.itineraryItem.update({
                where: { id: item.id },
                data: {
                  latitude: aligned.latitude,
                  longitude: aligned.longitude,
                  location: aligned.location,
                  description: aligned.description,
                  providerPlaceId: aligned.providerPlaceId,
                },
              });
              item.latitude = aligned.latitude;
              item.longitude = aligned.longitude;
              item.location = aligned.location;
              item.description = aligned.description;
              item.providerPlaceId = aligned.providerPlaceId;
            }
          } catch {
            // Segue o reparo antigo de coordenada vazia ou longe da cidade.
          }
        }
        const current = readCoord(item.latitude, item.longitude);
        if (current && anchor && isNearAnchor(current, anchor)) continue;
        if (current && multiCity && !dayCity && nearAnyCity(current)) continue;
        const query = isGenericMealTitle(item.title)
          ? savedPlaceQuery({
              title: item.title,
              location: item.location,
              destination: placeOfDay,
            })
          : [item.title, placeOfDay]
              .map((part) => String(part || '').trim())
              .filter(Boolean)
              .join(', ');
        if (query.length < 2) continue;
        if (isGenericMealTitle(item.title) && !String(item.location || '').trim()) {
          continue;
        }
        try {
          let hit: {
            latitude?: unknown;
            longitude?: unknown;
            providerPlaceId?: string | null;
            formattedAddress?: string | null;
            googleMapsUri?: string | null;
          } | null = null;
          if (item.providerPlaceId && anchor) {
            try {
              const details = await this.placesService.getPlaceDetails(
                item.providerPlaceId,
              );
              if (
                isNearAnchor(
                  readCoord(details?.latitude, details?.longitude),
                  anchor,
                )
              ) {
                hit = details;
              }
            } catch {
              hit = null;
            }
          }
          if (!hit) {
            hit = await this.searchNearbyPlace(query, anchor, bias);
          }
          if (!hit) {
            const farFromDay = current && anchor && !isNearAnchor(current, anchor);
            const farFromEveryCity = multiCity && current && !nearAnyCity(current);
            if (farFromDay && (!multiCity || farFromEveryCity || dayCity)) {
              await this.prisma.itineraryItem.update({
                where: { id: item.id },
                data: { latitude: null, longitude: null },
              });
              item.latitude = null;
              item.longitude = null;
            }
            continue;
          }
          const latitude = Number(hit.latitude);
          const longitude = Number(hit.longitude);
          const providerPlaceId =
            item.providerPlaceId || hit.providerPlaceId || null;
          await this.prisma.itineraryItem.update({
            where: { id: item.id },
            data: {
              latitude,
              longitude,
              providerPlaceId,
              placeProvider:
                placeProviderForId(providerPlaceId) || item.placeProvider,
              location:
                item.location ||
                hit.formattedAddress ||
                item.location ||
                null,
              googleMapsLink: item.googleMapsLink || hit.googleMapsUri || null,
            },
          });
          item.latitude = latitude;
          item.longitude = longitude;
          item.providerPlaceId = providerPlaceId;
          if (!item.location && hit.formattedAddress) {
            item.location = hit.formattedAddress;
          }
          if (!item.googleMapsLink && hit.googleMapsUri) {
            item.googleMapsLink = hit.googleMapsUri;
          }
        } catch {
          // Keep the item without coordinates; the map skips that stop.
        }
      }
    }

    const stay = trip.accommodation;
    if (
      stay?.id &&
      (stay.latitude == null || stay.longitude == null) &&
      (stay.name || stay.address)
    ) {
      const query = [stay.name, stay.address, destination]
        .map((part) => String(part || '').trim())
        .filter(Boolean)
        .join(', ');
      const bias = tripAnchor
        ? {
            locationBias: {
              latitude: tripAnchor.latitude,
              longitude: tripAnchor.longitude,
              radiusMeters: 50000,
            },
          }
        : undefined;
      const queries = [
        query,
        [stay.address, destination]
          .map((part) => String(part || '').trim())
          .filter(Boolean)
          .join(', '),
        [stay.name, destination]
          .map((part) => String(part || '').trim())
          .filter(Boolean)
          .join(', '),
      ].filter(
        (item, index, all) => item.length >= 3 && all.indexOf(item) === index,
      );
      try {
        let hit: {
          latitude?: unknown;
          longitude?: unknown;
          providerPlaceId?: string | null;
        } | null = null;
        for (const attempt of queries) {
          const geocoded = await this.placesService.geocodeSavedPlace?.(
            attempt,
            bias?.locationBias,
            { requireNameMatch: false },
          );
          const hits = geocoded
            ? [geocoded]
            : await this.placesService
                .searchPlaces(attempt, bias)
                .catch(() => []);
          hit =
            (hits || []).find((place) =>
              isNearAnchor(
                readCoord(place?.latitude, place?.longitude),
                tripAnchor,
              ),
            ) || null;
          if (hit) break;
        }
        if (hit) {
          const latitude = Number(hit.latitude);
          const longitude = Number(hit.longitude);
          await this.prisma.tripAccommodation.update({
            where: { id: stay.id },
            data: {
              latitude,
              longitude,
              providerPlaceId: stay.providerPlaceId || hit.providerPlaceId || null,
            },
          });
          stay.latitude = latitude;
          stay.longitude = longitude;
        }
      } catch {
        // Hospedagem sem coordenada continua fora do mapa.
      }
    }

    for (const day of trip.days || []) {
      if (!day.id) continue;
      try {
        await recalculateDayTransits(day.id, this.prisma);
        const fresh = await this.prisma.itineraryItem.findMany({
          where: { tripDayId: day.id },
          select: {
            id: true,
            transitDistanceMeters: true,
            transitDurationMinutes: true,
            transitMode: true,
          },
        });
        const byId = new Map(fresh.map((entry) => [entry.id, entry]));
        for (const item of day.items || []) {
          const updated = byId.get(item.id);
          if (!updated) continue;
          item.transitDistanceMeters = updated.transitDistanceMeters;
          item.transitDurationMinutes = updated.transitDurationMinutes;
          item.transitMode = updated.transitMode;
        }
      } catch {
        // O deslocamento antigo permanece se o recálculo falhar.
      }
    }
  }
}

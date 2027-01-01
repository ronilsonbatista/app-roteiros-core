import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  HttpException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlacesService } from '../places/places.service';
import {
  googleMapsSearchUri,
  placeProviderForId,
} from '../places/place-provider.util';
import { publicWebsiteUri } from '../places/saved-website.util';
import { UpdateItineraryItemDto } from './dto/update-itinerary-item.dto';
import { ReorderItineraryItemDto } from './dto/reorder-itinerary-item.dto';
import { SubstituteItemDto } from './dto/substitute-item.dto';
import { PinMealDto } from './dto/pin-meal.dto';
import {
  AlternativesQueryDto,
} from './dto/alternatives-query.dto';
import {
  BaseTripStatus,
  ItineraryCategory,
  Role,
  TicketStatus,
} from '@prisma/client';
import {
  dayStartMinutes,
  parseTimeToMinutes,
  recalculateDayTimeLabels,
  recalculateDayTransits,
  rescheduleDayTimeLabels,
} from '../trips/itinerary-schedule.util';
import {
  AlternativeCandidate,
  applyAlternativesFilters,
  buildAlternativesFacets,
  isAccessibleFromText,
} from './alternatives-filters.util';
import { priceLevelToNumeric } from '../places/providers/places-provider.interface';
import {
  destinationForDay,
  isNearAnchor,
  PlaceCoord,
  readCoord,
  resolveAnchor,
} from './place-anchor.util';
import {
  isGenericMealTitle,
  savedPlaceNamesAgree,
} from '../places/saved-place-align.util';
import { isFoodCategory } from '../places/photos/place-photo-match';

@Injectable()
export class ItineraryService {
  constructor(
    private prisma: PrismaService,
    private placesService: PlacesService,
  ) {}

  async findOneWithAuth(user: any, itemId: string) {
    const userId =
      typeof user === 'string'
        ? user
        : user?.userId || user?.id || user?.sub;
    const role = typeof user === 'string' ? undefined : user?.role;

    const item = await this.prisma.itineraryItem.findUnique({
      where: { id: itemId },
      include: {
        tripDay: {
          include: {
            trip: {
              include: {
                createdFromGuestJourneys: true,
                purchases: true,
                accommodation: true,
                participants: true,
              },
            },
          },
        },
      },
    });

    if (!item) throw new NotFoundException('Item não encontrado');

    const isOwner = item.tripDay.trip.userId === userId;
    const isAdmin = role === 'ADMIN' || role === Role.ADMIN;
    const isGuest = (item.tripDay.trip.participants || []).some(
      (participant) =>
        participant.accepted === true && participant.acceptedById === userId,
    );
    if (!isOwner && !isAdmin && !isGuest) {
      throw new ForbiddenException('Acesso negado');
    }

    return item;
  }

  async findOne(user: any, itemId: string) {
    const item = await this.findOneWithAuth(user, itemId);
    const aligned = await this.placesService.alignSavedPlace?.({
      title: item.title,
      location: item.location,
      description: item.description,
      latitude: item.latitude,
      longitude: item.longitude,
      destination: item.tripDay.trip.destination,
      providerPlaceId: item.providerPlaceId,
      category: item.category,
    });

    if (aligned?.changed) {
      await this.prisma.itineraryItem.update({
        where: { id: item.id },
        data: {
          location: aligned.location,
          description: aligned.description,
          latitude: aligned.latitude,
          longitude: aligned.longitude,
          providerPlaceId: aligned.providerPlaceId,
        },
      });
      item.location = aligned.location;
      item.description = aligned.description;
      item.latitude = aligned.latitude;
      item.longitude = aligned.longitude;
      item.providerPlaceId = aligned.providerPlaceId;
    }

    let verifiedDetails: any = null;
    if (item.providerPlaceId) {
      try {
        const details = await this.placesService.getPlaceDetails(
          item.providerPlaceId,
        );
        const detailsMatchSavedPlace =
          !details?.name ||
          isGenericMealTitle(item.title) ||
          savedPlaceNamesAgree(item.title, details.name) ||
          savedPlaceNamesAgree(item.location, details.formattedAddress);
        if (details && detailsMatchSavedPlace) {
          verifiedDetails = this.toVerifiedDetails(details);
        }
      } catch {
        verifiedDetails = null;
      }
    }

    if (!verifiedDetails) {
      verifiedDetails = this.toVerifiedDetails({
        name: item.title,
        formattedAddress: item.location,
        latitude: item.latitude,
        longitude: item.longitude,
        googleMapsUri:
          item.googleMapsLink ||
          googleMapsSearchUri(
            item.title,
            item.latitude ?? undefined,
            item.longitude ?? undefined,
          ),
        websiteUri: publicWebsiteUri(item.externalLink),
        editorialSummary: item.description,
        photos: [],
        reviews: [],
      });
    }

    if (!verifiedDetails.websiteUri) {
      verifiedDetails.websiteUri = publicWebsiteUri(item.externalLink);
    }
    if (!verifiedDetails.googleMapsUri) {
      verifiedDetails.googleMapsUri =
        item.googleMapsLink ||
        googleMapsSearchUri(
          item.title,
          verifiedDetails.latitude ?? item.latitude ?? undefined,
          verifiedDetails.longitude ?? item.longitude ?? undefined,
        );
    }
    if (!Array.isArray(verifiedDetails.reviews)) {
      verifiedDetails.reviews = [];
    }

    const photoName = isGenericMealTitle(item.title)
      ? item.location || item.title
      : item.title;
    const savedPhoto = savedMealPhotoUrl(item.externalLink);
    if (
      savedPhoto &&
      !(verifiedDetails.photos || []).some(
        (photo: { photoUri?: string }) => photo?.photoUri,
      )
    ) {
      verifiedDetails.photos = [{ photoUri: savedPhoto }];
    }
    const namedMeal =
      isFoodCategory(item.category) && !isGenericMealTitle(item.title);
    if (
      (!isFoodCategory(item.category) || namedMeal) &&
      !(verifiedDetails.photos || []).some(
        (photo: { photoUri?: string }) => photo?.photoUri,
      )
    ) {
      const photo = await this.placesService.resolveFreePhoto?.({
        name: photoName,
        latitude: verifiedDetails.latitude ?? item.latitude,
        longitude: verifiedDetails.longitude ?? item.longitude,
        providerPlaceId: item.providerPlaceId,
        address: item.location,
      });
      if (photo) verifiedDetails.photos = [photo];
    }

    const imageUrl =
      (verifiedDetails.photos || []).find(
        (photo: { photoUri?: string }) => photo?.photoUri,
      )?.photoUri ||
      savedPhoto ||
      null;

    return {
      ...item,
      imageUrl,
      verifiedDetails,
    };
  }

  private toVerifiedDetails(details: {
    name?: string | null;
    formattedAddress?: string | null;
    rating?: number | null;
    userRatingsTotal?: number | null;
    googleMapsUri?: string | null;
    websiteUri?: string | null;
    internationalPhoneNumber?: string | null;
    priceLevel?: unknown;
    priceLevelDisplay?: string | null;
    types?: string[] | null;
    primaryType?: string | null;
    primaryTypeDisplayName?: string | null;
    openingHoursText?: string | null;
    weekdayDescriptions?: string[] | null;
    editorialSummary?: string | null;
    photos?: unknown;
    reviews?: unknown;
    latitude?: number | null;
    longitude?: number | null;
  }) {
    return {
      name: details.name,
      formattedAddress: details.formattedAddress,
      rating: details.rating,
      userRatingsTotal: details.userRatingsTotal,
      googleMapsUri: details.googleMapsUri,
      websiteUri: details.websiteUri,
      internationalPhoneNumber: details.internationalPhoneNumber,
      priceLevel: details.priceLevel,
      priceLevelDisplay: details.priceLevelDisplay,
      types: details.types,
      primaryType: details.primaryType,
      primaryTypeDisplayName: details.primaryTypeDisplayName,
      openingHoursText: details.openingHoursText,
      weekdayDescriptions: details.weekdayDescriptions,
      editorialSummary: details.editorialSummary,
      photos: details.photos || [],
      reviews: details.reviews || [],
      latitude: details.latitude,
      longitude: details.longitude,
    };
  }

  async update(user: any, itemId: string, dto: UpdateItineraryItemDto) {
    const current = await this.findOneWithAuth(user, itemId);

    const updated = await this.prisma.itineraryItem.update({
      where: { id: itemId },
      data: {
        ...dto,
        isUserModified: true,
      },
    });

    // If duration was updated, recalculate timeLabels for subsequent items
    if (dto.duration !== undefined && dto.duration !== current.duration) {
      await recalculateDayTimeLabels(current.tripDayId, this.prisma);
    }

    // If coordinates or location changed, recalculate transits
    if (
      dto.latitude !== undefined ||
      dto.longitude !== undefined ||
      dto.location !== undefined
    ) {
      await recalculateDayTransits(current.tripDayId, this.prisma);
    }

    return this.prisma.itineraryItem.findUnique({ where: { id: itemId } });
  }

  async remove(user: any, itemId: string) {
    const item = await this.findOneWithAuth(user, itemId);
    const tripDayId = item.tripDayId;

    const result = await this.prisma.itineraryItem.delete({
      where: { id: itemId },
    });

    const remaining = await this.prisma.itineraryItem.findMany({
      where: { tripDayId },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    });
    if (remaining.length) {
      await this.prisma.$transaction(
        remaining.map((candidate, index) =>
          this.prisma.itineraryItem.update({
            where: { id: candidate.id },
            data: { order: index + 1 },
          }),
        ),
      );
    }

    await recalculateDayTransits(tripDayId, this.prisma);
    await recalculateDayTimeLabels(tripDayId, this.prisma);

    return result;
  }

  async reorder(user: any, itemId: string, dto: ReorderItineraryItemDto) {
    const item = await this.findOneWithAuth(user, itemId);
    const siblings = await this.prisma.itineraryItem.findMany({
      where: { tripDayId: item.tripDayId },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    });
    const from = siblings.findIndex((candidate) => candidate.id === item.id);
    if (from < 0) {
      throw new NotFoundException('Item não encontrado');
    }

    const slotStarts = siblings.map((candidate) => {
      const label = candidate.timeLabel;
      if (!label) return null;
      const start = label.includes('-') ? label.split('-')[0] : label;
      return parseTimeToMinutes(start);
    });

    const ordered = [...siblings];
    const [moving] = ordered.splice(from, 1);
    let to = ordered.findIndex((candidate) => candidate.order === dto.order);
    if (to < 0) {
      to = Math.max(0, Math.min(ordered.length, dto.order - 1));
    } else if (dto.order > item.order) {
      // The app sends the neighbor's current order. After removal, that
      // neighbor sits one slot earlier, so moving down lands after it.
      to += 1;
    }
    ordered.splice(to, 0, moving);

    await this.prisma.$transaction(
      ordered.map((candidate, index) =>
        this.prisma.itineraryItem.update({
          where: { id: candidate.id },
          data: { order: index + 1 },
        }),
      ),
    );

    await recalculateDayTransits(item.tripDayId, this.prisma);
    await rescheduleDayTimeLabels(
      item.tripDayId,
      this.prisma,
      slotStarts,
      dayStartMinutes(item.tripDay.trip.preferences),
    );

    return this.prisma.itineraryItem.findUnique({ where: { id: itemId } });
  }

  async getAlternatives(
    user: any,
    itemId: string,
    filters: AlternativesQueryDto = {},
  ) {
    const item = await this.findOneWithAuth(user, itemId);
    const trip = item.tripDay.trip;

    const allowedSwapsCount = trip.allowedSwapsCount ?? 4;
    const usedSwapsCount = trip.usedSwapsCount ?? 0;
    const remainingSwaps = Math.max(0, allowedSwapsCount - usedSwapsCount);

    const dayItems = await this.prisma.itineraryItem.findMany({
      where: { tripDayId: item.tripDayId },
    });
    const existingTitles = new Set(
      dayItems.map((i) => i.title.toLowerCase().trim()),
    );
    const anchor = await this.anchorForTrip(
      item.tripDay.trip,
      dayItems,
      item.tripDay,
    );
    const placeOfDay =
      destinationForDay(trip.preferences, item.tripDay) ||
      String(trip.destination || '');

    const isFood = [
      ItineraryCategory.RESTAURANT,
      ItineraryCategory.CAFE,
      ItineraryCategory.BAR,
    ].includes(item.category as any);

    const baseTrips = await this.prisma.baseTrip.findMany({
      where: {
        status: BaseTripStatus.PUBLISHED,
        OR: [
          { destination: { contains: placeOfDay, mode: 'insensitive' } },
          { city: { contains: placeOfDay, mode: 'insensitive' } },
        ],
      },
      include: {
        days: {
          include: {
            attractions: true,
            restaurants: true,
          },
        },
      },
    });

    const baseCandidates: AlternativeCandidate[] = [];
    for (const bt of baseTrips) {
      for (const d of bt.days || []) {
        if (isFood) {
          for (const rest of d.restaurants || []) {
            if (!existingTitles.has(rest.name.toLowerCase().trim())) {
              baseCandidates.push({
                title: rest.name,
                category: ItineraryCategory.RESTAURANT,
                description: rest.notes || rest.recommendedDish || null,
                location: rest.address || placeOfDay,
                providerPlaceId: rest.providerPlaceId || null,
                latitude: readCoord(rest.latitude, rest.longitude)?.latitude ?? null,
                longitude: readCoord(rest.latitude, rest.longitude)?.longitude ?? null,
                cost: rest.priceLevel ? rest.priceLevel * 20 : 0,
                currency: 'EUR',
                duration: 90,
                ticketStatus: TicketStatus.FREE,
                source: 'BASE_TRIP',
                accessible: isAccessibleFromText(
                  (rest as { accessibility?: string | null }).accessibility,
                ),
                goodForKids: false,
                goodForRainyDays: false,
              });
            }
          }
        } else {
          for (const attr of d.attractions || []) {
            if (!existingTitles.has(attr.name.toLowerCase().trim())) {
              baseCandidates.push({
                title: attr.name,
                category: attr.category || item.category,
                description:
                  attr.shortDescription || attr.fullDescription || null,
                location: attr.address || placeOfDay,
                providerPlaceId: attr.providerPlaceId || null,
                latitude: readCoord(attr.latitude, attr.longitude)?.latitude ?? null,
                longitude: readCoord(attr.latitude, attr.longitude)?.longitude ?? null,
                cost: attr.cost || 0,
                currency: attr.currency || 'EUR',
                duration: attr.duration || 60,
                ticketStatus: attr.requiresTicket
                  ? TicketStatus.TICKET_REQUIRED
                  : TicketStatus.FREE,
                source: 'BASE_TRIP',
                accessible: isAccessibleFromText(attr.accessibility),
                goodForKids: !!attr.goodForKids,
                goodForRainyDays: !!(attr as { goodForRainyDays?: boolean })
                  .goodForRainyDays,
                imageUrl: attr.image || null,
              });
            }
          }
        }
      }
    }

    // Google Places Search
    let placesCandidates: AlternativeCandidate[] = [];
    try {
      const placesQuery = isFood
        ? `restaurante em ${placeOfDay}`
        : `${item.category} ${placeOfDay}`;
      const places = await this.placesService.searchPlaces(
        placesQuery,
        this.biasFor(anchor),
      );
      placesCandidates = places.map((p) => {
        const numericPriceLevel = priceLevelToNumeric(p.priceLevel);
        const coord = readCoord(p.latitude, p.longitude);
        return {
        title: p.name,
        category: item.category,
        description: null,
        location: p.formattedAddress || null,
        providerPlaceId: p.providerPlaceId,
        latitude: coord?.latitude ?? null,
        longitude: coord?.longitude ?? null,
        cost: numericPriceLevel ? numericPriceLevel * 15 : 0,
        currency: 'EUR',
        duration: isFood ? 90 : 60,
        rating: p.rating,
        userRatingsTotal: p.userRatingsTotal,
        googleMapsUri: p.googleMapsUri,
        priceLevel: p.priceLevel ?? null,
        priceLevelDisplay: p.priceLevelDisplay ?? null,
        ticketStatus: TicketStatus.UNKNOWN,
        source: 'PLACES',
        // Places rows lack curation flags — characteristic filters exclude them.
        accessible: false,
        goodForKids: false,
        goodForRainyDays: false,
      };
      });
    } catch (error) {
      if (error instanceof HttpException && baseCandidates.length === 0) {
        throw error;
      }
      placesCandidates = [];
    }

    const nearbyCandidates = await this.keepNearbyCandidates(
      [...baseCandidates, ...placesCandidates],
      placeOfDay,
      anchor,
    );
    const allItems = nearbyCandidates.filter(
      (c) => !existingTitles.has(c.title.toLowerCase().trim()),
    );

    const facets = buildAlternativesFacets(allItems);
    const items = applyAlternativesFilters(allItems, filters);

    return {
      items,
      facets,
      quota: {
        allowedSwapsCount,
        usedSwapsCount,
        remainingSwaps,
      },
    };
  }

  async substitute(user: any, itemId: string, dto: SubstituteItemDto) {
    const item = await this.findOneWithAuth(user, itemId);
    const trip = item.tripDay.trip;

    const allowed = trip.allowedSwapsCount ?? 4;
    const used = trip.usedSwapsCount ?? 0;

    if (used >= allowed) {
      throw new BadRequestException(
        `Cota de trocas esgotada (${used}/${allowed}). Não é possível realizar mais substituições nesta viagem.`,
      );
    }

    // Validate providerPlaceId if passed
    let validatedPlaceId = dto.providerPlaceId || null;
    let latitude = dto.latitude ?? null;
    let longitude = dto.longitude ?? null;
    let location = dto.location ?? item.location;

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
          if (details.formattedAddress && !location) {
            location = details.formattedAddress;
          }
        } else {
          validatedPlaceId = null;
        }
      } catch {
        // Strip fake place ID
        validatedPlaceId = null;
      }
    }

    const resolved = await this.resolveNearbyPlace({
      trip,
      day: item.tripDay,
      title: dto.title,
      location,
      latitude,
      longitude,
      providerPlaceId: validatedPlaceId,
    });
    latitude = resolved.latitude;
    longitude = resolved.longitude;
    location = resolved.location ?? location;
    validatedPlaceId = resolved.providerPlaceId;

    let ticketStatus = dto.ticketStatus || TicketStatus.UNKNOWN;
    if (dto.category === ItineraryCategory.MUSEUM) {
      ticketStatus = TicketStatus.TICKET_REQUIRED;
    } else if (
      dto.category === ItineraryCategory.PARK ||
      dto.category === ItineraryCategory.BEACH ||
      dto.category === ItineraryCategory.RESTAURANT ||
      dto.category === ItineraryCategory.CAFE
    ) {
      ticketStatus = TicketStatus.FREE;
    }

    await this.prisma.$transaction([
      this.prisma.trip.update({
        where: { id: trip.id },
        data: { usedSwapsCount: used + 1 },
      }),
      this.prisma.itineraryItem.update({
        where: { id: itemId },
        data: {
          title: dto.title,
          description: dto.description ?? item.description,
          category: dto.category ?? item.category,
          location,
          providerPlaceId: validatedPlaceId,
          placeProvider: placeProviderForId(validatedPlaceId),
          latitude,
          longitude,
          cost: dto.cost ?? item.cost,
          currency: dto.currency ?? item.currency,
          duration: dto.duration ?? item.duration,
          ticketStatus,
          isUserModified: true,
        },
      }),
    ]);

    await recalculateDayTransits(item.tripDayId, this.prisma);
    await recalculateDayTimeLabels(item.tripDayId, this.prisma);

    const updatedItem = await this.prisma.itineraryItem.findUnique({
      where: { id: itemId },
    });

    return {
      item: updatedItem,
      quota: {
        allowedSwapsCount: allowed,
        usedSwapsCount: used + 1,
        remainingSwaps: Math.max(0, allowed - (used + 1)),
      },
    };
  }

  async pinMeal(user: any, itemId: string, dto: PinMealDto) {
    const item = await this.findOneWithAuth(user, itemId);

    let validatedPlaceId = dto.providerPlaceId || null;
    let latitude = dto.latitude ?? null;
    let longitude = dto.longitude ?? null;
    let location = dto.location ?? item.location;
    let imageUrl = dto.imageUrl?.trim() || null;
    const trip = item.tripDay.trip;
    let rating = dto.rating ?? null;
    let priceRange = dto.priceRange?.trim() || null;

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
          if (details.formattedAddress && !location) {
            location = details.formattedAddress;
          }
          if (!imageUrl) {
            imageUrl =
              details.photos?.find((p) => p.photoUri)?.photoUri || null;
          }
          if (rating == null && details.rating != null) {
            rating = details.rating;
          }
          if (!priceRange) {
            priceRange = details.priceLevelDisplay || null;
          }
        } else {
          validatedPlaceId = null;
        }
      } catch {
        validatedPlaceId = null;
      }
    }

    const resolvedMeal = await this.resolveNearbyPlace({
      trip,
      day: item.tripDay,
      title: dto.title,
      location,
      latitude,
      longitude,
      providerPlaceId: validatedPlaceId,
    });
    latitude = resolvedMeal.latitude;
    longitude = resolvedMeal.longitude;
    location = resolvedMeal.location ?? location;
    validatedPlaceId = resolvedMeal.providerPlaceId;

    const dish = dto.notes ?? item.notes;
    const notes = encodeMealPinNotes({
      dish,
      rating,
      priceRange,
      mealSlotTitle: mealSlotTitleFromItem(item),
      mealSlotCategory: item.category,
    });

    await this.prisma.itineraryItem.update({
      where: { id: itemId },
      data: {
        title: dto.title,
        description: dto.description ?? item.description,
        location,
        providerPlaceId: validatedPlaceId,
        placeProvider: placeProviderForId(validatedPlaceId),
        latitude,
        longitude,
        cost: dto.cost ?? item.cost,
        currency: dto.currency ?? item.currency,
        notes,
        googleMapsLink: dto.googleMapsLink ?? item.googleMapsLink,
        // Photo for selected meal card (restaurants do not use ticket links).
        externalLink: imageUrl || item.externalLink,
        category: ItineraryCategory.RESTAURANT,
        ticketStatus: TicketStatus.FREE,
        isUserModified: true,
      },
    });

    await recalculateDayTransits(item.tripDayId, this.prisma);
    await recalculateDayTimeLabels(item.tripDayId, this.prisma);

    const finalItem = await this.prisma.itineraryItem.findUnique({
      where: { id: itemId },
    });

    return {
      message: 'Refeição fixada com sucesso',
      item: finalItem,
    };
  }

  /**
   * Restore a meal slot after pin: clears place fields and restores Café/Almoço/Jantar title.
   */
  async unpinMeal(user: any, itemId: string) {
    const item = await this.findOneWithAuth(user, itemId);
    const meta = decodeMealPinNotes(item.notes);
    const period = item.period;
    const slot = resolveMealSlot(period, meta?.mealSlotTitle, meta?.mealSlotCategory);

    await this.prisma.itineraryItem.update({
      where: { id: itemId },
      data: {
        title: slot.title,
        description: null,
        location: null,
        providerPlaceId: null,
        placeProvider: null,
        latitude: null,
        longitude: null,
        notes: null,
        googleMapsLink: null,
        externalLink: null,
        cost: null,
        currency: null,
        category: slot.category,
        ticketStatus: TicketStatus.FREE,
        isUserModified: true,
      },
    });

    await recalculateDayTransits(item.tripDayId, this.prisma);
    await recalculateDayTimeLabels(item.tripDayId, this.prisma);

    const finalItem = await this.prisma.itineraryItem.findUnique({
      where: { id: itemId },
    });

    return {
      message: 'Recomendação removida; slot de refeição restaurado',
      item: finalItem,
    };
  }

  private async searchNearbyPlace(query: string, anchor: PlaceCoord | null) {
    if (!query) return null;
    const attempts = anchor ? [this.biasFor(anchor), undefined] : [undefined];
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
        // Sem viés, a busca ainda pode achar o lugar do destino.
      }
    }
    return null;
  }

  private biasFor(anchor: PlaceCoord | null) {
    if (!anchor) return undefined;
    return {
      locationBias: {
        latitude: anchor.latitude,
        longitude: anchor.longitude,
        radiusMeters: 50000,
      },
    };
  }

  private async anchorForTrip(
    trip: {
      id?: string;
      destination?: string | null;
      preferences?: unknown;
      accommodation?: { latitude?: unknown; longitude?: unknown } | null;
    },
    knownItems: Array<{ latitude?: unknown; longitude?: unknown }> = [],
    day?: { date?: unknown; dayNumber?: number | null } | null,
  ): Promise<PlaceCoord | null> {
    // On a later city of a multi-destination trip the stay and the trip
    // destination belong to another city; anchor on that day's own city.
    const dayCity = day ? destinationForDay(trip.preferences, day) : null;
    const tripCity = String(trip.destination || '').trim();
    if (dayCity && dayCity.toLowerCase() !== tripCity.toLowerCase()) {
      const dayCluster = resolveAnchor(null, knownItems);
      if (dayCluster) return dayCluster;
      try {
        const hits = await this.placesService.searchPlaces(dayCity);
        const hit = (hits || []).find((place) =>
          readCoord(place?.latitude, place?.longitude),
        );
        const coord = hit ? readCoord(hit.latitude, hit.longitude) : null;
        if (coord) return coord;
      } catch {
        // Sem a cidade do dia, cai na âncora da viagem.
      }
    }
    let items = knownItems;
    if (trip.id && items.every((entry) => !readCoord(entry.latitude, entry.longitude))) {
      items = await this.prisma.itineraryItem.findMany({
        where: { tripDay: { tripId: trip.id } },
        select: { latitude: true, longitude: true },
      });
    }
    const local = resolveAnchor(trip.accommodation, items);
    if (local) return local;
    const destination = String(trip.destination || '').trim();
    if (!destination) return null;
    try {
      const hits = await this.placesService.searchPlaces(destination);
      const hit = (hits || []).find((place) =>
        readCoord(place?.latitude, place?.longitude),
      );
      return hit ? readCoord(hit.latitude, hit.longitude) : null;
    } catch {
      return null;
    }
  }

  private async keepNearbyCandidates(
    candidates: AlternativeCandidate[],
    destination: string,
    anchor: PlaceCoord | null,
  ): Promise<AlternativeCandidate[]> {
    const kept: AlternativeCandidate[] = [];
    for (const original of candidates) {
      let candidate = original;
      let coord = readCoord(candidate.latitude, candidate.longitude);
      if (!isNearAnchor(coord, anchor) || !coord) {
        const query = [candidate.title, destination]
          .map((part) => String(part || '').trim())
          .filter(Boolean)
          .join(', ');
        try {
          const hit = await this.searchNearbyPlace(query, anchor);
          if (hit) {
            coord = readCoord(hit.latitude, hit.longitude);
            candidate = {
              ...candidate,
              latitude: coord?.latitude ?? null,
              longitude: coord?.longitude ?? null,
              providerPlaceId:
                candidate.providerPlaceId || hit.providerPlaceId || null,
              location: candidate.location || hit.formattedAddress || null,
            };
          }
        } catch {
          // Keep the original candidate only when it already has a nearby pin.
        }
      }
      const resolved = readCoord(candidate.latitude, candidate.longitude);
      if (anchor && !isNearAnchor(resolved, anchor)) continue;
      kept.push(candidate);
    }
    return kept;
  }

  private async resolveNearbyPlace(input: {
    trip: {
      id?: string;
      destination?: string | null;
      preferences?: unknown;
      accommodation?: { latitude?: unknown; longitude?: unknown } | null;
    };
    day?: { date?: unknown; dayNumber?: number | null } | null;
    title: string;
    location?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    providerPlaceId?: string | null;
  }): Promise<{
    latitude: number | null;
    longitude: number | null;
    location: string | null;
    providerPlaceId: string | null;
  }> {
    const anchor = await this.anchorForTrip(input.trip, [], input.day);
    const current = readCoord(input.latitude, input.longitude);
    if (current && isNearAnchor(current, anchor)) {
      return {
        latitude: current.latitude,
        longitude: current.longitude,
        location: input.location ?? null,
        providerPlaceId: input.providerPlaceId ?? null,
      };
    }

    const destination =
      (input.day ? destinationForDay(input.trip.preferences, input.day) : null) ||
      String(input.trip.destination || '').trim();
    const query = [input.title, input.location, destination]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
    const hit = await this.searchNearbyPlace(query, anchor);
    if (hit) {
      const coord = readCoord(hit.latitude, hit.longitude);
      return {
        latitude: coord?.latitude ?? null,
        longitude: coord?.longitude ?? null,
        location: input.location || hit.formattedAddress || null,
        providerPlaceId: input.providerPlaceId || hit.providerPlaceId || null,
      };
    }

    return {
      latitude: null,
      longitude: null,
      location: input.location ?? null,
      providerPlaceId: input.providerPlaceId ?? null,
    };
  }
}

const MEAL_PIN_PREFIX = '2go-meal-pin:';

function encodeMealPinNotes(input: {
  dish?: string | null;
  rating?: number | null;
  priceRange?: string | null;
  mealSlotTitle?: string | null;
  mealSlotCategory?: ItineraryCategory | string | null;
}): string | null {
  const payload = {
    dish: input.dish?.trim() || null,
    rating: input.rating ?? null,
    priceRange: input.priceRange?.trim() || null,
    mealSlotTitle: input.mealSlotTitle?.trim() || null,
    mealSlotCategory: input.mealSlotCategory || null,
  };
  const hasMeta =
    payload.rating != null ||
    !!payload.priceRange ||
    !!payload.mealSlotTitle ||
    !!payload.mealSlotCategory;
  if (!hasMeta) {
    return payload.dish;
  }
  return `${MEAL_PIN_PREFIX}${JSON.stringify(payload)}`;
}

function decodeMealPinNotes(notes?: string | null): {
  dish?: string | null;
  rating?: number | null;
  priceRange?: string | null;
  mealSlotTitle?: string | null;
  mealSlotCategory?: string | null;
} | null {
  if (!notes?.startsWith(MEAL_PIN_PREFIX)) {
    return notes ? { dish: notes } : null;
  }
  try {
    return JSON.parse(notes.slice(MEAL_PIN_PREFIX.length));
  } catch {
    return { dish: notes };
  }
}

function mealSlotTitleFromItem(item: {
  title?: string;
  period?: string | null;
  category?: ItineraryCategory;
}): string {
  const title = (item.title || '').trim().toLowerCase();
  const slots = ['café da manhã', 'cafe da manha', 'almoço', 'almoco', 'jantar'];
  if (slots.includes(title)) return item.title!.trim();
  return resolveMealSlot(item.period, item.title, item.category).title;
}

function resolveMealSlot(
  period?: string | null,
  fallbackTitle?: string | null,
  fallbackCategory?: ItineraryCategory | string | null,
): { title: string; category: ItineraryCategory } {
  const raw = `${period || ''} ${fallbackTitle || ''}`.toLowerCase();
  if (
    raw.includes('café') ||
    raw.includes('cafe') ||
    raw.includes('manhã') ||
    raw.includes('manha') ||
    raw.includes('breakfast')
  ) {
    return { title: 'Café da manhã', category: ItineraryCategory.CAFE };
  }
  if (raw.includes('jantar') || raw.includes('dinner') || raw.includes('noite')) {
    return { title: 'Jantar', category: ItineraryCategory.RESTAURANT };
  }
  if (raw.includes('almoço') || raw.includes('almoco') || raw.includes('lunch')) {
    return { title: 'Almoço', category: ItineraryCategory.RESTAURANT };
  }
  if (
    fallbackCategory === ItineraryCategory.CAFE ||
    fallbackCategory === 'CAFE'
  ) {
    return { title: 'Café da manhã', category: ItineraryCategory.CAFE };
  }
  return { title: 'Almoço', category: ItineraryCategory.RESTAURANT };
}

function savedMealPhotoUrl(raw?: string | null): string | null {
  const link = String(raw || '').trim();
  if (!/^https?:\/\//i.test(link)) return null;
  const lower = link.toLowerCase();
  if (
    lower.includes('place-photos') ||
    lower.includes('/uploads/') ||
    lower.includes('4sqi.net') ||
    lower.includes('wikimedia.org') ||
    /\.(jpg|jpeg|png|webp)(\?|$)/i.test(lower)
  ) {
    return link;
  }
  return null;
}

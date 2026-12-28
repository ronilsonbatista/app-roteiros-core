import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FoursquarePlacesProvider } from './providers/foursquare-places.provider';
import {
  PlaceDetails,
  PlacePhoto,
  PlacesLocationBias,
} from './providers/places-provider.interface';
import { PlacePhotoService } from './photos/place-photo.service';
import { isFoodCategory } from './photos/place-photo-match';
import { isTripLocked } from '../trips/trips.util';
import {
  PLACE_PROVIDER_MANUAL,
  decodeManualPlaceId,
  encodeManualPlaceId,
  googleMapsSearchUri,
  isGooglePlaceId,
  isManualPlaceId,
  placeProviderForId,
  readManualCoordinates,
} from './place-provider.util';
import { EnrichPlaceDto } from './dto/enrich-place.dto';
import { ManualPlaceDto } from './dto/manual-place.dto';

export type PlaceIconKind = 'city' | 'region' | 'country' | 'place';

export function placeIconKind(types: string[] = []): PlaceIconKind {
  if (types.includes('country')) return 'country';
  if (types.includes('locality') || types.includes('sublocality'))
    return 'city';
  if (types.some((t) => t.startsWith('administrative_area_level_')))
    return 'region';
  return 'place';
}

type SavedPlaceContext = {
  name: string;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

@Injectable()
export class PlacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly placesProvider: FoursquarePlacesProvider,
    @Optional() private readonly placePhotos?: PlacePhotoService,
  ) {}

  async searchPlaces(
    query: string,
    opts?: { includedType?: string; locationBias?: PlacesLocationBias },
  ) {
    return this.placesProvider.searchPlaces(query, opts);
  }

  private async resolveHotelLocationBias(bias?: {
    lat?: number;
    lng?: number;
    radiusMeters?: number;
    providerPlaceId?: string;
  }): Promise<
    | { latitude: number; longitude: number; radiusMeters?: number }
    | undefined
  > {
    if (bias?.lat != null && bias?.lng != null) {
      return {
        latitude: bias.lat,
        longitude: bias.lng,
        radiusMeters: bias.radiusMeters,
      };
    }

    const placeId = bias?.providerPlaceId?.trim();
    if (!placeId) return undefined;

    const details = await this.getPlaceDetails(placeId);
    if (details?.latitude == null || details?.longitude == null) {
      return undefined;
    }

    return {
      latitude: details.latitude,
      longitude: details.longitude,
      radiusMeters: bias?.radiusMeters,
    };
  }

  async searchHotels(
    rawQuery: string,
    bias?: {
      lat?: number;
      lng?: number;
      radiusMeters?: number;
      providerPlaceId?: string;
    },
  ) {
    const q = (rawQuery ?? '').trim();
    if (q.length < 2) return { items: [] };

    const locationBias = await this.resolveHotelLocationBias(bias);
    // Sem bias a busca fica sem âncora de destino.
    if (!locationBias) return { items: [] };

    const places = await this.placesProvider.searchPlaces(q, {
      includedType: 'lodging',
      locationBias,
    });

    return {
      items: places.map((p) => ({
        providerPlaceId: p.providerPlaceId,
        name: p.name,
        formattedAddress: p.formattedAddress ?? '',
        latitude: p.latitude,
        longitude: p.longitude,
        rating: p.rating,
        types: p.types ?? [],
      })),
    };
  }

  async autocompleteHotels(
    rawQuery: string,
    bias?: {
      lat?: number;
      lng?: number;
      radiusMeters?: number;
      providerPlaceId?: string;
    },
  ) {
    const q = (rawQuery ?? '').trim();
    if (q.length < 2) return { items: [] };

    const locationBias = await this.resolveHotelLocationBias(bias);
    // Contrato: bias obrigatório (lat/lng ou providerPlaceId). Sem bias → [].
    if (!locationBias) return { items: [] };

    const predictions = await this.placesProvider.autocompleteHotels(
      q,
      locationBias,
    );

    return {
      items: predictions.map((p) => ({
        providerPlaceId: p.providerPlaceId,
        name: p.name,
        subtitle: p.subtitle,
      })),
    };
  }

  async autocomplete(rawQuery: string, iconBaseUrl: string) {
    const q = (rawQuery ?? '').trim();
    if (q.length < 2) return { items: [] };

    const predictions = await this.placesProvider.autocompletePlaces(q);
    if (predictions.length === 0) return { items: [] };

    const names = predictions.map((p) => p.name).filter(Boolean);
    // Destinos curados da Home casam pelo providerPlaceId atual ou pelo nome,
    // para IDs Google já gravados continuarem mostrando a imagem da Home.
    const curated = await this.prisma.baseTrip.findMany({
      where: {
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        homeSortOrder: { not: null },
        OR: [
          { providerPlaceId: { in: predictions.map((p) => p.providerPlaceId) } },
          ...names.map((name) => ({
            destination: { equals: name, mode: 'insensitive' as const },
          })),
          ...names.map((name) => ({
            city: { equals: name, mode: 'insensitive' as const },
          })),
        ],
      },
      select: {
        providerPlaceId: true,
        destination: true,
        city: true,
        cardImage: true,
        coverImage: true,
      },
    });
    const curatedImage = new Map<string, string>();
    for (const c of curated) {
      const img = c.cardImage ?? c.coverImage;
      if (!img) continue;
      if (c.providerPlaceId) curatedImage.set(c.providerPlaceId, img);
      if (c.destination) curatedImage.set(c.destination.trim().toLowerCase(), img);
      if (c.city) curatedImage.set(c.city.trim().toLowerCase(), img);
    }

    const base = iconBaseUrl.replace(/\/$/, '');
    return {
      items: predictions.map((p) => ({
        providerPlaceId: p.providerPlaceId,
        name: p.name,
        subtitle: p.subtitle,
        iconUrl:
          curatedImage.get(p.providerPlaceId) ??
          curatedImage.get(p.name.trim().toLowerCase()) ??
          `${base}/${placeIconKind(p.types)}.svg`,
      })),
    };
  }

  async getPlaceDetails(providerPlaceId: string) {
    const id = String(providerPlaceId || '').trim();
    if (isManualPlaceId(id)) {
      const manual = this.manualPlaceDetails(id);
      if (!manual)
        throw new NotFoundException('Local manual não encontrado.');
      return this.withFreePhoto(manual);
    }
    if (isGooglePlaceId(id)) {
      const matched = await this.resolveSavedGooglePlace(id);
      if (!matched)
        throw new NotFoundException('Local não encontrado no provedor.');
      return this.withFreePhoto(matched);
    }

    const details = await this.placesProvider.getPlaceDetails(id);
    if (!details)
      throw new NotFoundException('Local não encontrado no provedor.');
    return this.withFreePhoto(details);
  }

  /** Foto livre só com nome e coordenada. Sem casamento, a lista fica vazia. */
  async resolveFreePhoto(input: {
    name?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    providerPlaceId?: string | null;
    address?: string | null;
  }): Promise<PlacePhoto | null> {
    if (!this.placePhotos) return null;
    const name = String(input.name || '').trim();
    if (
      !name ||
      input.latitude == null ||
      input.longitude == null ||
      !Number.isFinite(input.latitude) ||
      !Number.isFinite(input.longitude)
    ) {
      return null;
    }
    return this.placePhotos.resolvePhoto({
      name,
      latitude: input.latitude,
      longitude: input.longitude,
      providerPlaceId: input.providerPlaceId,
      address: input.address,
    });
  }

  async attachTripItemPhotos(trip: {
    days?: Array<{
      items?: Array<{
        title?: string | null;
        category?: string | null;
        location?: string | null;
        latitude?: number | null;
        longitude?: number | null;
        providerPlaceId?: string | null;
        imageUrl?: string | null;
      }>;
    }>;
  }): Promise<void> {
    const items = (trip.days || []).flatMap((day) => day.items || []);
    const targets = items.filter(
      (item) =>
        !isFoodCategory(item.category) &&
        Boolean(String(item.title || '').trim()) &&
        item.latitude != null &&
        item.longitude != null,
    );
    const concurrency = 3;
    for (let i = 0; i < targets.length; i += concurrency) {
      const slice = targets.slice(i, i + concurrency);
      await Promise.all(
        slice.map(async (item) => {
          const photo = await this.resolveFreePhoto({
            name: item.title,
            latitude: item.latitude,
            longitude: item.longitude,
            providerPlaceId: item.providerPlaceId,
            address: item.location,
          });
          if (photo?.photoUri) item.imageUrl = photo.photoUri;
        }),
      );
    }
  }

  private async withFreePhoto(details: PlaceDetails): Promise<PlaceDetails> {
    const photo = await this.resolveFreePhoto({
      name: details.name,
      latitude: details.latitude,
      longitude: details.longitude,
      providerPlaceId: details.providerPlaceId,
      address: details.formattedAddress,
    });
    return {
      ...details,
      photos: photo ? [photo] : [],
    };
  }

  createManualPlace(dto: ManualPlaceDto): PlaceDetails {
    const name = String(dto.name || '').trim();
    if (!name) throw new BadRequestException('Informe o nome do lugar.');
    if (
      (dto.latitude == null) !== (dto.longitude == null) ||
      ((dto.latitude != null || dto.longitude != null) &&
        !readManualCoordinates(dto.latitude, dto.longitude))
    ) {
      throw new BadRequestException(
        'Informe latitude e longitude juntas, ou omita as duas.',
      );
    }
    const coords = readManualCoordinates(dto.latitude, dto.longitude);
    const address = String(dto.address || '').trim();
    const providerPlaceId = encodeManualPlaceId({
      name,
      address: address || undefined,
      latitude: coords?.latitude,
      longitude: coords?.longitude,
    });
    return this.manualPlaceDetails(providerPlaceId)!;
  }

  private manualPlaceDetails(providerPlaceId: string): PlaceDetails | null {
    const manual = decodeManualPlaceId(providerPlaceId);
    if (!manual) return null;
    return {
      providerPlaceId,
      name: manual.name,
      formattedAddress: manual.address,
      latitude: manual.latitude,
      longitude: manual.longitude,
      googleMapsUri: googleMapsSearchUri(
        manual.address || manual.name,
        manual.latitude,
        manual.longitude,
      ),
      types: ['manual'],
    };
  }

  /**
   * Resolve a provider place when lookup works. If Premium/Pro lookup fails,
   * or no provider id was sent, keep the typed name, address and coordinates.
   */
  async resolvePlaceForSave(dto: EnrichPlaceDto): Promise<PlaceDetails> {
    const providerPlaceId = String(dto.providerPlaceId || '').trim();
    const manualName = String(dto.name || '').trim();

    if (providerPlaceId) {
      try {
        return await this.getPlaceDetails(providerPlaceId);
      } catch (error) {
        if (!manualName) throw error;
      }
    }

    if (!manualName) {
      throw new BadRequestException(
        'Informe o id do lugar ou o nome para salvar manualmente.',
      );
    }

    return this.manualPlaceFromKnownFields({
      name: manualName,
      address: dto.address,
      latitude: dto.latitude,
      longitude: dto.longitude,
    });
  }

  /** Build a local place from fields the caller already knows. Incomplete coordinates are omitted. */
  manualPlaceFromKnownFields(input: {
    name: string;
    address?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  }): PlaceDetails {
    const coords = readManualCoordinates(input.latitude, input.longitude);
    return this.createManualPlace({
      name: input.name,
      address: input.address || undefined,
      latitude: coords?.latitude,
      longitude: coords?.longitude,
    });
  }

  /**
   * Saved trips keep their Google ChIJ ids. A live lookup matches the stored
   * name and coordinates against Foursquare and does not delete the trip.
   */
  private async resolveSavedGooglePlace(
    googlePlaceId: string,
  ): Promise<PlaceDetails | null> {
    const saved = await this.findSavedPlaceContext(googlePlaceId);
    if (!saved?.name) return null;

    const bias =
      saved.latitude != null && saved.longitude != null
        ? {
            latitude: saved.latitude,
            longitude: saved.longitude,
            radiusMeters: 1500,
          }
        : undefined;

    const query = [saved.name, saved.address].filter(Boolean).join(', ');
    let hits = await this.placesProvider.searchPlaces(query || saved.name, {
      locationBias: bias,
    });
    if ((!hits || hits.length === 0) && bias) {
      hits = await this.placesProvider.searchPlaces(saved.name);
    }

    const match = this.pickSavedMatch(hits || [], saved);
    if (!match?.providerPlaceId) return null;
    return this.placesProvider.getPlaceDetails(match.providerPlaceId);
  }

  private pickSavedMatch(
    hits: Array<{
      providerPlaceId: string;
      name: string;
      latitude?: number;
      longitude?: number;
    }>,
    saved: SavedPlaceContext,
  ) {
    const wanted = saved.name.trim().toLowerCase();
    const named = hits.filter((hit) => {
      const name = String(hit.name || '')
        .trim()
        .toLowerCase();
      return name === wanted || name.includes(wanted) || wanted.includes(name);
    });
    const pool = named.length ? named : hits;
    if (saved.latitude == null || saved.longitude == null) return pool[0];

    let best = pool[0];
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const hit of pool) {
      if (hit.latitude == null || hit.longitude == null) continue;
      const distance = this.haversineMeters(
        saved.latitude,
        saved.longitude,
        hit.latitude,
        hit.longitude,
      );
      if (distance < bestDistance) {
        best = hit;
        bestDistance = distance;
      }
    }
    if (bestDistance > 2500 && named.length === 0) return pool[0];
    return best;
  }

  private haversineMeters(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private async findSavedPlaceContext(
    providerPlaceId: string,
  ): Promise<SavedPlaceContext | null> {
    const item = await this.prisma.itineraryItem.findFirst({
      where: { providerPlaceId },
      select: {
        title: true,
        location: true,
        latitude: true,
        longitude: true,
      },
    });
    if (item?.title) {
      return {
        name: item.title,
        address: item.location,
        latitude: item.latitude,
        longitude: item.longitude,
      };
    }

    const stay = await this.prisma.tripAccommodation.findFirst({
      where: { providerPlaceId },
      select: {
        name: true,
        address: true,
        latitude: true,
        longitude: true,
      },
    });
    if (stay?.name) {
      return {
        name: stay.name,
        address: stay.address,
        latitude: stay.latitude,
        longitude: stay.longitude,
      };
    }

    const attraction = await this.prisma.baseAttraction.findFirst({
      where: { providerPlaceId },
      select: {
        name: true,
        address: true,
        latitude: true,
        longitude: true,
      },
    });
    if (attraction?.name) {
      return {
        name: attraction.name,
        address: attraction.address,
        latitude: attraction.latitude,
        longitude: attraction.longitude,
      };
    }

    const restaurant = await this.prisma.baseRestaurant.findFirst({
      where: { providerPlaceId },
      select: {
        name: true,
        address: true,
        latitude: true,
        longitude: true,
      },
    });
    if (restaurant?.name) {
      return {
        name: restaurant.name,
        address: restaurant.address,
        latitude: restaurant.latitude,
        longitude: restaurant.longitude,
      };
    }

    const baseTrip = await this.prisma.baseTrip.findFirst({
      where: { providerPlaceId },
      select: { destination: true, city: true, country: true },
    });
    if (baseTrip) {
      const name = (baseTrip.city || baseTrip.destination || '').trim();
      if (name) {
        return {
          name,
          address: [baseTrip.destination, baseTrip.country]
            .filter(Boolean)
            .join(', '),
        };
      }
    }

    const tip = await this.prisma.destinationTip.findFirst({
      where: { providerPlaceId },
      select: { destinationName: true },
    });
    if (tip?.destinationName) {
      return { name: tip.destinationName };
    }

    return null;
  }

  async enrichItineraryItem(
    userId: string,
    itemId: string,
    dto: EnrichPlaceDto | string,
  ) {
    const placeDto = typeof dto === 'string' ? { providerPlaceId: dto } : dto;
    const item = await this.prisma.itineraryItem.findUnique({
      where: { id: itemId },
      include: {
        tripDay: {
          include: {
            trip: {
              include: { createdFromGuestJourneys: true, purchases: true },
            },
          },
        },
      },
    });

    if (!item) throw new NotFoundException('ItineraryItem não encontrado');
    if (item.tripDay.trip.userId !== userId)
      throw new ForbiddenException(
        'Não autorizado. Você não é o dono desta viagem.',
      );

    if (isTripLocked(item.tripDay.trip) && item.tripDay.dayNumber > 1) {
      throw new ForbiddenException(
        'O acesso e alteração de itens a partir do Dia 2 requer confirmação de pagamento.',
      );
    }

    const details = await this.resolvePlaceForSave(placeDto);
    const storedId = details.providerPlaceId || placeDto.providerPlaceId;
    const manual = placeProviderForId(storedId) === PLACE_PROVIDER_MANUAL;

    return this.prisma.itineraryItem.update({
      where: { id: itemId },
      data: {
        providerPlaceId: storedId,
        placeProvider: placeProviderForId(storedId),
        location: manual
          ? details.formattedAddress || placeDto.address || item.location
          : item.location || details.formattedAddress,
        latitude: details.latitude ?? item.latitude,
        longitude: details.longitude ?? item.longitude,
        googleMapsLink: item.googleMapsLink || details.googleMapsUri,
        externalLink: item.externalLink || details.websiteUri,
        title: manual && details.name ? details.name : item.title,
        isUserModified: true,
      },
    });
  }

  async enrichBaseAttraction(id: string, dto: EnrichPlaceDto | string) {
    const placeDto = typeof dto === 'string' ? { providerPlaceId: dto } : dto;
    const attr = await this.prisma.baseAttraction.findUnique({ where: { id } });
    if (!attr) throw new NotFoundException('BaseAttraction não encontrada');

    const details = await this.resolvePlaceForSave(placeDto);
    const storedId = details.providerPlaceId || placeDto.providerPlaceId;

    return this.prisma.baseAttraction.update({
      where: { id },
      data: {
        providerPlaceId: storedId,
        placeProvider: placeProviderForId(storedId),
        address:
          placeProviderForId(storedId) === PLACE_PROVIDER_MANUAL
            ? details.formattedAddress || placeDto.address || attr.address
            : attr.address || details.formattedAddress,
        latitude: details.latitude ?? attr.latitude,
        longitude: details.longitude ?? attr.longitude,
        googleMapsLink: attr.googleMapsLink || details.googleMapsUri,
      },
    });
  }

  async enrichBaseRestaurant(id: string, dto: EnrichPlaceDto | string) {
    const placeDto = typeof dto === 'string' ? { providerPlaceId: dto } : dto;
    const rest = await this.prisma.baseRestaurant.findUnique({ where: { id } });
    if (!rest) throw new NotFoundException('BaseRestaurant não encontrado');

    const details = await this.resolvePlaceForSave(placeDto);
    const storedId = details.providerPlaceId || placeDto.providerPlaceId;

    return this.prisma.baseRestaurant.update({
      where: { id },
      data: {
        providerPlaceId: storedId,
        placeProvider: placeProviderForId(storedId),
        address:
          placeProviderForId(storedId) === PLACE_PROVIDER_MANUAL
            ? details.formattedAddress || placeDto.address || rest.address
            : rest.address || details.formattedAddress,
        latitude: details.latitude ?? rest.latitude,
        longitude: details.longitude ?? rest.longitude,
        googleMapsLink: rest.googleMapsLink || details.googleMapsUri,
        rating: rest.rating || details.rating,
      },
    });
  }

  async enrichItineraryItemAdmin(
    itemId: string,
    dto: EnrichPlaceDto | string,
  ) {
    const placeDto = typeof dto === 'string' ? { providerPlaceId: dto } : dto;
    const item = await this.prisma.itineraryItem.findUnique({
      where: { id: itemId },
      include: { tripDay: { include: { trip: true } } },
    });

    if (!item) throw new NotFoundException('ItineraryItem não encontrado');

    const details = await this.resolvePlaceForSave(placeDto);
    const storedId = details.providerPlaceId || placeDto.providerPlaceId;
    const manual = placeProviderForId(storedId) === PLACE_PROVIDER_MANUAL;

    return this.prisma.itineraryItem.update({
      where: { id: itemId },
      data: {
        providerPlaceId: storedId,
        placeProvider: placeProviderForId(storedId),
        location: manual
          ? details.formattedAddress || placeDto.address || item.location
          : item.location || details.formattedAddress,
        latitude: details.latitude ?? item.latitude,
        longitude: details.longitude ?? item.longitude,
        googleMapsLink: item.googleMapsLink || details.googleMapsUri,
        externalLink: item.externalLink || details.websiteUri,
        title: manual && details.name ? details.name : item.title,
        isUserModified: true,
      },
    });
  }
}

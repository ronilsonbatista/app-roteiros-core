import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import {
  PlacesProvider,
  PlaceSearchResult,
  PlaceDetails,
  PlaceAutocompleteResult,
  PlacesLocationBias,
  PlacePhoto,
  PlaceReview,
  priceLevelToDisplay,
} from './places-provider.interface';
import {
  PLACE_PROVIDER_FOURSQUARE,
  decodeGeoPlaceId,
  encodeGeoPlaceId,
  foursquareRatingToFive,
  geoTypesForIcon,
  googleMapsSearchUri,
  isGooglePlaceId,
} from '../place-provider.util';

const API_BASE = 'https://places-api.foursquare.com';
const API_VERSION = '2025-06-17';
const LODGING_CATEGORY_IDS = [
  '63be6904847c3692a84b9c25', // Lodging
  '4bf58dd8d48988d1fa931735', // Hotel
  '4bf58dd8d48988d1f8931735', // Bed and Breakfast
  '4bf58dd8d48988d1ee931735', // Hostel
  '4bf58dd8d48988d1fb931735', // Motel
  '4bf58dd8d48988d12f951735', // Resort
  '5bae9231bedf3950379f89cb', // Inn
  '63be6904847c3692a84b9c27', // Lodge
  '56aa371be4b08b9a8d5734e1', // Vacation Rental
].join(',');

const SEARCH_PRO_FIELDS = [
  'fsq_place_id',
  'name',
  'location',
  'latitude',
  'longitude',
  'categories',
  'website',
  'tel',
].join(',');

const SEARCH_FIELDS = [SEARCH_PRO_FIELDS, 'rating', 'price', 'stats'].join(',');

const DETAILS_PRO_FIELDS = SEARCH_PRO_FIELDS;

const DETAILS_FIELDS = [
  SEARCH_FIELDS,
  'description',
  'hours',
  'photos',
  'tips',
].join(',');

const WEEKDAYS_PT = [
  '',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
  'domingo',
];

@Injectable()
export class FoursquarePlacesProvider implements PlacesProvider {
  private readonly logger = new Logger(FoursquarePlacesProvider.name);
  private readonly maxDetailPhotos = 5;
  private readonly maxDetailReviews = 5;

  constructor(private readonly httpService: HttpService) {}

  private apiKey(): string {
    return (process.env.FOURSQUARE_API_KEY || '').trim();
  }

  private requireApiKey(): string {
    const key = this.apiKey();
    if (!key) {
      throw new HttpException(
        'FOURSQUARE_API_KEY não está configurada. A busca de lugares está indisponível.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return key;
  }

  private headers(): Record<string, string> {
    return {
      Accept: 'application/json',
      Authorization: `Bearer ${this.requireApiKey()}`,
      'X-Places-Api-Version': API_VERSION,
      'Accept-Language': 'pt',
    };
  }

  private providerFailure(action: string): never {
    this.logger.error(`Foursquare ${action} failed`);
    throw new HttpException(
      'Falha ao buscar lugares no provedor externo',
      HttpStatus.BAD_GATEWAY,
    );
  }

  /** Premium fields (rating, price, hours, photos) fail with 429 when credits are gone. */
  private isPremiumUnavailable(error: any): boolean {
    const status = Number(error?.response?.status);
    if (status === 402 || status === 429) return true;
    if (status !== 403) return false;
    const message = String(
      error?.response?.data?.message || error?.message || '',
    );
    return /credit|premium|billing/i.test(message);
  }

  private async getWithPremiumFallback(
    url: string,
    params: Record<string, string | number>,
    premiumFields: string,
    proFields: string,
  ) {
    try {
      return await firstValueFrom(
        this.httpService.get(url, {
          headers: this.headers(),
          params: { ...params, fields: premiumFields },
        }),
      );
    } catch (error) {
      if (!this.isPremiumUnavailable(error)) throw error;
      this.logger.warn(
        'Foursquare premium fields unavailable; retrying with Pro fields',
      );
      return firstValueFrom(
        this.httpService.get(url, {
          headers: this.headers(),
          params: { ...params, fields: proFields },
        }),
      );
    }
  }

  async searchPlaces(
    query: string,
    opts?: { includedType?: string; locationBias?: PlacesLocationBias },
  ): Promise<PlaceSearchResult[]> {
    this.requireApiKey();
    const q = String(query || '').trim();
    if (!q) return [];

    try {
      const lodging = opts?.includedType === 'lodging';
      const geoHits = lodging ? [] : await this.searchGeos(q);
      const placeHits = await this.searchVenues(q, opts);
      if (lodging) return placeHits;

      const seen = new Set(placeHits.map((hit) => hit.providerPlaceId));
      const merged = [
        ...geoHits.filter((hit) => !seen.has(hit.providerPlaceId)),
        ...placeHits,
      ];
      return merged;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.providerFailure('search');
    }
  }

  async autocompletePlaces(input: string): Promise<PlaceAutocompleteResult[]> {
    this.requireApiKey();
    const q = String(input || '').trim();
    if (q.length < 2) return [];

    try {
      if (q.length < 3) {
        const geos = await this.searchGeos(q);
        return geos.map((geo) => ({
          providerPlaceId: geo.providerPlaceId,
          name: geo.name,
          subtitle: geo.formattedAddress || '',
          types: geo.types || ['locality'],
        }));
      }

      const response = await firstValueFrom(
        this.httpService.get(`${API_BASE}/autocomplete`, {
          headers: this.headers(),
          params: {
            query: q,
            types: 'geo',
            limit: 8,
          },
        }),
      );
      return this.mapGeoAutocomplete(response.data?.results || []);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.providerFailure('autocomplete');
    }
  }

  async autocompleteHotels(
    input: string,
    locationBias?: PlacesLocationBias,
  ): Promise<PlaceAutocompleteResult[]> {
    this.requireApiKey();
    const q = String(input || '').trim();
    if (q.length < 2 || !locationBias) return [];

    try {
      if (q.length >= 3) {
        const response = await firstValueFrom(
          this.httpService.get(`${API_BASE}/autocomplete`, {
            headers: this.headers(),
            params: {
              query: q,
              types: 'place',
              ll: `${locationBias.latitude},${locationBias.longitude}`,
              radius: Math.min(locationBias.radiusMeters ?? 50000, 100000),
              limit: 8,
            },
          }),
        );
        const mapped = this.mapPlaceAutocomplete(response.data?.results || []);
        const lodging = mapped.filter((item) => this.isLodgingTypes(item.types));
        if (lodging.length > 0) return lodging;
      }

      const hotels = await this.searchPlaces(q, {
        includedType: 'lodging',
        locationBias,
      });
      return hotels.map((hotel) => ({
        providerPlaceId: hotel.providerPlaceId,
        name: hotel.name,
        subtitle: hotel.formattedAddress || '',
        types: hotel.types || ['lodging'],
      }));
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.providerFailure('hotel autocomplete');
    }
  }

  async getPlaceDetails(providerPlaceId: string): Promise<PlaceDetails | null> {
    this.requireApiKey();
    const id = String(providerPlaceId || '').trim();
    if (!id || isGooglePlaceId(id)) return null;

    const geo = decodeGeoPlaceId(id);
    if (geo) {
      return {
        providerPlaceId: id,
        name: geo.name,
        formattedAddress: geo.subtitle || geo.name,
        latitude: geo.latitude,
        longitude: geo.longitude,
        types: geoTypesForIcon(geo.geoType),
        primaryType: geoTypesForIcon(geo.geoType)[0],
        googleMapsUri: googleMapsSearchUri(
          geo.name,
          geo.latitude,
          geo.longitude,
        ),
      };
    }

    try {
      const response = await this.getWithPremiumFallback(
        `${API_BASE}/places/${encodeURIComponent(id)}`,
        { tel_format: 'E164' },
        DETAILS_FIELDS,
        DETAILS_PRO_FIELDS,
      );
      const place = response.data;
      if (!place?.fsq_place_id && !place?.name) return null;
      return this.mapDetails(place, id);
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      if (error?.response?.status === 404) return null;
      this.providerFailure('details');
    }
  }

  private async searchGeos(query: string): Promise<PlaceSearchResult[]> {
    if (query.length < 3) return [];
    const response = await firstValueFrom(
      this.httpService.get(`${API_BASE}/autocomplete`, {
        headers: this.headers(),
        params: { query, types: 'geo', limit: 5 },
      }),
    );
    return this.mapGeoAutocomplete(response.data?.results || []).map((geo) => {
      const decoded = decodeGeoPlaceId(geo.providerPlaceId);
      return {
        provider: PLACE_PROVIDER_FOURSQUARE,
        providerPlaceId: geo.providerPlaceId,
        name: geo.name,
        formattedAddress: geo.subtitle || geo.name,
        latitude: decoded?.latitude,
        longitude: decoded?.longitude,
        googleMapsUri: googleMapsSearchUri(
          geo.name,
          decoded?.latitude,
          decoded?.longitude,
        ),
        types: geo.types,
      };
    });
  }

  private async searchVenues(
    query: string,
    opts?: { includedType?: string; locationBias?: PlacesLocationBias },
  ): Promise<PlaceSearchResult[]> {
    const params: Record<string, string | number> = {
      query,
      limit: 10,
    };
    if (opts?.includedType === 'lodging') {
      params.fsq_category_ids = LODGING_CATEGORY_IDS;
    }
    if (opts?.locationBias) {
      params.ll = `${opts.locationBias.latitude},${opts.locationBias.longitude}`;
      params.radius = Math.min(opts.locationBias.radiusMeters ?? 50000, 100000);
    } else {
      const near = this.localityFromQuery(query);
      if (near) params.near = near;
    }

    try {
      const response = await this.getWithPremiumFallback(
        `${API_BASE}/places/search`,
        params,
        SEARCH_FIELDS,
        SEARCH_PRO_FIELDS,
      );
      return this.mapSearchResults(response.data?.results || []);
    } catch (error: any) {
      if (opts?.locationBias) throw error;
      // `near` fails when the query is not a locality. Retry biased by the
      // best geo match so a city name still returns coordinates.
      const geos = await this.searchGeos(query);
      const anchor = geos.find(
        (geo) => geo.latitude != null && geo.longitude != null,
      );
      if (!anchor) {
        if (error?.response?.status === 400) return [];
        throw error;
      }
      const retryParams = { ...params };
      delete retryParams.near;
      retryParams.ll = `${anchor.latitude},${anchor.longitude}`;
      retryParams.radius = 50000;
      const retry = await this.getWithPremiumFallback(
        `${API_BASE}/places/search`,
        retryParams,
        SEARCH_FIELDS,
        SEARCH_PRO_FIELDS,
      );
      return this.mapSearchResults(retry.data?.results || []);
    }
  }

  private localityFromQuery(query: string): string | undefined {
    const em = query.match(/\bem\s+(.+)$/i);
    if (em?.[1]) return em[1].trim();
    return query;
  }

  private mapSearchResults(results: any[]): PlaceSearchResult[] {
    return (results || [])
      .filter((place) => place?.fsq_place_id)
      .map((place) => {
        const latitude = this.readNumber(place.latitude);
        const longitude = this.readNumber(place.longitude);
        const priceLevel = this.readNumber(place.price);
        return {
          provider: PLACE_PROVIDER_FOURSQUARE,
          providerPlaceId: String(place.fsq_place_id),
          name: String(place.name || ''),
          formattedAddress: this.formatAddress(place.location),
          latitude,
          longitude,
          rating: foursquareRatingToFive(place.rating),
          userRatingsTotal: this.readNumber(place.stats?.total_ratings),
          googleMapsUri: googleMapsSearchUri(place.name, latitude, longitude),
          websiteUri: place.website || undefined,
          types: this.categoryTypes(place.categories),
          priceLevel,
          priceLevelDisplay: priceLevelToDisplay(priceLevel),
        };
      });
  }

  private mapGeoAutocomplete(results: any[]): PlaceAutocompleteResult[] {
    const items: PlaceAutocompleteResult[] = [];
    for (const row of results || []) {
      const geo = row?.geo;
      const latitude = this.readNumber(geo?.center?.latitude);
      const longitude = this.readNumber(geo?.center?.longitude);
      const name =
        String(row?.text?.primary || geo?.name || '').trim() ||
        String(geo?.name || '').trim();
      if (!name || latitude == null || longitude == null) continue;
      const subtitle = String(row?.text?.secondary || geo?.cc || '').trim();
      items.push({
        providerPlaceId: encodeGeoPlaceId({
          name,
          latitude,
          longitude,
          geoType: geo?.type,
          subtitle,
        }),
        name,
        subtitle,
        types: geoTypesForIcon(geo?.type),
      });
    }
    return items;
  }

  private mapPlaceAutocomplete(results: any[]): PlaceAutocompleteResult[] {
    const items: PlaceAutocompleteResult[] = [];
    for (const row of results || []) {
      const place = row?.place;
      const id = place?.fsq_place_id;
      if (!id) continue;
      items.push({
        providerPlaceId: String(id),
        name: String(row?.text?.primary || place?.name || '').trim(),
        subtitle: String(row?.text?.secondary || '').trim(),
        types: this.categoryTypes(place?.categories),
      });
    }
    return items;
  }

  private mapDetails(place: any, fallbackId: string): PlaceDetails {
    const latitude = this.readNumber(place.latitude);
    const longitude = this.readNumber(place.longitude);
    const priceLevel = this.readNumber(place.price);
    const types = this.categoryTypes(place.categories);
    const primary = place.categories?.[0];
    return {
      providerPlaceId: String(place.fsq_place_id || fallbackId),
      name: String(place.name || ''),
      formattedAddress: this.formatAddress(place.location),
      latitude,
      longitude,
      rating: foursquareRatingToFive(place.rating),
      userRatingsTotal: this.readNumber(place.stats?.total_ratings),
      internationalPhoneNumber: place.tel || undefined,
      websiteUri: place.website || undefined,
      googleMapsUri: googleMapsSearchUri(place.name, latitude, longitude),
      priceLevel,
      priceLevelDisplay: priceLevelToDisplay(priceLevel),
      types,
      primaryType: types[0],
      primaryTypeDisplayName: primary?.name || primary?.short_name,
      openingHoursText: this.formatOpeningHoursText(place.hours),
      weekdayDescriptions: this.weekdayDescriptions(place.hours),
      editorialSummary: place.description || undefined,
      photos: this.mapPhotos(place.photos || []),
      reviews: this.mapTips(place.tips || []),
    };
  }

  private mapPhotos(rawPhotos: any[]): PlacePhoto[] {
    return rawPhotos.slice(0, this.maxDetailPhotos).flatMap((photo) => {
      const prefix = photo?.prefix;
      const suffix = photo?.suffix;
      if (!prefix || !suffix) return [];
      const photoUri = `${prefix}1200x1200${suffix}`;
      return [
        {
          name: String(photo.fsq_photo_id || photo.id || photoUri),
          widthPx: this.readNumber(photo.width),
          heightPx: this.readNumber(photo.height),
          photoUri,
        },
      ];
    });
  }

  private mapTips(rawTips: any[]): PlaceReview[] {
    return rawTips.slice(0, this.maxDetailReviews).map((tip) => ({
      text: tip?.text,
      publishTime: tip?.created_at,
    }));
  }

  private formatOpeningHoursText(hours?: {
    display?: string;
    regular?: Array<{ day?: number; open?: string; close?: string }>;
  }): string | undefined {
    const today = this.foursquareWeekday();
    const period = (hours?.regular || []).find((entry) => entry.day === today);
    if (period?.open && period?.close) {
      return `${this.hhmm(period.open)}-${this.hhmm(period.close)}`;
    }
    if (hours?.display) return hours.display;
    return undefined;
  }

  private weekdayDescriptions(hours?: {
    regular?: Array<{ day?: number; open?: string; close?: string }>;
  }): string[] | undefined {
    const regular = hours?.regular || [];
    if (!regular.length) return undefined;
    const byDay = new Map<number, string[]>();
    for (const entry of regular) {
      if (!entry.day || !entry.open || !entry.close) continue;
      const label = `${this.hhmm(entry.open)}–${this.hhmm(entry.close)}`;
      const list = byDay.get(entry.day) || [];
      list.push(label);
      byDay.set(entry.day, list);
    }
    const lines: string[] = [];
    for (let day = 1; day <= 7; day += 1) {
      const slots = byDay.get(day);
      lines.push(
        `${WEEKDAYS_PT[day]}: ${slots?.length ? slots.join(', ') : 'Fechado'}`,
      );
    }
    return lines;
  }

  private foursquareWeekday(): number {
    const jsDay = new Date().getDay();
    return jsDay === 0 ? 7 : jsDay;
  }

  private hhmm(raw: string): string {
    const digits = String(raw || '').replace(/\D/g, '').padStart(4, '0');
    return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
  }

  private formatAddress(location?: {
    formatted_address?: string;
    address?: string;
    locality?: string;
    region?: string;
    postcode?: string;
    country?: string;
  }): string | undefined {
    if (!location) return undefined;
    if (location.formatted_address) return location.formatted_address;
    const parts = [
      location.address,
      location.locality,
      location.region,
      location.postcode,
      location.country,
    ]
      .map((part) => String(part || '').trim())
      .filter(Boolean);
    return parts.length ? parts.join(', ') : undefined;
  }

  private categoryTypes(categories?: any[]): string[] {
    const types: string[] = [];
    for (const category of categories || []) {
      const id = String(category?.fsq_category_id || category?.id || '');
      const name = String(category?.name || category?.short_name || '')
        .trim()
        .toLowerCase();
      if (id && LODGING_CATEGORY_IDS.split(',').includes(id)) {
        types.push('lodging');
      }
      if (name) types.push(name.replace(/\s+/g, '_'));
    }
    return [...new Set(types)];
  }

  private isLodgingTypes(types: string[] = []): boolean {
    return types.some(
      (type) =>
        type === 'lodging' ||
        /hotel|hostel|motel|resort|lodging|pousada|inn|bed_and_breakfast/.test(
          type,
        ),
    );
  }

  private readNumber(value: unknown): number | undefined {
    if (value == null || value === '') return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
}

import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import {
  PlacesProvider,
  PlaceSearchResult,
  PlaceDetails,
  PlaceAutocompleteResult,
  PlacesLocationBias,
} from './places-provider.interface';
import {
  PLACE_PROVIDER_FOURSQUARE,
  decodeGeoPlaceId,
  encodeGeoPlaceId,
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

/** Campos Pro: localização básica. Premium (nota, horário, foto) não é pedido. */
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

const DETAILS_PRO_FIELDS = SEARCH_PRO_FIELDS;

@Injectable()
export class FoursquarePlacesProvider implements PlacesProvider {
  private readonly logger = new Logger(FoursquarePlacesProvider.name);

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

  private providerFailure(action: string, error?: any): never {
    const status = Number(error?.response?.status || error?.status || 0);
    const hint = String(
      error?.response?.data?.message ||
        error?.response?.data?.error ||
        error?.message ||
        '',
    ).toLowerCase();
    const noCredit =
      status === 402 ||
      status === 429 ||
      /credit|billing|quota|payment|insufficient|exceeded/.test(hint);

    this.logger.error(`Foursquare ${action} failed`);
    if (noCredit) {
      throw new HttpException(
        {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          code: 'PLACES_PROVIDER_NO_CREDIT',
          message:
            'A busca de lugares está indisponível porque o provedor está sem crédito.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    throw new HttpException(
      {
        statusCode: HttpStatus.BAD_GATEWAY,
        code: 'PLACES_PROVIDER_UNAVAILABLE',
        message: 'A busca de lugares está indisponível no provedor externo.',
      },
      HttpStatus.BAD_GATEWAY,
    );
  }

  private async getPro(
    url: string,
    params: Record<string, string | number>,
    fields: string,
  ) {
    return firstValueFrom(
      this.httpService.get(url, {
        headers: this.headers(),
        params: { ...params, fields },
      }),
    );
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
      this.providerFailure('search', error);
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
      this.providerFailure('autocomplete', error);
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
      this.providerFailure('hotel autocomplete', error);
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
      const response = await this.getPro(
        `${API_BASE}/places/${encodeURIComponent(id)}`,
        { tel_format: 'E164' },
        DETAILS_PRO_FIELDS,
      );
      const place = response.data;
      if (!place?.fsq_place_id && !place?.name) return null;
      return this.mapDetails(place, id);
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      if (error?.response?.status === 404) return null;
      this.providerFailure('details', error);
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
      const response = await this.getPro(
        `${API_BASE}/places/search`,
        params,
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
      const retry = await this.getPro(
        `${API_BASE}/places/search`,
        retryParams,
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
        return {
          provider: PLACE_PROVIDER_FOURSQUARE,
          providerPlaceId: String(place.fsq_place_id),
          name: String(place.name || ''),
          formattedAddress: this.formatAddress(place.location),
          latitude,
          longitude,
          googleMapsUri: googleMapsSearchUri(place.name, latitude, longitude),
          websiteUri: place.website || undefined,
          types: this.categoryTypes(place.categories),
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
    const types = this.categoryTypes(place.categories);
    const primary = place.categories?.[0];
    return {
      providerPlaceId: String(place.fsq_place_id || fallbackId),
      name: String(place.name || ''),
      formattedAddress: this.formatAddress(place.location),
      latitude,
      longitude,
      internationalPhoneNumber: place.tel || undefined,
      websiteUri: place.website || undefined,
      googleMapsUri: googleMapsSearchUri(place.name, latitude, longitude),
      types,
      primaryType: types[0],
      primaryTypeDisplayName: primary?.name || primary?.short_name,
      photos: [],
      reviews: [],
    };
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

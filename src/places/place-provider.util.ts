export const PLACE_PROVIDER_GOOGLE = 'GOOGLE';
export const PLACE_PROVIDER_FOURSQUARE = 'FOURSQUARE';
export const PLACE_PROVIDER_MANUAL = 'MANUAL';

const GEO_PLACE_PREFIX = 'fsqgeo:';
const MANUAL_PLACE_PREFIX = 'manual:';
const MANUAL_NAME_MAX = 180;
const MANUAL_ADDRESS_MAX = 300;

/** Google Place IDs used by this product start with ChIJ. */
export function isGooglePlaceId(id?: string | null): boolean {
  const value = String(id || '').trim();
  if (!value) return false;
  const bare = value.startsWith('places/')
    ? value.slice('places/'.length)
    : value;
  return bare.startsWith('ChIJ');
}

export function isManualPlaceId(id?: string | null): boolean {
  return String(id || '')
    .trim()
    .startsWith(MANUAL_PLACE_PREFIX);
}

export function placeProviderForId(id?: string | null): string | null {
  const value = String(id || '').trim();
  if (!value) return null;
  if (isManualPlaceId(value)) return PLACE_PROVIDER_MANUAL;
  return isGooglePlaceId(value)
    ? PLACE_PROVIDER_GOOGLE
    : PLACE_PROVIDER_FOURSQUARE;
}

export type ManualPlaceRef = {
  name: string;
  address?: string;
  latitude?: number;
  longitude?: number;
};

export function readManualCoordinates(
  latitude?: number | null,
  longitude?: number | null,
): { latitude: number; longitude: number } | undefined {
  if (latitude == null && longitude == null) return undefined;
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return undefined;
  }
  return { latitude: lat, longitude: lng };
}

export function encodeManualPlaceId(place: ManualPlaceRef): string {
  const name = String(place.name || '')
    .trim()
    .slice(0, MANUAL_NAME_MAX);
  const address = String(place.address || '')
    .trim()
    .slice(0, MANUAL_ADDRESS_MAX);
  const coords = readManualCoordinates(place.latitude, place.longitude);
  const payload = Buffer.from(
    JSON.stringify({
      n: name,
      a: address,
      lat: coords?.latitude ?? null,
      lng: coords?.longitude ?? null,
    }),
    'utf8',
  ).toString('base64url');
  return `${MANUAL_PLACE_PREFIX}${payload}`;
}

export function decodeManualPlaceId(id?: string | null): ManualPlaceRef | null {
  const value = String(id || '').trim();
  if (!value.startsWith(MANUAL_PLACE_PREFIX)) return null;
  try {
    const raw = JSON.parse(
      Buffer.from(value.slice(MANUAL_PLACE_PREFIX.length), 'base64url').toString(
        'utf8',
      ),
    );
    const name = String(raw?.n || '').trim();
    if (!name) return null;
    const address = String(raw?.a || '').trim();
    const coords = readManualCoordinates(raw?.lat, raw?.lng);
    return {
      name,
      address: address || undefined,
      latitude: coords?.latitude,
      longitude: coords?.longitude,
    };
  } catch {
    return null;
  }
}

export type GeoPlaceRef = {
  name: string;
  latitude: number;
  longitude: number;
  geoType?: string;
  subtitle?: string;
};

export function encodeGeoPlaceId(geo: GeoPlaceRef): string {
  const payload = Buffer.from(
    JSON.stringify({
      n: geo.name,
      lat: geo.latitude,
      lng: geo.longitude,
      t: geo.geoType || '',
      s: geo.subtitle || '',
    }),
    'utf8',
  ).toString('base64url');
  return `${GEO_PLACE_PREFIX}${payload}`;
}

export function decodeGeoPlaceId(id?: string | null): GeoPlaceRef | null {
  const value = String(id || '').trim();
  if (!value.startsWith(GEO_PLACE_PREFIX)) return null;
  try {
    const raw = JSON.parse(
      Buffer.from(value.slice(GEO_PLACE_PREFIX.length), 'base64url').toString(
        'utf8',
      ),
    );
    const latitude = Number(raw?.lat);
    const longitude = Number(raw?.lng);
    const name = String(raw?.n || '').trim();
    if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return null;
    }
    return {
      name,
      latitude,
      longitude,
      geoType: raw?.t ? String(raw.t) : undefined,
      subtitle: raw?.s ? String(raw.s) : undefined,
    };
  } catch {
    return null;
  }
}

export function googleMapsSearchUri(
  name?: string,
  latitude?: number,
  longitude?: number,
): string | undefined {
  if (
    latitude != null &&
    longitude != null &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${latitude},${longitude}`,
    )}`;
  }
  const label = String(name || '').trim();
  if (!label) return undefined;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(label)}`;
}

/** Foursquare rating is 0–10. Core responses stay on the previous 0–5 scale. */
export function foursquareRatingToFive(rating?: number | null): number | undefined {
  if (rating == null || !Number.isFinite(Number(rating))) return undefined;
  const value = Number(rating);
  const scaled = value > 5 ? value / 2 : value;
  return Math.round(scaled * 10) / 10;
}

export function geoTypesForIcon(geoType?: string): string[] {
  const kind = String(geoType || '')
    .trim()
    .toLowerCase();
  if (kind === 'country') return ['country'];
  if (
    kind === 'state' ||
    kind === 'region' ||
    kind === 'province' ||
    kind === 'county'
  ) {
    return ['administrative_area_level_1'];
  }
  if (
    kind === 'city' ||
    kind === 'town' ||
    kind === 'village' ||
    kind === 'locality' ||
    kind === 'municipality'
  ) {
    return ['locality'];
  }
  if (kind === 'neighborhood' || kind === 'suburb') return ['sublocality'];
  return kind ? [kind] : ['locality'];
}

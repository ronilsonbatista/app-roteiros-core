export const PLACE_PROVIDER_GOOGLE = 'GOOGLE';
export const PLACE_PROVIDER_FOURSQUARE = 'FOURSQUARE';

const GEO_PLACE_PREFIX = 'fsqgeo:';

/** Google Place IDs used by this product start with ChIJ. */
export function isGooglePlaceId(id?: string | null): boolean {
  const value = String(id || '').trim();
  if (!value) return false;
  const bare = value.startsWith('places/')
    ? value.slice('places/'.length)
    : value;
  return bare.startsWith('ChIJ');
}

export function placeProviderForId(id?: string | null): string | null {
  const value = String(id || '').trim();
  if (!value) return null;
  return isGooglePlaceId(value)
    ? PLACE_PROVIDER_GOOGLE
    : PLACE_PROVIDER_FOURSQUARE;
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

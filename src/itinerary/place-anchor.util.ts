import { calculateHaversineDistance } from '../ai/transit.util';

/** City-scale radius. A stop farther than this is treated as the wrong place. */
export const MAX_STOP_DISTANCE_METERS = 120_000;

export type PlaceCoord = { latitude: number; longitude: number };

export function readCoord(
  latitude: unknown,
  longitude: unknown,
): PlaceCoord | null {
  if (latitude == null || longitude == null || latitude === '' || longitude === '') {
    return null;
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { latitude: lat, longitude: lng };
}

export function distanceMeters(a: PlaceCoord, b: PlaceCoord): number {
  return calculateHaversineDistance(
    a.latitude,
    a.longitude,
    b.latitude,
    b.longitude,
  );
}

export function isNearAnchor(
  coord: PlaceCoord | null,
  anchor: PlaceCoord | null,
  maxMeters = MAX_STOP_DISTANCE_METERS,
): boolean {
  if (!coord) return false;
  if (!anchor) return true;
  return distanceMeters(anchor, coord) <= maxMeters;
}

type DestinationWindow = {
  name: string;
  arrival: string | null;
  departure: string | null;
};

function dateKey(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const text = String(value ?? '').trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  return match ? match[1] : null;
}

function destinationWindows(preferences: unknown): DestinationWindow[] {
  const raw = (preferences as { destinations?: unknown } | null)?.destinations;
  if (!Array.isArray(raw)) return [];
  const windows: DestinationWindow[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const name = String(row.name ?? row.city ?? '').trim();
    if (!name) continue;
    windows.push({
      name,
      arrival: dateKey(row.arrivalDate),
      departure: dateKey(row.departureDate),
    });
  }
  return windows;
}

/**
 * City of one itinerary day on a multi-destination trip. Days come from the
 * calendar, so a date inside a destination window belongs to that city; the
 * transfer day, which closes one window and opens the next, goes to the city
 * where the day ends. Null when the trip has a single destination or the day
 * has no date, and the caller keeps the trip destination.
 */
export function destinationForDay(
  preferences: unknown,
  day: { date?: unknown; dayNumber?: number | null },
): string | null {
  const windows = destinationWindows(preferences);
  if (windows.length < 2) return null;
  const key = dateKey(day?.date);
  if (!key) return null;
  let match: DestinationWindow | null = null;
  for (const window of windows) {
    if (!window.arrival || !window.departure) continue;
    if (key >= window.arrival && key <= window.departure) match = window;
  }
  return match?.name ?? null;
}

/** Every distinct city of the trip, in travel order. */
export function tripDestinationNames(
  preferences: unknown,
  fallback: string,
): string[] {
  const names = destinationWindows(preferences).map((window) => window.name);
  const unique = [...new Set(names)];
  if (unique.length) return unique;
  const single = String(fallback || '').trim();
  return single ? [single] : [];
}

/**
 * Prefer the stay. Otherwise keep the coordinate that sits with the largest
 * cluster of nearby stops, so one far-away pin does not become the anchor.
 */
export function resolveAnchor(
  accommodation: { latitude?: unknown; longitude?: unknown } | null | undefined,
  points: Array<{ latitude?: unknown; longitude?: unknown } | null | undefined>,
): PlaceCoord | null {
  const stay = accommodation
    ? readCoord(accommodation.latitude, accommodation.longitude)
    : null;
  if (stay) return stay;

  const coords = points
    .map((point) =>
      point ? readCoord(point.latitude, point.longitude) : null,
    )
    .filter((coord): coord is PlaceCoord => coord != null);
  if (!coords.length) return null;

  let winner = coords[0];
  let winnerCount = -1;
  for (const candidate of coords) {
    const count = coords.filter(
      (other) => distanceMeters(candidate, other) <= MAX_STOP_DISTANCE_METERS,
    ).length;
    if (count > winnerCount) {
      winner = candidate;
      winnerCount = count;
    }
  }
  return winner;
}

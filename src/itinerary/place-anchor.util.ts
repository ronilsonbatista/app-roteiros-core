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

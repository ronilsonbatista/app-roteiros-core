const EARTH_METERS = 6371000;
export const PLACE_PHOTO_MATCH_METERS = 1500;

export function normalizePlaceText(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function placeNamesMatch(
  placeName: string,
  labels: Array<string | null | undefined>,
): boolean {
  const wanted = normalizePlaceText(placeName);
  if (wanted.length < 3) return false;
  const wantedTokens = significantTokens(wanted);
  for (const label of labels) {
    const candidate = normalizePlaceText(label);
    if (!candidate) continue;
    if (candidate === wanted) return true;
    if (candidate.includes(wanted) || wanted.includes(candidate)) {
      const shorter = Math.min(candidate.length, wanted.length);
      if (shorter >= 5) return true;
    }
    const candidateTokens = significantTokens(candidate);
    if (
      wantedTokens.length > 0 &&
      wantedTokens.every((token) => candidateTokens.includes(token))
    ) {
      return true;
    }
  }
  return false;
}

export function distanceMeters(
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
  return EARTH_METERS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isFoodCategory(category?: string | null): boolean {
  const value = String(category || '')
    .trim()
    .toUpperCase();
  return value === 'RESTAURANT' || value === 'CAFE' || value === 'BAR';
}

function significantTokens(normalized: string): string[] {
  return normalized.split(' ').filter((token) => token.length >= 4);
}

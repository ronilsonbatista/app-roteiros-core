import { distanceMeters, placeNamesMatch } from './photos/place-photo-match';

/** Pino e endereço do mesmo lugar ficam nesta distância. Acima disso, o pino é de outro ponto. */
export const SAVED_PIN_MISMATCH_METERS = 400;

const GENERIC_MEAL_TITLES = new Set([
  'cafe da manha',
  'cafe',
  'almoco',
  'jantar',
  'breakfast',
  'lunch',
  'dinner',
]);

export const INCOMPLETE_MEAL_DESCRIPTION =
  'Este horário é um ponto de refeição no mapa. Ainda não há estabelecimento nem descrição gravados.';

export function normalizeSavedText(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isGenericMealTitle(title?: string | null): boolean {
  return GENERIC_MEAL_TITLES.has(normalizeSavedText(title));
}

const WEAK_TOKENS = new Set([
  'roma',
  'rome',
  'paris',
  'italia',
  'italy',
  'insercao',
  'manual',
  'endereco',
]);

function distinctiveTokens(value?: string | null): string[] {
  return normalizeSavedText(value)
    .split(' ')
    .filter((token) => token.length >= 4 && !WEAK_TOKENS.has(token));
}

export function savedPlaceNamesAgree(
  left?: string | null,
  right?: string | null,
): boolean {
  const a = String(left || '').trim();
  const b = String(right || '').trim();
  if (!a || !b) return false;
  if (placeNamesMatch(a, [b]) || placeNamesMatch(b, [a])) return true;
  const rightTokens = new Set(distinctiveTokens(b));
  return distinctiveTokens(a).some((token) => rightTokens.has(token));
}

/**
 * Consulta para geocodificar o lugar salvo.
 * Se o nome e o endereço gravados não falam do mesmo ponto, vale o nome.
 * Refeição genérica usa o endereço, porque o título não é um estabelecimento.
 */
export function savedPlaceQuery(input: {
  title?: string | null;
  location?: string | null;
  destination?: string | null;
}): string {
  const title = String(input.title || '').trim();
  const location = String(input.location || '').trim();
  const destination = String(input.destination || '').trim();

  if (isGenericMealTitle(title)) {
    return [location, destination].filter(Boolean).join(', ');
  }

  if (location && title && !savedPlaceNamesAgree(title, location)) {
    return [title, destination].filter(Boolean).join(', ');
  }

  return [location || title, destination && !location ? destination : '']
    .filter(Boolean)
    .join(', ');
}

export function pinDisagreesWithPlace(
  current: { latitude: number; longitude: number } | null,
  resolved: { latitude: number; longitude: number } | null,
): boolean {
  if (!resolved) return false;
  if (!current) return true;
  return (
    distanceMeters(
      current.latitude,
      current.longitude,
      resolved.latitude,
      resolved.longitude,
    ) > SAVED_PIN_MISMATCH_METERS
  );
}

export function descriptionBelongsToTitle(
  title?: string | null,
  description?: string | null,
): boolean {
  const text = String(description || '').trim();
  if (!text) return true;
  if (isGenericMealTitle(title)) return true;
  return savedPlaceNamesAgree(title, text) || placeNamesMatch(String(title || ''), [text]);
}

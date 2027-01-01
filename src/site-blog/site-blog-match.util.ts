export function normalizeBlogKey(value: string | null | undefined): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const ALIASES: Record<string, string[]> = {
  toquio: ['tokyo', 'toquio', 'tóquio'],
  tokyo: ['tokyo', 'toquio', 'tóquio'],
  quioto: ['kyoto', 'quioto'],
  kyoto: ['kyoto', 'quioto'],
  seul: ['seoul', 'seul'],
  seoul: ['seoul', 'seul'],
  osaka: ['osaka'],
  japao: ['japao', 'japan', 'japão'],
  japan: ['japao', 'japan', 'japão'],
  'coreia do sul': ['coreia', 'korea', 'coreia do sul', 'south korea'],
};

export function blogKeysForDestination(name: string): string[] {
  const normalized = normalizeBlogKey(name);
  const keys = new Set<string>([normalized]);
  for (const [canonical, aliases] of Object.entries(ALIASES)) {
    if (aliases.some((alias) => normalizeBlogKey(alias) === normalized)) {
      keys.add(normalizeBlogKey(canonical));
      aliases.forEach((alias) => keys.add(normalizeBlogKey(alias)));
    }
  }
  return [...keys].filter(Boolean);
}

export function textMatchesDestination(
  haystack: Array<string | null | undefined>,
  destinationName: string,
): boolean {
  const keys = blogKeysForDestination(destinationName);
  const blob = normalizeBlogKey(haystack.filter(Boolean).join(' '));
  if (!blob) return false;
  return keys.some((key) => key.length >= 3 && blob.includes(key));
}

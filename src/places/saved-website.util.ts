const IMAGE_EXT = /\.(avif|gif|jpe?g|png|webp|bmp|svg)(\?|#|$)/i;
const IMAGE_HOST =
  /(^|\.)((googleusercontent|ggpht|wikimedia|wikidata|cloudinary|imgix)\.)/i;

/**
 * Link público já gravado. Foto em `externalLink` (refeição fixada) não vira site.
 */
export function publicWebsiteUri(value?: string | null): string | undefined {
  const raw = String(value || '').trim();
  if (!/^https?:\/\//i.test(raw)) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    if (IMAGE_EXT.test(url.pathname)) return undefined;
    if (IMAGE_HOST.test(url.hostname)) return undefined;
    if (/\/(uploads|place-photos|media\/file)\//i.test(url.pathname)) {
      return undefined;
    }
    return url.toString();
  } catch {
    return undefined;
  }
}

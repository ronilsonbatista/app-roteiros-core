export type AcceptedLicense = {
  name: string;
  url?: string;
};

const REJECTED =
  /\bnc\b|non[\s-]?commercial|\bnd\b|no[\s-]?deriv|fair\s*use|all rights reserved|copyrighted/i;

/** Aceita só CC0, domínio público, CC BY e CC BY-SA. Recusa NC, ND e licença ilegível. */
export function acceptCommercialFreeLicense(input: {
  shortName?: string | null;
  usageTerms?: string | null;
  licenseUrl?: string | null;
}): AcceptedLicense | null {
  const shortName = clean(input.shortName);
  const usageTerms = clean(input.usageTerms);
  const licenseUrl = clean(input.licenseUrl);
  const haystack = `${shortName} ${usageTerms} ${licenseUrl}`.trim();
  if (!haystack) return null;
  if (REJECTED.test(haystack)) return null;

  const normalized = haystack.toLowerCase();
  const name = shortName || usageTerms;
  if (!name) return null;

  if (
    /\bcc0\b/.test(normalized) ||
    /creativecommons\.org\/publicdomain\/zero/.test(normalized)
  ) {
    return { name: shortName || 'CC0', url: licenseUrl || undefined };
  }

  if (
    /public domain/.test(normalized) ||
    /\bpdm\b/.test(normalized) ||
    /creativecommons\.org\/publicdomain\/mark/.test(normalized)
  ) {
    return {
      name: shortName || 'Public domain',
      url: licenseUrl || undefined,
    };
  }

  const shareAlike =
    /by-sa/.test(normalized) ||
    /attribution-share\s*alike/.test(normalized) ||
    /sharealike/.test(normalized);
  if (shareAlike && (/cc/.test(normalized) || /creative commons/.test(normalized))) {
    return { name: shortName || 'CC BY-SA', url: licenseUrl || undefined };
  }

  const attribution =
    /cc[\s-]*by\b/.test(normalized) ||
    (/creative commons/.test(normalized) && /attribution/.test(normalized));
  if (attribution) {
    return { name: shortName || 'CC BY', url: licenseUrl || undefined };
  }

  return null;
}

export function stripHtml(value?: string | null): string {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function clean(value?: string | null): string {
  return String(value || '').trim();
}

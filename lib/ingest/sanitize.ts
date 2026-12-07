/**
 * Pure text/URL cleanup for third-party event feeds.
 *
 * Everything that comes from an external source is untrusted. We strip markup,
 * cap lengths, and only keep HTTPS URLs/images from an allowlist of known CDNs.
 */

const IMAGE_HOSTS = [
  'images.unsplash.com',
  'images.pexels.com',
  's1.ticketm.net',
  'media.ticketmaster.com',
  'img.evbuc.com',
  'cdn.evbuc.com',
  'seatgeek.com',
  'media.seatgeek.com',
  'assets.devfolio.co',
];

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
};

function decodeEntities(input: string) {
  return input.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/** Strip HTML tags and decode common entities without a DOM dependency. */
export function stripHtml(input: string | null | undefined): string {
  if (!input) return '';
  return decodeEntities(
    input
      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function cleanText(input: string | null | undefined, maxLength: number): string {
  const text = stripHtml(input);
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

export function summarize(input: string | null | undefined, maxLength = 180): string {
  const text = cleanText(input, 1_000).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const firstSentence = text.match(/^.{1,220}?[.!?](?:\s|$)/)?.[0] ?? text;
  if (firstSentence.length <= maxLength) return firstSentence;
  return `${firstSentence.slice(0, maxLength - 1).trimEnd()}…`;
}

/** Accept only absolute http(s) URLs; returns null for anything else. */
export function safeHttpUrl(input: string | null | undefined): string | null {
  if (!input) return null;
  try {
    const url = new URL(input.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function hostMatches(hostname: string, allowed: string) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  const rule = allowed.toLowerCase().replace(/\.$/, '');
  return host === rule || host.endsWith(`.${rule}`);
}

/**
 * Images rendered with next/image must come from a configured host. Anything
 * else is dropped rather than proxied blindly.
 */
export function safeImageUrl(input: string | null | undefined): string | null {
  const url = safeHttpUrl(input);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    if (!IMAGE_HOSTS.some((host) => hostMatches(parsed.hostname, host))) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 100);
}

export function titleCase(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export function isAllowedImageHost(hostname: string): boolean {
  return IMAGE_HOSTS.some((host) => hostMatches(hostname, host));
}

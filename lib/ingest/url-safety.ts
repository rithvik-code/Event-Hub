/**
 * SSRF protection for admin-supplied calendar feed URLs.
 *
 * Admin-only is not enough: an admin account compromise (or a well-meaning
 * admin pasting an internal URL) must not turn the server into a proxy for
 * cloud metadata, localhost, or private networks. We therefore require HTTPS,
 * reject IP literals and internal hostnames, and only fetch hosts explicitly
 * allowlisted in `ICS_ALLOWED_HOSTS`. Redirects are disabled at fetch time.
 */

export type FeedUrlCheck =
  | { ok: true; url: URL }
  | { ok: false; reason: string };

export function parseAllowedHosts(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase().replace(/\.$/, ''))
    .filter(Boolean);
}

function parseIpv4(host: string): number[] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return null;
  const octets = match.slice(1).map(Number);
  return octets.every((octet) => octet >= 0 && octet <= 255) ? octets : null;
}

function isPrivateIpv4(octets: number[]): boolean {
  const a = octets[0] ?? -1;
  const b = octets[1] ?? -1;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51) return true;
  if (a === 203 && b === 0) return true;
  if (a >= 224) return true;
  return false;
}

export function isPrivateHostname(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');

  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.home.arpa')) {
    return true;
  }
  if (host === 'metadata.google.internal' || host === 'metadata') return true;

  const ipv4 = parseIpv4(host);
  if (ipv4) return isPrivateIpv4(ipv4);

  // IPv6 literals (URL hostnames keep the brackets in some runtimes).
  if (host.includes(':')) {
    if (host === '::' || host === '::1') return true;
    if (/^f[cd][0-9a-f]{2}:/.test(host)) return true; // fc00::/7
    if (/^fe[89ab][0-9a-f]:/.test(host)) return true; // fe80::/10
    if (/^ff[0-9a-f]{2}:/.test(host)) return true; // multicast
    if (host.startsWith('::ffff:')) {
      const mapped = parseIpv4(host.slice('::ffff:'.length));
      if (mapped) return isPrivateIpv4(mapped);
    }
    return false;
  }

  // A single-label host is almost always internal (e.g. "intranet").
  if (!host.includes('.')) return true;

  return false;
}

function hostAllowed(hostname: string, allowedHosts: string[]): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return allowedHosts.some((entry) => {
    if (entry.startsWith('*.')) {
      const suffix = entry.slice(2);
      return host.endsWith(`.${suffix}`);
    }
    return host === entry || host.endsWith(`.${entry}`);
  });
}

export function checkFeedUrl(
  raw: string | null | undefined,
  allowedHosts: string[],
): FeedUrlCheck {
  if (!raw) return { ok: false, reason: 'Feed URL is missing.' };

  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'Feed URL is not a valid absolute URL.' };
  }

  if (url.protocol !== 'https:') {
    return { ok: false, reason: 'Feed URLs must use HTTPS.' };
  }
  if (url.username || url.password) {
    return { ok: false, reason: 'Feed URLs cannot include credentials.' };
  }
  if (url.port && url.port !== '443') {
    return { ok: false, reason: 'Feed URLs must use the default HTTPS port.' };
  }
  if (isPrivateHostname(url.hostname)) {
    return { ok: false, reason: 'Feed host resolves to a private or local address.' };
  }
  if (allowedHosts.length === 0) {
    return {
      ok: false,
      reason: 'No feed hosts are allowlisted. Set ICS_ALLOWED_HOSTS before syncing ICS feeds.',
    };
  }
  if (!hostAllowed(url.hostname, allowedHosts)) {
    return {
      ok: false,
      reason: `Feed host ${url.hostname} is not in ICS_ALLOWED_HOSTS.`,
    };
  }

  return { ok: true, url };
}

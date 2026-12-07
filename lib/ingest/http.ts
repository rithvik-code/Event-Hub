import type { ConnectorContext } from '@/lib/ingest/types';

const MAX_JSON_BYTES = 8 * 1024 * 1024;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'unknown-host';
  }
}

async function readCapped(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > maxBytes) {
    throw new Error(`Response from ${hostOf(response.url)} was too large.`);
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    throw new Error(`Response from ${hostOf(response.url)} was too large.`);
  }
  return new TextDecoder().decode(buffer);
}

export async function fetchJson<T>(
  url: string,
  context: ConnectorContext,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await context.fetchImpl(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Accept: 'application/json',
        'User-Agent': 'LocalEventHub/1.0 (event discovery)',
        ...init.headers,
      },
    });
  } catch {
    // Network errors can embed the request URL (and therefore an API key).
    throw new Error(`Request to ${hostOf(url)} failed.`);
  }

  if (!response.ok) {
    // Never include the full URL: it may contain an API key.
    throw new Error(`Request to ${hostOf(url)} failed with HTTP ${response.status}.`);
  }

  const text = await readCapped(response, MAX_JSON_BYTES);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Response from ${hostOf(url)} was not valid JSON.`);
  }
}

export async function fetchCalendarText(
  url: string,
  context: ConnectorContext,
): Promise<string> {
  let response: Response;
  try {
    response = await context.fetchImpl(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Accept: 'text/calendar, text/plain;q=0.9',
        'User-Agent': 'LocalEventHub/1.0 (calendar sync)',
      },
    });
  } catch {
    throw new Error(`Calendar feed request to ${hostOf(url)} failed.`);
  }

  if (!response.ok) {
    throw new Error(`Calendar feed returned HTTP ${response.status}.`);
  }
  return readCapped(response, MAX_TEXT_BYTES);
}

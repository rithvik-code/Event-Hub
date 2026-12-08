import type { ConnectorContext } from '@/lib/ingest/types';

const MAX_JSON_BYTES = 8 * 1024 * 1024;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 3;
const MAX_RETRY_DELAY_MS = 20_000;

/** Transient statuses that are worth retrying; 4xx other than 408/425/429 are not. */
const RETRY_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'unknown-host';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Honour `Retry-After` when a source sends it, otherwise back off
 * exponentially with a little jitter so parallel sources do not retry in
 * lockstep. The cap keeps a single sync well inside the cron timeout.
 */
function retryDelay(response: Response | null, attempt: number): number {
  const header = response?.headers.get('retry-after');
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1_000, MAX_RETRY_DELAY_MS);
    }
    const at = Date.parse(header);
    if (Number.isFinite(at)) {
      return Math.max(0, Math.min(at - Date.now(), MAX_RETRY_DELAY_MS));
    }
  }
  return Math.min(250 * 2 ** (attempt - 1) + Math.floor(Math.random() * 100), MAX_RETRY_DELAY_MS);
}

type RequestOptions = {
  accept: string;
  userAgent: string;
  failureNoun: string;
};

/**
 * Fetch with bounded retries. Rate-limited and server-error responses are
 * retried; a missing key (401) or a bad request (400) fails immediately rather
 * than burning the sync window.
 */
async function request(
  url: string,
  context: ConnectorContext,
  init: RequestInit,
  options: RequestOptions,
): Promise<Response> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let response: Response;
    try {
      response = await context.fetchImpl(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          Accept: options.accept,
          'User-Agent': options.userAgent,
          ...init.headers,
        },
      });
    } catch {
      // Network errors can embed the request URL (and therefore an API key).
      lastError = new Error(`${options.failureNoun} to ${hostOf(url)} failed.`);
      if (attempt < MAX_ATTEMPTS) {
        await sleep(retryDelay(null, attempt));
        continue;
      }
      throw lastError;
    }

    if (response.ok) return response;

    // Never include the full URL: it may contain an API key.
    const error = new Error(
      `${options.failureNoun} to ${hostOf(url)} failed with HTTP ${response.status}.`,
    );
    if (!RETRY_STATUSES.has(response.status) || attempt === MAX_ATTEMPTS) throw error;

    lastError = error;
    await sleep(retryDelay(response, attempt));
  }

  throw lastError ?? new Error(`${options.failureNoun} to ${hostOf(url)} failed.`);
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
  const response = await request(url, context, init, {
    accept: 'application/json',
    userAgent: 'LocalEventHub/1.0 (event discovery)',
    failureNoun: 'Request',
  });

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
  const response = await request(
    url,
    context,
    {},
    {
      accept: 'text/calendar, text/plain;q=0.9',
      userAgent: 'LocalEventHub/1.0 (calendar sync)',
      failureNoun: 'Calendar feed request',
    },
  );
  return readCapped(response, MAX_TEXT_BYTES);
}

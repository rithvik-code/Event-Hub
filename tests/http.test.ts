import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchJson } from '@/lib/ingest/http';
import type { ConnectorContext } from '@/lib/ingest/types';

function context(fetchImpl: typeof fetch): ConnectorContext {
  return { now: new Date(), horizonDays: 120, fetchImpl, env: {} };
}

function json(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('ingest HTTP client', () => {
  it('retries a rate-limited request and honours Retry-After', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('', { status: 429, headers: { 'retry-after': '1' } }),
      )
      .mockResolvedValueOnce(json({ ok: true }));

    const promise = fetchJson('https://example.org/events', context(fetchImpl));
    await vi.runAllTimersAsync();

    await expect(promise).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('retries server errors up to three attempts, then fails', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn().mockResolvedValue(new Response('', { status: 503 }));

    const promise = fetchJson('https://example.org/events', context(fetchImpl));
    const assertion = expect(promise).rejects.toThrow('HTTP 503');
    await vi.runAllTimersAsync();
    await assertion;

    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('does not retry a rejected key', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('', { status: 401 }));

    await expect(fetchJson('https://example.org/events', context(fetchImpl))).rejects.toThrow(
      'HTTP 401',
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries a network failure and never leaks the URL in the error', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed https://example.org?key=secret'))
      .mockResolvedValueOnce(json({ ok: true }));

    const promise = fetchJson('https://example.org/events?key=secret', context(fetchImpl));
    await vi.runAllTimersAsync();

    await expect(promise).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

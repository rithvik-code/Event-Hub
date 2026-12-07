import { describe, expect, it } from 'vitest';
import { devfolioConnector } from '@/lib/ingest/connectors/devfolio';
import type { ConnectorContext } from '@/lib/ingest/types';

const NOW = new Date('2026-12-08T00:00:00.000Z');

function context(responses: Record<string, unknown>): ConnectorContext {
  return {
    now: NOW,
    horizonDays: 120,
    env: {},
    fetchImpl: (async (input: RequestInfo | URL) => {
      const url = String(input);
      const match = Object.keys(responses).find((key) => url.startsWith(key));
      if (!match) return new Response('not found', { status: 404 });
      return new Response(JSON.stringify(responses[match]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch,
  };
}

const LIST = 'https://api.devfolio.co/api/hackathons?';
const DETAIL = 'https://api.devfolio.co/api/hackathons/';

const hackathon = {
  uuid: 'abc123',
  name: 'HackNorth',
  slug: 'hacknorth',
  starts_at: '2027-01-05T04:30:00.000Z',
  ends_at: '2027-01-06T16:30:00.000Z',
  city: 'Chennai',
  state: 'Tamil Nadu',
  country: 'India',
  location: 'VIT Chennai, Kelambakkam Road, Chennai, Tamil Nadu, India',
  is_online: false,
  cover_img: 'https://assets.devfolio.co/hackathons/abc/assets/cover/1.png',
};

describe('devfolio connector', () => {
  it('keeps in-person Indian hackathons and cleans the description', async () => {
    const events = await devfolioConnector.fetchEvents(
      { pages: 1, includeOnline: false },
      context({
        [LIST]: { result: [hackathon], pages: 1 },
        [DETAIL]: {
          ...hackathon,
          tagline: '36 hours. one campus.',
          desc: '# HackNorth\n\n**Build** something real.\n\n- Teams of 4\n- [Register](https://devfolio.co/hacknorth)',
          timezone: 'Asia/Kolkata',
        },
      }),
    );

    expect(events).toHaveLength(1);
    const event = events[0]!;
    expect(event.title).toBe('HackNorth');
    expect(event.categorySlug).toBe('tech');
    expect(event.timezone).toBe('Asia/Kolkata');
    expect(event.summary).toBe('36 hours. one campus.');
    expect(event.description).toContain('Build something real.');
    expect(event.description).not.toContain('**');
    expect(event.description).not.toContain('#');
    expect(event.heroImageUrl).toContain('assets.devfolio.co');
    expect(event.sourceUrl).toBe('https://devfolio.co/hackathons/hacknorth');
    expect(event.venue.city).toBe('Chennai');
    expect(event.venue.region).toBe('Tamil Nadu');
    expect(event.venue.name).toBe('VIT Chennai');
    expect(event.venue.lat).toBeCloseTo(13.08, 1);
    expect(event.venue.lng).toBeCloseTo(80.27, 1);
  });

  it('skips online-only, foreign, and undated listings', async () => {
    const events = await devfolioConnector.fetchEvents(
      { pages: 1, includeOnline: false },
      context({
        [LIST]: {
          result: [
            { ...hackathon, uuid: 'online', slug: 'online', is_online: true, city: null },
            {
              ...hackathon,
              uuid: 'foreign',
              slug: 'foreign',
              city: 'Berlin',
              state: 'Berlin',
              country: 'Germany',
              location: 'Berlin, Germany',
            },
            { ...hackathon, uuid: 'nodate', slug: 'nodate', starts_at: null, ends_at: null },
            { ...hackathon, uuid: 'past', slug: 'past', starts_at: '2026-01-01T00:00:00Z', ends_at: '2026-01-02T00:00:00Z' },
          ],
          pages: 1,
        },
        [DETAIL]: hackathon,
      }),
    );

    expect(events).toHaveLength(0);
  });

  it('keeps online hackathons only when the source opts in', async () => {
    const events = await devfolioConnector.fetchEvents(
      { pages: 1, includeOnline: true },
      context({
        [LIST]: {
          result: [
            {
              ...hackathon,
              uuid: 'online',
              slug: 'online',
              city: 'Bengaluru',
              state: 'Karnataka',
              location: null,
              is_online: true,
            },
          ],
          pages: 1,
        },
        [DETAIL]: { ...hackathon, city: 'Bengaluru', state: 'Karnataka', location: null, is_online: true },
      }),
    );

    expect(events).toHaveLength(1);
    expect(events[0]!.venue.city).toBe('Bengaluru');
  });
});

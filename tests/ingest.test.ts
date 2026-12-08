import { describe, expect, it } from 'vitest';
import { inferCategory, normalizeCategorySlug } from '@/lib/ingest/categories';
import { parseIcsEvents } from '@/lib/ingest/ics';
import { cleanText, safeHttpUrl, safeImageUrl, stripHtml } from '@/lib/ingest/sanitize';
import { checkFeedUrl, isPrivateHostname, parseAllowedHosts } from '@/lib/ingest/url-safety';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function ics(body: string) {
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${body}\r\nEND:VCALENDAR`;
}

describe('feed sanitization', () => {
  it('strips markup and script/style contents', () => {
    expect(stripHtml('<p>Hello <strong>world</strong></p><script>alert(1)</script>')).toBe(
      'Hello world',
    );
    expect(stripHtml('Tom &amp; Jerry&nbsp;live')).toBe('Tom & Jerry live');
  });

  it('caps text without splitting a surrogate pair badly', () => {
    const value = cleanText('abcdefghij', 5);
    expect(value).toBe('abcd…');
  });

  it('only accepts absolute http(s) URLs without credentials', () => {
    expect(safeHttpUrl('https://example.org/events/1')).toBe('https://example.org/events/1');
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl('https://user:pass@example.org/x')).toBeNull();
    expect(safeHttpUrl('not a url')).toBeNull();
  });

  it('only accepts images from allowlisted HTTPS hosts', () => {
    expect(safeImageUrl('https://s1.ticketm.net/dam/a.jpg')).toBe(
      'https://s1.ticketm.net/dam/a.jpg',
    );
    expect(safeImageUrl('https://images.unsplash.com/photo-1')).toBe(
      'https://images.unsplash.com/photo-1',
    );
    expect(safeImageUrl('https://evil.example/x.jpg')).toBeNull();
    expect(safeImageUrl('http://images.unsplash.com/photo-1')).toBeNull();
  });
});

describe('category mapping', () => {
  it('normalizes known slugs and infers from free text', () => {
    expect(normalizeCategorySlug('Music')).toBe('music');
    expect(normalizeCategorySlug('not-a-category')).toBeNull();
    expect(inferCategory('Sunday jazz concert')).toBe('concerts');
    expect(inferCategory('Startup hackathon and AI talks')).toBe('hackathons');
    expect(inferCategory('Neighborhood cleanup')).toBe('community');
    expect(inferCategory('Mystery gathering')).toBe('community');
  });
});

describe('ICS feed safety', () => {
  it('parses allowed hosts and rejects private or non-HTTPS targets', () => {
    const allowed = parseAllowedHosts('example.org, *.calendar.example.net');
    expect(allowed).toEqual(['example.org', '*.calendar.example.net']);

    expect(checkFeedUrl('https://calendar.example.org/feed.ics', allowed).ok).toBe(true);
    expect(checkFeedUrl('https://example.org/feed.ics', allowed).ok).toBe(true);
    expect(checkFeedUrl('https://events.calendar.example.net/feed.ics', allowed).ok).toBe(true);
    expect(checkFeedUrl('http://example.org/feed.ics', allowed).ok).toBe(false);
    expect(checkFeedUrl('https://localhost/feed.ics', allowed).ok).toBe(false);
    expect(checkFeedUrl('https://169.254.169.254/latest/meta-data', allowed).ok).toBe(false);
    expect(checkFeedUrl('https://10.0.0.5/feed.ics', allowed).ok).toBe(false);
    expect(checkFeedUrl('https://user:pass@example.org/feed.ics', allowed).ok).toBe(false);
    expect(checkFeedUrl('https://example.org:8443/feed.ics', allowed).ok).toBe(false);
    expect(checkFeedUrl('https://other.example/feed.ics', allowed).ok).toBe(false);
    expect(checkFeedUrl('https://example.org/feed.ics', []).ok).toBe(false);
  });

  it('detects private hostnames directly', () => {
    expect(isPrivateHostname('127.0.0.1')).toBe(true);
    expect(isPrivateHostname('192.168.1.1')).toBe(true);
    expect(isPrivateHostname('::1')).toBe(true);
    expect(isPrivateHostname('intranet')).toBe(true);
    expect(isPrivateHostname('calendar.example.org')).toBe(false);
  });
});

describe('parseIcsEvents', () => {
  it('normalizes a single VEVENT and cleans third-party text', () => {
    const feed = ics(`BEGIN:VEVENT
UID:event-1
SUMMARY:Jazz\\, Live
DESCRIPTION:<p>Great &amp; cozy</p>
LOCATION:Alberta Street Hall\\, 1730 NE Alberta St\\, Portland
DTSTART:20260110T190000Z
DTEND:20260110T210000Z
URL:https://example.org/events/jazz
CATEGORIES:Music
GEO:45.559;-122.646
IMAGE:https://images.unsplash.com/photo-1
END:VEVENT`);

    const events = parseIcsEvents(feed, {
      now: NOW,
      city: 'Portland',
      region: 'OR',
      horizonDays: 120,
    });

    expect(events).toHaveLength(1);
    const event = events[0]!;
    expect(event.title).toBe('Jazz, Live');
    expect(event.description).toBe('Great & cozy');
    expect(event.categorySlug).toBe('music');
    expect(event.startAt.toISOString()).toBe('2026-01-10T19:00:00.000Z');
    expect(event.endAt.toISOString()).toBe('2026-01-10T21:00:00.000Z');
    expect(event.venue.name).toBe('Alberta Street Hall');
    expect(event.venue.city).toBe('Portland');
    expect(event.venue.lat).toBeCloseTo(45.559);
    expect(event.venue.lng).toBeCloseTo(-122.646);
    expect(event.sourceUrl).toBe('https://example.org/events/jazz');
    expect(event.heroImageUrl).toBe('https://images.unsplash.com/photo-1');
    expect(event.externalId).toBe('event-1');
  });

  it('unfolds folded lines and expands recurring events within the horizon', () => {
    const feed = ics(`BEGIN:VEVENT
UID:weekly-1
SUMMARY:Jazz in the 
 Garden
DTSTART:20260101T180000Z
DURATION:PT90M
RRULE:FREQ=WEEKLY;COUNT=3
END:VEVENT`);

    const events = parseIcsEvents(feed, {
      now: NOW,
      city: 'Portland',
      region: 'OR',
      horizonDays: 120,
    });

    expect(events).toHaveLength(3);
    expect(events[0]!.title).toBe('Jazz in the Garden');
    expect(events.map((event) => event.startAt.toISOString())).toEqual([
      '2026-01-01T18:00:00.000Z',
      '2026-01-08T18:00:00.000Z',
      '2026-01-15T18:00:00.000Z',
    ]);
    expect(new Set(events.map((event) => event.externalId)).size).toBe(3);
    expect(events[0]!.endAt.toISOString()).toBe('2026-01-01T19:30:00.000Z');
  });

  it('honors EXDATE and date-only events', () => {
    const feed = ics(`BEGIN:VEVENT
UID:weekly-2
SUMMARY:Open studio
DTSTART:20260101T180000Z
DURATION:PT1H
RRULE:FREQ=WEEKLY;COUNT=2
EXDATE:20260108T180000Z
END:VEVENT
BEGIN:VEVENT
UID:date-only
SUMMARY:All-day neighborhood gathering
DTSTART;VALUE=DATE:20260201
DTEND;VALUE=DATE:20260202
END:VEVENT`);

    const events = parseIcsEvents(feed, {
      now: NOW,
      city: 'Portland',
      region: 'OR',
      timezone: 'America/Los_Angeles',
      horizonDays: 120,
    });

    expect(events.map((event) => event.externalId)).toEqual([
      'weekly-2@2026-01-01T18:00:00.000Z',
      'date-only',
    ]);
    expect(events[1]!.startAt.toISOString()).toBe('2026-02-01T08:00:00.000Z');
    expect(events[1]!.categorySlug).toBe('community');
  });

  it('drops events outside the horizon and malformed events', () => {
    const feed = ics(`BEGIN:VEVENT
UID:past
SUMMARY:Past event
DTSTART:20250101T180000Z
DTEND:20250101T200000Z
END:VEVENT
BEGIN:VEVENT
UID:no-start
SUMMARY:No start
END:VEVENT
BEGIN:VEVENT
UID:far-future
SUMMARY:Far future
DTSTART:20270101T180000Z
DTEND:20270101T200000Z
END:VEVENT`);

    const events = parseIcsEvents(feed, {
      now: NOW,
      city: 'Portland',
      region: 'OR',
      horizonDays: 120,
    });

    expect(events).toHaveLength(0);
  });

  it('strict city mode skips events an aggregate feed carries from elsewhere', () => {
    const feed = ics(`BEGIN:VEVENT
UID:local
SUMMARY:Founders meetup
LOCATION:BHIVE Platinum\\, Indiranagar\\, Bengaluru\\, Karnataka 560008\\, India
DTSTART:20260110T120000Z
DTEND:20260110T140000Z
END:VEVENT
BEGIN:VEVENT
UID:abroad
SUMMARY:Founders meetup - Buenos Aires
LOCATION:Avenida del Libertador 1000\\, Buenos Aires\\, Argentina
DTSTART:20260111T120000Z
DTEND:20260111T140000Z
END:VEVENT
BEGIN:VEVENT
UID:other-city
SUMMARY:Founders meetup - Pune
LOCATION:Baner Road\\, Pune 411045\\, India
DTSTART:20260112T120000Z
DTEND:20260112T140000Z
END:VEVENT
BEGIN:VEVENT
UID:venue-only
SUMMARY:Hack night
LOCATION:The Studio
DTSTART:20260113T120000Z
DTEND:20260113T140000Z
END:VEVENT
BEGIN:VEVENT
UID:link-location
SUMMARY:Webinar on agents
LOCATION:https://example.org/webinar
DTSTART:20260114T120000Z
DTEND:20260114T140000Z
END:VEVENT`);

    const events = parseIcsEvents(feed, {
      now: NOW,
      city: 'Bengaluru',
      region: 'Karnataka',
      timezone: 'Asia/Kolkata',
      horizonDays: 120,
      strictCity: true,
    });

    expect(events.map((event) => event.externalId)).toEqual([
      'local',
      'venue-only',
      'link-location',
    ]);
    expect(events[0]!.venue.city).toBe('Bengaluru');
    expect(events[1]!.venue.city).toBe('Bengaluru');
    expect(events[2]!.venue.name).toBe('Venue to be announced');
  });

  it('without strict city mode a feed keeps every dated event', () => {
    const feed = ics(`BEGIN:VEVENT
UID:abroad
SUMMARY:Founders meetup - Buenos Aires
LOCATION:Buenos Aires\\, Argentina
DTSTART:20260111T120000Z
DTEND:20260111T140000Z
END:VEVENT`);

    const events = parseIcsEvents(feed, {
      now: NOW,
      city: 'Bengaluru',
      region: 'Karnataka',
      horizonDays: 120,
    });

    expect(events).toHaveLength(1);
    expect(events[0]!.venue.city).toBe('Bengaluru');
  });
});

import { icsSourceConfigSchema } from '@/lib/ingest/config';
import { fetchCalendarText } from '@/lib/ingest/http';
import { parseIcsEvents } from '@/lib/ingest/ics';
import { checkFeedUrl, parseAllowedHosts } from '@/lib/ingest/url-safety';
import type { EventConnector } from '@/lib/ingest/types';

export const icsConnector: EventConnector = {
  kind: 'ICS',
  async fetchEvents(rawConfig, context) {
    const config = icsSourceConfigSchema.parse(rawConfig);
    const allowedHosts = parseAllowedHosts(context.env.ICS_ALLOWED_HOSTS);
    const check = checkFeedUrl(config.feedUrl, allowedHosts);
    if (!check.ok) throw new Error(check.reason);

    const text = await fetchCalendarText(check.url.toString(), context);
    return parseIcsEvents(text, {
      now: context.now,
      horizonDays: context.horizonDays,
      timezone: config.timezone,
      city: config.city,
      region: config.region,
      lat: config.lat ?? null,
      lng: config.lng ?? null,
      category: config.category,
      strictCity: config.strictCity,
    });
  },
};

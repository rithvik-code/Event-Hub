import { formatInTimeZone } from 'date-fns-tz';
import { prisma } from '@/lib/db';
import { errorResponse, requireApiPremium, ApiError } from '@/lib/guards';
import { absoluteUrl } from '@/lib/utils';

export const runtime = 'nodejs';

type Params = Promise<{ slug: string }>;

function escapeIcs(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function stamp(date: Date) {
  return formatInTimeZone(date, 'UTC', "yyyyMMdd'T'HHmmss'Z'");
}

function fold(line: string) {
  if (line.length <= 73) return line;
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    parts.push(rest.slice(0, 73));
    rest = rest.slice(73);
  }
  parts.push(rest);
  return parts.join('\r\n ');
}

export async function GET(_request: Request, { params }: { params: Params }) {
  try {
    await requireApiPremium('calendar');
    const { slug } = await params;

    const event = await prisma.event.findFirst({
      where: { slug, isPublished: true },
      include: { venue: true, category: true },
    });
    if (!event) throw new ApiError(404, 'not_found', 'Event not found.');

    const description = `${event.summary}\n\n${event.description}`.slice(0, 1800);
    const location = `${event.venue.name}, ${event.venue.addressLine}, ${event.venue.city}, ${event.venue.region} ${event.venue.postalCode}`;

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Local-Event Hub//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${event.id}@local-event-hub`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(event.startAt)}`,
      `DTEND:${stamp(event.endAt)}`,
      `SUMMARY:${escapeIcs(event.title)}`,
      `DESCRIPTION:${escapeIcs(description)}`,
      `LOCATION:${escapeIcs(location)}`,
      `CATEGORIES:${escapeIcs(event.category.name)}`,
      `URL:${absoluteUrl(`/events/${event.slug}`)}`,
      `STATUS:${event.isVip ? 'PRIVATE' : 'CONFIRMED'}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ];

    const body = lines.map(fold).join('\r\n') + '\r\n';

    return new Response(body, {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${event.slug}.ics"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

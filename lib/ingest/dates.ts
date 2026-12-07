import { fromZonedTime } from 'date-fns-tz';

const DEFAULT_TIMEZONE = 'America/Los_Angeles';

export function safeTimezone(value: string | null | undefined): string {
  if (!value) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
    return value;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/** Parse a provider's separate local date/time fields into a real instant. */
export function parseLocalDateTime(
  date: string | null | undefined,
  time: string | null | undefined,
  timezone: string | null | undefined,
  fallback: Date,
): Date {
  if (!date) return fallback;
  const normalizedTime = time && /^\d{2}:\d{2}/.test(time) ? time.slice(0, 8) : '00:00:00';
  const parsed = fromZonedTime(
    `${date}T${normalizedTime.padEnd(8, ':00')}`,
    safeTimezone(timezone),
  );
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

/** Parse an ISO-like timestamp that may omit the trailing Z. */
export function parseUtcTimestamp(value: string | null | undefined): Date | null {
  if (!value) return null;
  const normalized = /Z$|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function addMilliseconds(date: Date, milliseconds: number): Date {
  return new Date(date.getTime() + milliseconds);
}

export function toIsoSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

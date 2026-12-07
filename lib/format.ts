import { addDays } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';

export const DEFAULT_TIMEZONE = 'America/Los_Angeles';

export function formatEventDate(startAt: Date | string, timezone = DEFAULT_TIMEZONE) {
  return formatInTimeZone(new Date(startAt), timezone, 'EEE, MMM d');
}

export function formatEventDateLong(startAt: Date | string, timezone = DEFAULT_TIMEZONE) {
  return formatInTimeZone(new Date(startAt), timezone, 'EEEE, MMMM d, yyyy');
}

export function formatEventTime(startAt: Date | string, endAt: Date | string, timezone = DEFAULT_TIMEZONE) {
  const start = formatInTimeZone(new Date(startAt), timezone, 'h:mm a');
  const end = formatInTimeZone(new Date(endAt), timezone, 'h:mm a');
  return `${start} – ${end}`;
}

export function formatEventDateTime(startAt: Date | string, timezone = DEFAULT_TIMEZONE) {
  return formatInTimeZone(new Date(startAt), timezone, 'EEE, MMM d · h:mm a');
}

export function formatMonthLabel(year: number, month: number) {
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
    new Date(year, month, 1),
  );
}

/** ISO yyyy-MM-dd for a Date in the event timezone. */
export function dateKey(date: Date | string, timezone = DEFAULT_TIMEZONE) {
  return formatInTimeZone(new Date(date), timezone, 'yyyy-MM-dd');
}

/** "Today", "Tomorrow", or "Sat, 13 Dec" for a date-group header. */
export function dayHeading(date: Date | string, timezone = DEFAULT_TIMEZONE) {
  const key = dateKey(date, timezone);
  const today = dateKey(new Date(), timezone);
  const tomorrow = dateKey(addDays(new Date(), 1), timezone);
  if (key === today) return 'Today';
  if (key === tomorrow) return 'Tomorrow';
  return formatInTimeZone(new Date(date), timezone, 'EEE, MMM d');
}

export function relativeTime(date: Date | string) {
  const diff = new Date(date).getTime() - Date.now();
  const abs = Math.abs(diff);
  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (abs < 60_000) return formatter.format(Math.round(diff / 1000), 'second');
  if (abs < 3_600_000) return formatter.format(Math.round(diff / 60_000), 'minute');
  if (abs < 86_400_000) return formatter.format(Math.round(diff / 3_600_000), 'hour');
  return formatter.format(Math.round(diff / 86_400_000), 'day');
}

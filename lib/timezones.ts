/**
 * Best-effort timezone resolution for a city.
 *
 * Date filters ("today", "tomorrow", "this weekend") have to be evaluated in
 * the viewer's local time, not the server's. We do not store a timezone on
 * venues yet, so this maps the cities we know about and falls back to the
 * app-wide default. Unknown cities still work — they just use the default.
 */

const DEFAULT = 'America/Los_Angeles';

const CITY_TIMEZONES: Record<string, string> = {
  // India
  bengaluru: 'Asia/Kolkata',
  bangalore: 'Asia/Kolkata',
  mumbai: 'Asia/Kolkata',
  'new delhi': 'Asia/Kolkata',
  delhi: 'Asia/Kolkata',
  hyderabad: 'Asia/Kolkata',
  pune: 'Asia/Kolkata',
  chennai: 'Asia/Kolkata',
  kolkata: 'Asia/Kolkata',
  ahmedabad: 'Asia/Kolkata',
  jaipur: 'Asia/Kolkata',
  kochi: 'Asia/Kolkata',
  cochin: 'Asia/Kolkata',
  goa: 'Asia/Kolkata',
  panaji: 'Asia/Kolkata',
  chandigarh: 'Asia/Kolkata',
  lucknow: 'Asia/Kolkata',
  surat: 'Asia/Kolkata',
  indore: 'Asia/Kolkata',
  nagpur: 'Asia/Kolkata',
  coimbatore: 'Asia/Kolkata',
  mysuru: 'Asia/Kolkata',
  mysore: 'Asia/Kolkata',
  mangaluru: 'Asia/Kolkata',
  mangalore: 'Asia/Kolkata',
  thiruvananthapuram: 'Asia/Kolkata',
  bhopal: 'Asia/Kolkata',
  patna: 'Asia/Kolkata',
  vadodara: 'Asia/Kolkata',
  visakhapatnam: 'Asia/Kolkata',
  // US Pacific
  portland: 'America/Los_Angeles',
  seattle: 'America/Los_Angeles',
  'san francisco': 'America/Los_Angeles',
  'los angeles': 'America/Los_Angeles',
  'san diego': 'America/Los_Angeles',
  'san jose': 'America/Los_Angeles',
  sacramento: 'America/Los_Angeles',
  'las vegas': 'America/Los_Angeles',
  vancouver: 'America/Vancouver',
  // US Eastern
  'new york': 'America/New_York',
  boston: 'America/New_York',
  washington: 'America/New_York',
  miami: 'America/New_York',
  atlanta: 'America/New_York',
  toronto: 'America/Toronto',
  montreal: 'America/Toronto',
  // US Central / Mountain
  chicago: 'America/Chicago',
  austin: 'America/Chicago',
  dallas: 'America/Chicago',
  houston: 'America/Chicago',
  denver: 'America/Denver',
  phoenix: 'America/Phoenix',
  // Rest of world
  london: 'Europe/London',
  dublin: 'Europe/Dublin',
  paris: 'Europe/Paris',
  berlin: 'Europe/Berlin',
  amsterdam: 'Europe/Amsterdam',
  madrid: 'Europe/Madrid',
  rome: 'Europe/Rome',
  lisbon: 'Europe/Lisbon',
  dubai: 'Asia/Dubai',
  singapore: 'Asia/Singapore',
  tokyo: 'Asia/Tokyo',
  sydney: 'Australia/Sydney',
  melbourne: 'Australia/Melbourne',
};

/** IANA timezone for a city, falling back to the app default. */
export function timezoneForCity(city?: string | null): string {
  const key = city?.trim().toLowerCase();
  if (!key) return DEFAULT;
  return CITY_TIMEZONES[key] ?? DEFAULT;
}

export { DEFAULT as DEFAULT_FILTER_TIMEZONE };

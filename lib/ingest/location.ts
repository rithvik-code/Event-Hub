/**
 * City matching for public calendar feeds.
 *
 * Aggregated city feeds often mix in events a local organizer runs elsewhere
 * ("Founders Meetup - Buenos Aires" inside a Bengaluru calendar). When a source
 * opts into `strictCity`, an event is kept only when its LOCATION names the
 * configured city, or names no city we can place at all. Locations that clearly
 * belong to another city or country are dropped rather than mislabelled.
 */

type CityEntry = { city: string; region: string; aliases: string[] };

/** Indian cities we can recognise inside a free-text venue address. */
const INDIAN_CITIES: CityEntry[] = [
  { city: 'Bengaluru', region: 'Karnataka', aliases: ['bengaluru', 'bangalore', 'blr'] },
  { city: 'Mumbai', region: 'Maharashtra', aliases: ['mumbai', 'bombay', 'navi mumbai'] },
  { city: 'New Delhi', region: 'Delhi', aliases: ['new delhi', 'delhi', 'ncr'] },
  { city: 'Gurugram', region: 'Haryana', aliases: ['gurugram', 'gurgaon'] },
  { city: 'Noida', region: 'Uttar Pradesh', aliases: ['noida', 'greater noida'] },
  { city: 'Hyderabad', region: 'Telangana', aliases: ['hyderabad', 'secunderabad'] },
  { city: 'Pune', region: 'Maharashtra', aliases: ['pune', 'pimpri'] },
  { city: 'Chennai', region: 'Tamil Nadu', aliases: ['chennai', 'madras'] },
  { city: 'Kolkata', region: 'West Bengal', aliases: ['kolkata', 'calcutta'] },
  { city: 'Ahmedabad', region: 'Gujarat', aliases: ['ahmedabad'] },
  { city: 'Jaipur', region: 'Rajasthan', aliases: ['jaipur'] },
  { city: 'Kochi', region: 'Kerala', aliases: ['kochi', 'cochin', 'ernakulam'] },
  { city: 'Thiruvananthapuram', region: 'Kerala', aliases: ['thiruvananthapuram', 'trivandrum'] },
  { city: 'Kozhikode', region: 'Kerala', aliases: ['kozhikode', 'calicut'] },
  { city: 'Thrissur', region: 'Kerala', aliases: ['thrissur'] },
  { city: 'Coimbatore', region: 'Tamil Nadu', aliases: ['coimbatore'] },
  { city: 'Madurai', region: 'Tamil Nadu', aliases: ['madurai'] },
  { city: 'Tiruchirappalli', region: 'Tamil Nadu', aliases: ['tiruchirappalli', 'trichy'] },
  { city: 'Chandigarh', region: 'Chandigarh', aliases: ['chandigarh', 'mohali', 'panchkula'] },
  { city: 'Patiala', region: 'Punjab', aliases: ['patiala'] },
  { city: 'Ludhiana', region: 'Punjab', aliases: ['ludhiana'] },
  { city: 'Jalandhar', region: 'Punjab', aliases: ['jalandhar'] },
  { city: 'Amritsar', region: 'Punjab', aliases: ['amritsar'] },
  { city: 'Indore', region: 'Madhya Pradesh', aliases: ['indore'] },
  { city: 'Bhopal', region: 'Madhya Pradesh', aliases: ['bhopal'] },
  { city: 'Gwalior', region: 'Madhya Pradesh', aliases: ['gwalior'] },
  { city: 'Jabalpur', region: 'Madhya Pradesh', aliases: ['jabalpur'] },
  { city: 'Lucknow', region: 'Uttar Pradesh', aliases: ['lucknow'] },
  { city: 'Kanpur', region: 'Uttar Pradesh', aliases: ['kanpur'] },
  { city: 'Varanasi', region: 'Uttar Pradesh', aliases: ['varanasi', 'banaras', 'benares'] },
  { city: 'Agra', region: 'Uttar Pradesh', aliases: ['agra'] },
  { city: 'Nagpur', region: 'Maharashtra', aliases: ['nagpur'] },
  { city: 'Nashik', region: 'Maharashtra', aliases: ['nashik', 'nasik'] },
  { city: 'Aurangabad', region: 'Maharashtra', aliases: ['aurangabad'] },
  { city: 'Kolhapur', region: 'Maharashtra', aliases: ['kolhapur'] },
  { city: 'Goa', region: 'Goa', aliases: ['goa', 'panaji', 'panjim'] },
  { city: 'Mysuru', region: 'Karnataka', aliases: ['mysuru', 'mysore'] },
  { city: 'Mangaluru', region: 'Karnataka', aliases: ['mangaluru', 'mangalore'] },
  { city: 'Hubballi', region: 'Karnataka', aliases: ['hubballi', 'hubli', 'dharwad'] },
  { city: 'Visakhapatnam', region: 'Andhra Pradesh', aliases: ['visakhapatnam', 'vizag'] },
  { city: 'Vijayawada', region: 'Andhra Pradesh', aliases: ['vijayawada'] },
  { city: 'Guntur', region: 'Andhra Pradesh', aliases: ['guntur'] },
  { city: 'Warangal', region: 'Telangana', aliases: ['warangal'] },
  { city: 'Bhubaneswar', region: 'Odisha', aliases: ['bhubaneswar', 'bhubaneshwar'] },
  { city: 'Rourkela', region: 'Odisha', aliases: ['rourkela'] },
  { city: 'Raipur', region: 'Chhattisgarh', aliases: ['raipur'] },
  { city: 'Bilaspur', region: 'Chhattisgarh', aliases: ['bilaspur'] },
  { city: 'Ranchi', region: 'Jharkhand', aliases: ['ranchi'] },
  { city: 'Patna', region: 'Bihar', aliases: ['patna'] },
  { city: 'Guwahati', region: 'Assam', aliases: ['guwahati'] },
  { city: 'Siliguri', region: 'West Bengal', aliases: ['siliguri'] },
  { city: 'Bidhannagar', region: 'West Bengal', aliases: ['bidhannagar', 'salt lake'] },
  { city: 'Kalyani', region: 'West Bengal', aliases: ['kalyani'] },
  { city: 'Dehradun', region: 'Uttarakhand', aliases: ['dehradun'] },
  { city: 'Jodhpur', region: 'Rajasthan', aliases: ['jodhpur'] },
  { city: 'Udaipur', region: 'Rajasthan', aliases: ['udaipur'] },
  { city: 'Kota', region: 'Rajasthan', aliases: ['kota'] },
  { city: 'Surat', region: 'Gujarat', aliases: ['surat'] },
  { city: 'Vadodara', region: 'Gujarat', aliases: ['vadodara', 'baroda'] },
];

/** Countries that make a location "somewhere else" for an India-first source. */
const FOREIGN_MARKERS = [
  'usa',
  'u.s.a',
  'united states',
  'america',
  'canada',
  'mexico',
  'brazil',
  'argentina',
  'chile',
  'colombia',
  'peru',
  'uk',
  'united kingdom',
  'england',
  'scotland',
  'ireland',
  'france',
  'germany',
  'spain',
  'portugal',
  'italy',
  'netherlands',
  'belgium',
  'switzerland',
  'austria',
  'poland',
  'czech',
  'denmark',
  'sweden',
  'norway',
  'finland',
  'greece',
  'turkey',
  'israel',
  'uae',
  'united arab emirates',
  'saudi',
  'qatar',
  'singapore',
  'malaysia',
  'thailand',
  'vietnam',
  'indonesia',
  'philippines',
  'japan',
  'south korea',
  'china',
  'hong kong',
  'taiwan',
  'australia',
  'new zealand',
  'south africa',
  'nigeria',
  'kenya',
  'egypt',
  'ghana',
];

/** Cities abroad that show up in titles and addresses of Indian-run calendars. */
const FOREIGN_CITIES = [
  'london',
  'manchester',
  'sydney',
  'melbourne',
  'brisbane',
  'perth',
  'auckland',
  'new york',
  'san francisco',
  'los angeles',
  'seattle',
  'boston',
  'chicago',
  'austin',
  'miami',
  'denver',
  'toronto',
  'vancouver',
  'montreal',
  'berlin',
  'munich',
  'hamburg',
  'frankfurt',
  'paris',
  'lyon',
  'amsterdam',
  'rotterdam',
  'brussels',
  'barcelona',
  'madrid',
  'lisbon',
  'milan',
  'rome',
  'zurich',
  'geneva',
  'vienna',
  'prague',
  'warsaw',
  'stockholm',
  'oslo',
  'copenhagen',
  'helsinki',
  'dublin',
  'belgrade',
  'dubai',
  'abu dhabi',
  'sharjah',
  'istanbul',
  'tel aviv',
  'seoul',
  'taipei',
  'hong kong',
  'kuala lumpur',
  'jakarta',
  'manila',
  'ho chi minh',
  'sao paulo',
  'buenos aires',
  'mexico city',
  'bogota',
  'cape town',
  'nairobi',
  'lagos',
  'cairo',
  'riyadh',
  'doha',
  'manama',
  'kuwait city',
];

function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsTerm(haystack: string, term: string): boolean {
  const pattern = new RegExp(`(^| )${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`);
  return pattern.test(haystack);
}

export type ParsedLocation = {
  /** Canonical city name when the address names one we know. */
  city: string;
  region: string;
  country: 'IN' | 'OTHER' | 'UNKNOWN';
};

/** True when the value is a link pasted into LOCATION instead of an address. */
export function isUrlLocation(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

export function parseLocation(raw: string): ParsedLocation | null {
  const value = raw.trim();
  if (!value || isUrlLocation(value)) return null;

  const text = normalise(value);

  // A foreign country or city wins over an Indian city name that happens to
  // collide with one (Salt Lake City is not Salt Lake, Kolkata).
  if (
    FOREIGN_MARKERS.some((marker) => containsTerm(text, marker)) ||
    FOREIGN_CITIES.some((city) => containsTerm(text, city))
  ) {
    return { city: '', region: '', country: 'OTHER' };
  }

  let best: { entry: CityEntry; aliasLength: number } | null = null;
  for (const entry of INDIAN_CITIES) {
    for (const alias of entry.aliases) {
      if (!containsTerm(text, alias)) continue;
      if (!best || alias.length > best.aliasLength) best = { entry, aliasLength: alias.length };
    }
  }
  if (best) return { city: best.entry.city, region: best.entry.region, country: 'IN' };

  if (containsTerm(text, 'india')) return { city: '', region: '', country: 'IN' };

  return { city: '', region: '', country: 'UNKNOWN' };
}

/** Compare two city names, honouring common aliases (Bengaluru = Bangalore). */
export function sameCity(a: string, b: string): boolean {
  const left = normalise(a);
  const right = normalise(b);
  if (!left || !right) return false;
  if (left === right) return true;

  const canonical = (value: string) => {
    for (const entry of INDIAN_CITIES) {
      if (entry.aliases.some((alias) => alias === value)) return entry.city.toLowerCase();
    }
    return value;
  };
  return canonical(left) === canonical(right);
}

/**
 * Approximate coordinates for Indian cities that appear in public event feeds.
 *
 * Sources rarely include a venue address for community events, so a feed's
 * city is often the only place signal available. These city-level points keep
 * such events usable in "near me" searches instead of leaving them unranked.
 */

type Point = { lat: number; lng: number };

const CITY_POINTS: Record<string, Point> = {
  agra: { lat: 27.1767, lng: 78.0081 },
  ahmedabad: { lat: 23.0225, lng: 72.5714 },
  amritsar: { lat: 31.634, lng: 74.8723 },
  aurangabad: { lat: 19.8762, lng: 75.3433 },
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bhopal: { lat: 23.2599, lng: 77.4126 },
  bhubaneswar: { lat: 20.2961, lng: 85.8245 },
  bidhannagar: { lat: 22.5867, lng: 88.4171 },
  bilaspur: { lat: 22.0797, lng: 82.1409 },
  chandigarh: { lat: 30.7333, lng: 76.7794 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  coimbatore: { lat: 11.0168, lng: 76.9558 },
  dehradun: { lat: 30.3165, lng: 78.0322 },
  ernakulam: { lat: 9.9816, lng: 76.2999 },
  goa: { lat: 15.2993, lng: 74.124 },
  guntur: { lat: 16.3067, lng: 80.4365 },
  gurugram: { lat: 28.4595, lng: 77.0266 },
  guwahati: { lat: 26.1445, lng: 91.7362 },
  gwalior: { lat: 26.2183, lng: 78.1828 },
  hamirpur: { lat: 31.6839, lng: 76.5224 },
  hubballi: { lat: 15.3647, lng: 75.124 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  indore: { lat: 22.7196, lng: 75.8577 },
  jabalpur: { lat: 23.1815, lng: 79.9864 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  jalandhar: { lat: 31.326, lng: 75.5762 },
  jodhpur: { lat: 26.2389, lng: 73.0243 },
  kalyani: { lat: 22.9751, lng: 88.4345 },
  kanpur: { lat: 26.4499, lng: 80.3319 },
  kochi: { lat: 9.9312, lng: 76.2673 },
  kolhapur: { lat: 16.705, lng: 74.2433 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  'kothri kalan': { lat: 23.25, lng: 77.43 },
  kota: { lat: 25.2138, lng: 75.8648 },
  'ksr kalvi nagar': { lat: 11.38, lng: 77.89 },
  kozhikode: { lat: 11.2588, lng: 75.7804 },
  lucknow: { lat: 26.8467, lng: 80.9462 },
  ludhiana: { lat: 30.901, lng: 75.8573 },
  madurai: { lat: 9.9252, lng: 78.1198 },
  mangaluru: { lat: 12.9141, lng: 74.856 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  myladi: { lat: 11.28, lng: 76.25 },
  mysuru: { lat: 12.2958, lng: 76.6394 },
  nagpur: { lat: 21.1458, lng: 79.0882 },
  nashik: { lat: 19.9975, lng: 73.7898 },
  'new delhi': { lat: 28.6139, lng: 77.209 },
  noida: { lat: 28.5355, lng: 77.391 },
  patiala: { lat: 30.3398, lng: 76.3869 },
  patna: { lat: 25.5941, lng: 85.1376 },
  pune: { lat: 18.5204, lng: 73.8567 },
  raipur: { lat: 21.2514, lng: 81.6296 },
  rajpura: { lat: 30.4842, lng: 76.5945 },
  ranchi: { lat: 23.3441, lng: 85.3096 },
  rourkela: { lat: 22.2604, lng: 84.8536 },
  siliguri: { lat: 26.7271, lng: 88.3953 },
  surat: { lat: 21.1702, lng: 72.8311 },
  thiruvananthapuram: { lat: 8.5241, lng: 76.9366 },
  thrissur: { lat: 10.5276, lng: 76.2144 },
  tiruchirappalli: { lat: 10.7905, lng: 78.7047 },
  udaipur: { lat: 24.5854, lng: 73.7125 },
  vadodara: { lat: 22.3072, lng: 73.1812 },
  varanasi: { lat: 25.3176, lng: 82.9739 },
  vidisha: { lat: 23.5251, lng: 77.8081 },
  vijayawada: { lat: 16.5062, lng: 80.648 },
  visakhapatnam: { lat: 17.6868, lng: 83.2185 },
  warangal: { lat: 17.9689, lng: 79.5941 },
};

/** Common alternate spellings and campus towns mapped to their nearest city. */
const ALIASES: Record<string, string> = {
  bangalore: 'bengaluru',
  blr: 'bengaluru',
  bombay: 'mumbai',
  calcutta: 'kolkata',
  calicut: 'kozhikode',
  cochin: 'kochi',
  delhi: 'new delhi',
  gurgaon: 'gurugram',
  hubli: 'hubballi',
  madras: 'chennai',
  mysore: 'mysuru',
  nasik: 'nashik',
  panaji: 'goa',
  panjim: 'goa',
  trichy: 'tiruchirappalli',
  trivandrum: 'thiruvananthapuram',
  vizag: 'visakhapatnam',
};

function key(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function coordinatesForCity(city: string | null | undefined): Point | null {
  if (!city) return null;
  const normalised = key(city);
  if (!normalised) return null;

  const direct = CITY_POINTS[normalised];
  if (direct) return direct;

  const alias = ALIASES[normalised];
  if (alias && CITY_POINTS[alias]) return CITY_POINTS[alias];

  return null;
}

const REGION_ALIASES: Record<string, string> = {
  keralam: 'Kerala',
  karnatak: 'Karnataka',
  orissa: 'Odisha',
  pondicherry: 'Puducherry',
  uttaranchal: 'Uttarakhand',
};

/** Normalise a state name a feed supplies in a non-standard spelling. */
export function normalizeRegion(region: string | null | undefined): string {
  const value = (region ?? '').trim();
  if (!value) return '';
  return REGION_ALIASES[value.toLowerCase()] ?? value;
}

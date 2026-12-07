/**
 * Additive demo seed: more cities and the full category set.
 *
 * Unlike prisma/seed.ts this script never deletes anything. It upserts
 * categories, venues, and events by slug/name, so it is safe to run against a
 * database that already has real accounts, payments, and saved events.
 *
 * Run with: npm run db:seed:cities
 */
import { PrismaClient } from '@prisma/client';
import { addDays, format } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';

const prisma = new PrismaClient();
const IST = 'Asia/Kolkata';

const IMG = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1600&q=80`;

const categories = [
  { name: 'Music', slug: 'music', color: '#8b5cf6' },
  { name: 'Tech', slug: 'tech', color: '#2563eb' },
  { name: 'Wellness', slug: 'wellness', color: '#10b981' },
  { name: 'Food', slug: 'food', color: '#f97316' },
  { name: 'Arts', slug: 'arts', color: '#ec4899' },
  { name: 'Community', slug: 'community', color: '#0d9488' },
  { name: 'Concerts', slug: 'concerts', color: '#8b5cf6' },
  { name: 'Comedy', slug: 'comedy', color: '#f59e0b' },
  { name: 'Theatre', slug: 'theatre', color: '#a855f7' },
  { name: 'Film', slug: 'film', color: '#0ea5e9' },
  { name: 'Hackathons', slug: 'hackathons', color: '#2563eb' },
  { name: 'Workshops', slug: 'workshops', color: '#14b8a6' },
  { name: 'Sports', slug: 'sports', color: '#22c55e' },
  { name: 'Nightlife', slug: 'nightlife', color: '#6366f1' },
  { name: 'Kids', slug: 'kids', color: '#f472b6' },
  { name: 'Networking', slug: 'networking', color: '#0d9488' },
];

type SeedVenue = {
  key: string;
  name: string;
  addressLine: string;
  city: string;
  region: string;
  postalCode: string;
  lat: number;
  lng: number;
};

const venues: SeedVenue[] = [
  // Bengaluru
  { key: 'BLR1', name: 'Phoenix Marketcity, Whitefield', addressLine: 'Whitefield Main Rd', city: 'Bengaluru', region: 'KA', postalCode: '560066', lat: 12.9959, lng: 77.6971 },
  { key: 'BLR2', name: 'Church Street Social', addressLine: '46/1 Church St', city: 'Bengaluru', region: 'KA', postalCode: '560001', lat: 12.9748, lng: 77.6035 },
  { key: 'BLR3', name: 'KTPO Convention Centre', addressLine: 'Export Promotion Industrial Park, Whitefield', city: 'Bengaluru', region: 'KA', postalCode: '560066', lat: 12.9897, lng: 77.7365 },
  { key: 'BLR4', name: 'Cubbon Park', addressLine: 'Kasturba Rd', city: 'Bengaluru', region: 'KA', postalCode: '560001', lat: 12.9763, lng: 77.5929 },
  { key: 'BLR5', name: 'Clay Collective, Indiranagar', addressLine: '100 Feet Rd, Indiranagar', city: 'Bengaluru', region: 'KA', postalCode: '560038', lat: 12.9719, lng: 77.6412 },
  // Mumbai
  { key: 'MUM1', name: 'NCPA, Nariman Point', addressLine: 'NCPA Marg, Nariman Point', city: 'Mumbai', region: 'MH', postalCode: '400021', lat: 18.9256, lng: 72.824 },
  { key: 'MUM2', name: 'Jio World Garden, BKC', addressLine: 'Bandra Kurla Complex', city: 'Mumbai', region: 'MH', postalCode: '400051', lat: 19.0606, lng: 72.8676 },
  { key: 'MUM3', name: 'The Habitat, Khar', addressLine: 'Linking Rd, Khar West', city: 'Mumbai', region: 'MH', postalCode: '400052', lat: 19.0728, lng: 72.8385 },
  { key: 'MUM4', name: 'Bandra Fort', addressLine: 'Byramji Jeejeebhoy Rd, Bandra West', city: 'Mumbai', region: 'MH', postalCode: '400050', lat: 19.0435, lng: 72.8194 },
  { key: 'MUM5', name: 'Mohammed Ali Road', addressLine: 'Mohammed Ali Rd, Mandvi', city: 'Mumbai', region: 'MH', postalCode: '400003', lat: 18.9519, lng: 72.8365 },
  // Delhi
  { key: 'DEL1', name: 'India Habitat Centre', addressLine: 'Lodhi Rd', city: 'New Delhi', region: 'DL', postalCode: '110003', lat: 28.5915, lng: 77.2267 },
  { key: 'DEL2', name: 'Siri Fort Auditorium', addressLine: 'August Kranti Marg', city: 'New Delhi', region: 'DL', postalCode: '110049', lat: 28.5636, lng: 77.218 },
  { key: 'DEL3', name: 'Hauz Khas Village', addressLine: 'Hauz Khas', city: 'New Delhi', region: 'DL', postalCode: '110016', lat: 28.5535, lng: 77.194 },
  { key: 'DEL4', name: 'NSIC Grounds, Okhla', addressLine: 'Okhla Industrial Estate', city: 'New Delhi', region: 'DL', postalCode: '110020', lat: 28.5367, lng: 77.274 },
  // Hyderabad
  { key: 'HYD1', name: 'HITEX Exhibition Centre', addressLine: 'Izzat Nagar, Kothaguda', city: 'Hyderabad', region: 'TS', postalCode: '500084', lat: 17.455, lng: 78.371 },
  { key: 'HYD2', name: 'Jubilee Hills Auditorium', addressLine: 'Road No. 36, Jubilee Hills', city: 'Hyderabad', region: 'TS', postalCode: '500033', lat: 17.4239, lng: 78.411 },
  { key: 'HYD3', name: 'Necklace Road', addressLine: 'Hussain Sagar', city: 'Hyderabad', region: 'TS', postalCode: '500063', lat: 17.423, lng: 78.471 },
  // Pune
  { key: 'PUN1', name: 'Shaniwar Wada', addressLine: 'Shaniwar Peth', city: 'Pune', region: 'MH', postalCode: '411030', lat: 18.5195, lng: 73.8553 },
  { key: 'PUN2', name: 'Phoenix Marketcity, Viman Nagar', addressLine: 'Viman Nagar', city: 'Pune', region: 'MH', postalCode: '411014', lat: 18.5626, lng: 73.9169 },
  { key: 'PUN3', name: 'High Spirits, Koregaon Park', addressLine: 'Ganga Darshan, Koregaon Park', city: 'Pune', region: 'MH', postalCode: '411001', lat: 18.5362, lng: 73.8939 },
  // Chennai
  { key: 'CHE1', name: 'Music Academy, TTK Road', addressLine: 'New No. 168, TTK Rd', city: 'Chennai', region: 'TN', postalCode: '600014', lat: 13.0339, lng: 80.2552 },
  { key: 'CHE2', name: 'IIT Madras Research Park', addressLine: 'Kanagam Rd, Taramani', city: 'Chennai', region: 'TN', postalCode: '600113', lat: 12.9916, lng: 80.2417 },
  { key: 'CHE3', name: 'Marina Beach', addressLine: 'Marina Beach Rd', city: 'Chennai', region: 'TN', postalCode: '600001', lat: 13.0499, lng: 80.2824 },
];

type SeedEvent = {
  title: string;
  summary: string;
  description: string;
  category: string;
  venue: string;
  day: number;
  hour: number;
  minute?: number;
  durationMinutes: number;
  capacity?: number;
  isVip?: boolean;
  image: string;
};

const events: SeedEvent[] = [
  // ── Bengaluru ────────────────────────────────────────────────────────────
  {
    title: 'Bengaluru Indie Night: The Whitefield Sessions',
    summary: 'Three homegrown bands, one rooftop, and a full night of indie rock and synth-pop.',
    description:
      'A rooftop showcase for Bengaluru’s independent music scene. Three bands play back-to-back sets with a short artist Q&A between acts. Food trucks and a bar stay open all evening.\n\nDoors at 7:00 PM. This event regularly sells out, so arrive early.',
    category: 'concerts',
    venue: 'BLR1',
    day: 2,
    hour: 20,
    durationMinutes: 240,
    capacity: 300,
    image: IMG('photo-1493225457124-a3eb161ffa5f'),
  },
  {
    title: 'Stand-up Saturday: Open Mic to Headliner',
    summary: 'Six new comics open the night, then a touring headliner closes with a 40-minute set.',
    description:
      'A proper comedy night: sign-up open mic first, then a featured headliner. The bar serves snacks and drinks throughout, and the room is set up cabaret-style.\n\nSeating is first-come. Strictly 18+.',
    category: 'comedy',
    venue: 'BLR2',
    day: 3,
    hour: 19,
    minute: 30,
    durationMinutes: 150,
    capacity: 120,
    image: IMG('photo-1516280440614-37939bbacd81'),
  },
  {
    title: 'AI Builders Hackathon: 12-Hour Sprint',
    summary: 'Ship a working AI product in one day. Mentors, APIs, meals, and demo night included.',
    description:
      'A single-day hackathon for builders of every level. Come with a team or join one on the spot. We provide API credits, mentors, power strips, and three meals. The day ends with five-minute demos and audience voting.\n\nBring a laptop and charger. Beginner-friendly workshops run in the morning.',
    category: 'hackathons',
    venue: 'BLR3',
    day: 6,
    hour: 9,
    durationMinutes: 720,
    capacity: 200,
    image: IMG('photo-1504384308090-c894fdcc538d'),
  },
  {
    title: 'Cubbon Park Morning Yoga',
    summary: 'A gentle all-levels flow under the trees, followed by filter coffee.',
    description:
      'Start the day with a 45-minute outdoor practice on the lawn. Mats are available on a first-come basis. The session ends with breathing work and a short walk to a nearby coffee counter.\n\nRain moves the session to the nearby community hall.',
    category: 'wellness',
    venue: 'BLR4',
    day: 1,
    hour: 6,
    minute: 30,
    durationMinutes: 75,
    image: IMG('photo-1544367567-0f2fcb009e0b'),
  },
  {
    title: 'Filter Coffee & Founders: Product Meetup',
    summary: 'A small roundtable for product people shipping in Bengaluru. No pitches, just problems.',
    description:
      'An off-the-record meetup for product managers, designers, and founders. Everyone brings one problem they are stuck on; the room helps. Breakfast and filter coffee are on us.\n\nLimited to 40 people so the conversation stays useful.',
    category: 'networking',
    venue: 'BLR2',
    day: 5,
    hour: 10,
    durationMinutes: 120,
    capacity: 40,
    image: IMG('photo-1556761175-b413da4baf72'),
  },
  {
    title: 'Pottery Wheel Weekend',
    summary: 'Learn centering and pulling on the wheel in a small studio group.',
    description:
      'A three-hour introduction to wheel throwing. All clay, tools, firing, and glaze are included. Pieces are ready for pickup two weeks later.\n\nWear clothes that can get muddy. Class size is capped at 12.',
    category: 'workshops',
    venue: 'BLR5',
    day: 8,
    hour: 11,
    durationMinutes: 180,
    capacity: 12,
    image: IMG('photo-1565193566173-7a0ee3dbe261'),
  },
  {
    title: 'Rangoli & Street Art Walk',
    summary: 'A guided walk through the neighbourhood’s murals, rangoli, and independent studios.',
    description:
      'A local artist leads a two-hour walk through alleys and studio courtyards. We stop at six murals and finish with a hands-on rangoli demonstration.\n\nComfortable shoes recommended. The walk is free and family-friendly.',
    category: 'arts',
    venue: 'BLR4',
    day: 9,
    hour: 16,
    durationMinutes: 120,
    image: IMG('photo-1531058020387-3be344556be6'),
  },
  {
    title: 'Bengaluru FC Watch Party',
    summary: 'A big screen, a loud room, and chai for the away game.',
    description:
      'Join fellow fans for the away fixture on the big screen. The kitchen runs a match-day menu and the bar stays open until the final whistle.\n\nFree entry. Come early for a seat with a view.',
    category: 'sports',
    venue: 'BLR2',
    day: 4,
    hour: 19,
    durationMinutes: 150,
    image: IMG('photo-1552674605-db6ffd4facb5'),
  },

  // ── Mumbai ───────────────────────────────────────────────────────────────
  {
    title: 'Bollywood Brass Live at NCPA',
    summary: 'A 20-piece brass band reworks classic film songs with a jazz section.',
    description:
      'A one-night-only performance that takes Bollywood standards through a brass-and-jazz lens. Two sets with an interval. The foyer bar opens an hour before the show.\n\nAssigned seating. Latecomers are seated at the interval.',
    category: 'concerts',
    venue: 'MUM1',
    day: 3,
    hour: 19,
    durationMinutes: 150,
    capacity: 500,
    image: IMG('photo-1511192336575-5a79af67a629'),
  },
  {
    title: 'Comedy Store Late Night',
    summary: 'Four comics, one late show, and zero filter.',
    description:
      'The late show is looser, faster, and more experimental. Four comics work out new material with the crowd. The bar stays open until the last set.\n\nStrictly 18+. Doors close when the show starts.',
    category: 'comedy',
    venue: 'MUM3',
    day: 5,
    hour: 21,
    durationMinutes: 120,
    capacity: 90,
    image: IMG('photo-1516280440614-37939bbacd81'),
  },
  {
    title: 'Startup Pitch Night: Mumbai Edition',
    summary: 'Eight early-stage teams pitch to a room of operators and angels.',
    description:
      'A fast, friendly pitch night. Each team gets five minutes and five minutes of questions. The audience votes for the people’s choice award, and the bar stays open for networking afterwards.\n\nFree to attend with registration.',
    category: 'networking',
    venue: 'MUM2',
    day: 7,
    hour: 18,
    minute: 30,
    durationMinutes: 180,
    capacity: 220,
    image: IMG('photo-1540575467063-178a50c2df87'),
  },
  {
    title: 'Bandra Fort Sunset Theatre',
    summary: 'A short open-air play about the city, timed to the sunset.',
    description:
      'A 70-minute original play staged against the sea wall. The story follows three neighbours across one monsoon. Bring a light jacket and something to sit on.\n\nWeather-dependent; updates are posted on the event page.',
    category: 'theatre',
    venue: 'MUM4',
    day: 10,
    hour: 17,
    minute: 30,
    durationMinutes: 90,
    capacity: 150,
    image: IMG('photo-1507924538820-ede94a04019d'),
  },
  {
    title: 'Street Food Crawl: Mohammed Ali Road',
    summary: 'Six stops, small plates, and the stories behind the recipes.',
    description:
      'A guided evening crawl through one of the city’s busiest food streets. We visit six stalls for small plates, ending with dessert. Vegetarian options are available at every stop.\n\nPrice includes all tastings. Bring water and comfortable shoes.',
    category: 'food',
    venue: 'MUM5',
    day: 6,
    hour: 17,
    durationMinutes: 180,
    capacity: 24,
    image: IMG('photo-1488459716781-31db52582fe9'),
  },
  {
    title: 'Salsa Under the Stars',
    summary: 'A beginner salsa class followed by open dancing with a live band.',
    description:
      'No partner needed — we rotate in class. The first hour covers the basics, then the floor opens for social dancing with a live Latin band.\n\nComfortable shoes and a water bottle are all you need.',
    category: 'nightlife',
    venue: 'MUM3',
    day: 12,
    hour: 20,
    durationMinutes: 210,
    image: IMG('photo-1508700115892-45ecd05ae2ad'),
  },
  {
    title: 'Independent Marathi Shorts',
    summary: 'Five short films from emerging directors, followed by a Q&A.',
    description:
      'A curated programme of five short films covering documentary, animation, and fiction. Each screening is followed by a conversation with the director. The evening closes with chai in the foyer.\n\nSeating is limited and unreserved.',
    category: 'film',
    venue: 'MUM1',
    day: 14,
    hour: 18,
    durationMinutes: 150,
    capacity: 180,
    image: IMG('photo-1489599849927-2ee91cede3ba'),
  },

  // ── Delhi ────────────────────────────────────────────────────────────────
  {
    title: 'Delhi Comedy Club: Fresh Faces',
    summary: 'Ten new comics, five minutes each, one very supportive room.',
    description:
      'A showcase for comics in their first year. Ten performers, five minutes each, and a host who keeps the energy up. The bar serves snacks and drinks throughout.\n\nStrictly 18+. Seating is first-come.',
    category: 'comedy',
    venue: 'DEL1',
    day: 2,
    hour: 20,
    durationMinutes: 120,
    capacity: 140,
    image: IMG('photo-1516280440614-37939bbacd81'),
  },
  {
    title: 'Hack the Capital: 24-Hour Hackathon',
    summary: 'A full-day-and-night build sprint for civic tech, climate, and public data.',
    description:
      'Teams of up to four build tools around civic problems. We provide datasets, mentors, meals, and a quiet room for naps. Judging happens the next morning with cash prizes for the top three teams.\n\nBring a laptop, charger, and a sleeping bag if you plan to stay over.',
    category: 'hackathons',
    venue: 'DEL4',
    day: 9,
    hour: 9,
    durationMinutes: 1440,
    capacity: 300,
    image: IMG('photo-1516321318423-f06f85e504b3'),
  },
  {
    title: 'Qawwali Night at Hauz Khas',
    summary: 'Two qawwali ensembles, an open courtyard, and a late finish.',
    description:
      'An evening of traditional qawwali in an open courtyard. Two ensembles perform with a short break for chai. Seating is on the ground with some chairs available.\n\nFree entry. Bring a shawl for the later hours.',
    category: 'concerts',
    venue: 'DEL3',
    day: 11,
    hour: 18,
    minute: 30,
    durationMinutes: 210,
    image: IMG('photo-1511192336575-5a79af67a629'),
  },
  {
    title: 'Shakespeare in the Park',
    summary: 'A 90-minute outdoor production with a modern Delhi twist.',
    description:
      'A trimmed, fast-paced production staged in the park. The company sets the play in present-day Delhi, with live percussion and a cast of eight. Bring a blanket or a folding chair.\n\nFree entry; donations support the company.',
    category: 'theatre',
    venue: 'DEL2',
    day: 6,
    hour: 17,
    durationMinutes: 100,
    image: IMG('photo-1507924538820-ede94a04019d'),
  },
  {
    title: 'Delhi Half Marathon Training Run',
    summary: 'A supported 12K training run with water stops and pacers.',
    description:
      'A no-drop training run for the upcoming half marathon. Pacers lead three pace groups, and volunteers staff two water stops. The run ends with stretching and breakfast.\n\nFree, but please register so we can plan water and food.',
    category: 'sports',
    venue: 'DEL3',
    day: 1,
    hour: 6,
    durationMinutes: 120,
    image: IMG('photo-1552674605-db6ffd4facb5'),
  },
  {
    title: 'Mughlai Food Walk',
    summary: 'A guided tasting through Old Delhi’s lanes, from kebabs to kulfi.',
    description:
      'A three-hour walk with six tasting stops. We cover the history behind the dishes and the families who have made them for generations. Vegetarian substitutions are available.\n\nPrice includes all tastings. Wear comfortable shoes.',
    category: 'food',
    venue: 'DEL3',
    day: 8,
    hour: 16,
    minute: 30,
    durationMinutes: 180,
    capacity: 20,
    image: IMG('photo-1414235077428-338989a2e8c0'),
  },
  {
    title: 'Product & Chai: Delhi Meetup',
    summary: 'A relaxed Saturday meetup for product managers and designers.',
    description:
      'An informal meetup with two short talks and plenty of time to talk shop. Topics this month: discovery interviews and pricing experiments. Chai and biscuits are provided.\n\nFree with registration.',
    category: 'networking',
    venue: 'DEL1',
    day: 13,
    hour: 11,
    durationMinutes: 120,
    capacity: 60,
    image: IMG('photo-1556761175-b413da4baf72'),
  },

  // ── Hyderabad ────────────────────────────────────────────────────────────
  {
    title: 'Hyderabad Tech Meetup: Building with LLMs',
    summary: 'Two production case studies and an honest Q&A about cost and latency.',
    description:
      'Engineers from two local teams walk through what they shipped and what broke. Topics include retrieval, evaluation, and keeping inference costs down. Pizza and drinks are included.\n\nFree with registration. Bring questions.',
    category: 'tech',
    venue: 'HYD2',
    day: 3,
    hour: 18,
    minute: 30,
    durationMinutes: 150,
    capacity: 180,
    image: IMG('photo-1504384308090-c894fdcc538d'),
  },
  {
    title: 'HITEX Food & Craft Expo',
    summary: 'Two halls of regional food, crafts, and cooking demonstrations.',
    description:
      'A weekend expo with more than a hundred stalls covering regional food, textiles, and homeware. Live cooking demos run every hour, and a kids’ craft corner is open all day.\n\nEntry is free. Bring a tote bag.',
    category: 'food',
    venue: 'HYD1',
    day: 7,
    hour: 11,
    durationMinutes: 480,
    image: IMG('photo-1488459716781-31db52582fe9'),
  },
  {
    title: 'Stand-up Hyderabad',
    summary: 'A mixed bill of local comics and one touring headliner.',
    description:
      'A fast, friendly comedy night with four local acts and a touring headliner. The bar serves snacks and drinks. The room is set up cabaret-style with small tables.\n\nStrictly 18+.',
    category: 'comedy',
    venue: 'HYD2',
    day: 5,
    hour: 20,
    durationMinutes: 120,
    capacity: 110,
    image: IMG('photo-1516280440614-37939bbacd81'),
  },
  {
    title: 'Necklace Road Sunrise Cycling',
    summary: 'A 20K social ride around Hussain Sagar, ending with idli and chai.',
    description:
      'A relaxed group ride at a conversational pace. We regroup at two points and finish at a breakfast spot. Bring a helmet, a water bottle, and lights if you have them.\n\nFree to join. Road bikes and hybrids both welcome.',
    category: 'sports',
    venue: 'HYD3',
    day: 2,
    hour: 5,
    minute: 45,
    durationMinutes: 120,
    image: IMG('photo-1552674605-db6ffd4facb5'),
  },
  {
    title: 'Kids’ Science Carnival',
    summary: 'Hands-on experiments, a planetarium dome, and a rocket-building table.',
    description:
      'A family day built around doing, not watching. Kids rotate through experiment stations, a portable planetarium, and a build-your-own rocket table. Volunteers guide every station.\n\nBest for ages 6–12. A parent or guardian must stay.',
    category: 'kids',
    venue: 'HYD1',
    day: 10,
    hour: 10,
    durationMinutes: 300,
    image: IMG('photo-1503676260728-1c00da094a0b'),
  },
  {
    title: 'Pearl City Jazz Evening',
    summary: 'A jazz quartet plays two relaxed sets in the courtyard.',
    description:
      'A rotating quartet performs standards and originals across two sets. The courtyard café serves small plates and coffee. Seating is first-come and blankets are welcome.\n\nRain moves the performance indoors.',
    category: 'concerts',
    venue: 'HYD2',
    day: 12,
    hour: 19,
    durationMinutes: 150,
    image: IMG('photo-1511192336575-5a79af67a629'),
  },

  // ── Pune ─────────────────────────────────────────────────────────────────
  {
    title: 'Pune Startup Founders Breakfast',
    summary: 'A small breakfast for founders to compare notes on hiring and distribution.',
    description:
      'An off-the-record breakfast for twelve founders. Everyone shares one win and one blocker, and the group helps where it can. No pitches, no slides.\n\nLimited to twelve seats. Breakfast is included.',
    category: 'networking',
    venue: 'PUN2',
    day: 4,
    hour: 9,
    durationMinutes: 120,
    capacity: 12,
    image: IMG('photo-1556761175-b413da4baf72'),
  },
  {
    title: 'Shaniwar Wada Heritage Walk',
    summary: 'A 90-minute walk through the fort’s history and the old city lanes.',
    description:
      'A historian-led walk covering the Maratha court, the fort’s architecture, and the neighbourhood around it. The walk ends with a short reading and tea.\n\nTickets include entry. Wear comfortable shoes.',
    category: 'arts',
    venue: 'PUN1',
    day: 6,
    hour: 7,
    minute: 30,
    durationMinutes: 90,
    capacity: 30,
    image: IMG('photo-1531058020387-3be344556be6'),
  },
  {
    title: 'Indie Rock Night at High Spirits',
    summary: 'Three bands, a small stage, and a very loud room.',
    description:
      'A three-band bill featuring two Pune acts and one touring band. Doors open an hour before the first set. The kitchen serves until midnight.\n\nStrictly 18+. Earplugs available at the bar.',
    category: 'concerts',
    venue: 'PUN3',
    day: 8,
    hour: 20,
    minute: 30,
    durationMinutes: 210,
    capacity: 160,
    image: IMG('photo-1493225457124-a3eb161ffa5f'),
  },
  {
    title: 'Ceramics & Chai Workshop',
    summary: 'A slow afternoon of hand-building, glazing, and chai.',
    description:
      'A beginner-friendly hand-building session. Choose between a mug, a planter, or a serving dish. All materials and firing are included, and pieces are ready two weeks later.\n\nLimited to 14 participants.',
    category: 'workshops',
    venue: 'PUN3',
    day: 9,
    hour: 15,
    durationMinutes: 180,
    capacity: 14,
    image: IMG('photo-1565193566173-7a0ee3dbe261'),
  },
  {
    title: 'Pune Comedy Open Mic',
    summary: 'New material, cheap drinks, and a room that wants you to do well.',
    description:
      'An open mic for comics working on new sets. Sign-up opens at 7:00 PM and the show starts at 7:30. Ten slots, five minutes each, with a host between acts.\n\nFree entry. One drink minimum.',
    category: 'comedy',
    venue: 'PUN3',
    day: 3,
    hour: 19,
    minute: 30,
    durationMinutes: 120,
    image: IMG('photo-1516280440614-37939bbacd81'),
  },
  {
    title: 'Cycling to Sinhagad: Group Ride',
    summary: 'A supported hill climb with a regroup at the top and breakfast on the way down.',
    description:
      'A challenging but social ride to the fort gate. We regroup at three points and wait for everyone at the top. A support car carries water and spare tubes.\n\nHelmets are mandatory. Bring two bottles and a light layer.',
    category: 'sports',
    venue: 'PUN2',
    day: 14,
    hour: 5,
    minute: 30,
    durationMinutes: 240,
    image: IMG('photo-1552674605-db6ffd4facb5'),
  },

  // ── Chennai ──────────────────────────────────────────────────────────────
  {
    title: 'Margazhi Preview: Carnatic Strings',
    summary: 'A violin and veena duo previews the December season with a free concert.',
    description:
      'A 90-minute preview of the Margazhi season. The duo performs three pieces with a short introduction to each raga. The hall opens thirty minutes before the concert.\n\nFree entry; seating is unreserved.',
    category: 'concerts',
    venue: 'CHE1',
    day: 5,
    hour: 18,
    minute: 30,
    durationMinutes: 90,
    capacity: 300,
    image: IMG('photo-1511192336575-5a79af67a629'),
  },
  {
    title: 'Marina Beach Cleanup + Breakfast',
    summary: 'Two hours of cleanup, then idli, vada, and filter coffee for volunteers.',
    description:
      'We meet at the beach, split into teams, and clean a marked stretch for two hours. Gloves, bags, and pickers are provided. Breakfast is free for everyone who joins.\n\nWear comfortable shoes and bring a water bottle. Great for families.',
    category: 'community',
    venue: 'CHE3',
    day: 2,
    hour: 6,
    minute: 30,
    durationMinutes: 150,
    image: IMG('photo-1559027615-cd4628902d4a'),
  },
  {
    title: 'Chennai Indie Film Festival',
    summary: 'A full day of independent Tamil and Malayalam films, with director Q&As.',
    description:
      'Six films across two screens, from shorts to a closing feature. Directors join for short Q&As after each block. A food stall runs in the courtyard all day.\n\nDay passes include all screenings.',
    category: 'film',
    venue: 'CHE1',
    day: 9,
    hour: 17,
    durationMinutes: 420,
    capacity: 400,
    image: IMG('photo-1489599849927-2ee91cede3ba'),
  },
  {
    title: 'IIT Research Park AI Demo Day',
    summary: 'Twenty student and startup demos, from robotics to speech models.',
    description:
      'A demo day for teams building across AI, robotics, and climate. Each team gets a table and a three-minute stage pitch. Investors and hiring managers are in the room.\n\nFree with registration.',
    category: 'tech',
    venue: 'CHE2',
    day: 7,
    hour: 10,
    durationMinutes: 300,
    capacity: 250,
    image: IMG('photo-1504384308090-c894fdcc538d'),
  },
  {
    title: 'Chennai Super Kings Fan Meet',
    summary: 'A big screen, chants, and a meet-and-greet with former players.',
    description:
      'Watch the away match with the home crowd on a big screen. Two former players join for a photo and autograph session before the match. Food stalls and merch counters are open all evening.\n\nEntry is free; arrive early for a good spot.',
    category: 'sports',
    venue: 'CHE3',
    day: 11,
    hour: 18,
    durationMinutes: 240,
    image: IMG('photo-1552674605-db6ffd4facb5'),
  },
  {
    title: 'Filter Kaapi Comedy Hour',
    summary: 'A clean-ish comedy hour with filter coffee and snacks.',
    description:
      'A one-hour comedy show with four acts and a host. The café serves filter coffee, snacks, and cold drinks. The room is small, so the show feels like a conversation.\n\nStrictly 18+.',
    category: 'comedy',
    venue: 'CHE2',
    day: 13,
    hour: 19,
    durationMinutes: 90,
    capacity: 80,
    image: IMG('photo-1516280440614-37939bbacd81'),
  },
];

function slugify(input: string) {
  return input
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function eventDate(dayOffset: number, hour: number, minute: number) {
  const base = addDays(new Date(), dayOffset);
  const dateStr = format(base, 'yyyy-MM-dd');
  return fromZonedTime(
    `${dateStr} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`,
    IST,
  );
}

async function main() {
  console.log('🌏 Adding multi-city demo data…');

  const categoryIds = new Map<string, string>();
  for (const category of categories) {
    const record = await prisma.category.upsert({
      where: { slug: category.slug },
      update: { name: category.name, color: category.color },
      create: category,
      select: { id: true },
    });
    categoryIds.set(category.slug, record.id);
  }

  // Set SEED_CATEGORIES_ONLY=1 to provision the category list for a real
  // (non-demo) database without inserting any sample venues or events.
  if (process.env.SEED_CATEGORIES_ONLY === '1') {
    console.log(`Categories ready: ${categories.length} upserted. Skipping demo venues and events.`);
    return;
  }

  const venueIds = new Map<string, string>();
  for (const venue of venues) {
    const existing = await prisma.venue.findFirst({ where: { name: venue.name } });
    const record = existing
      ? await prisma.venue.update({
          where: { id: existing.id },
          data: {
            addressLine: venue.addressLine,
            city: venue.city,
            region: venue.region,
            postalCode: venue.postalCode,
            lat: venue.lat,
            lng: venue.lng,
          },
        })
      : await prisma.venue.create({
          data: {
            name: venue.name,
            addressLine: venue.addressLine,
            city: venue.city,
            region: venue.region,
            postalCode: venue.postalCode,
            lat: venue.lat,
            lng: venue.lng,
          },
        });
    venueIds.set(venue.key, record.id);
  }

  let created = 0;
  let updated = 0;

  for (const event of events) {
    const slug = slugify(event.title);
    const startAt = eventDate(event.day, event.hour, event.minute ?? 0);
    const endAt = new Date(startAt.getTime() + event.durationMinutes * 60_000);
    const venueId = venueIds.get(event.venue);
    const categoryId = categoryIds.get(event.category);
    if (!venueId || !categoryId) {
      console.warn(`Skipping ${event.title}: missing venue or category`);
      continue;
    }

    const existing = await prisma.event.findUnique({ where: { slug }, select: { id: true } });
    const data = {
      title: event.title,
      summary: event.summary,
      description: event.description,
      startAt,
      endAt,
      timezone: IST,
      venueId,
      categoryId,
      isVip: event.isVip ?? false,
      isPublished: true,
      capacity: event.capacity ?? null,
      heroImageUrl: event.image,
    };

    if (existing) {
      await prisma.event.update({ where: { id: existing.id }, data });
      updated += 1;
    } else {
      await prisma.event.create({ data: { slug, ...data } });
      created += 1;
    }
  }

  console.log(`✅ Multi-city data ready: ${created} created, ${updated} updated.`);
  console.log(`   Venues: ${venues.length} across ${new Set(venues.map((v) => v.city)).size} cities`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

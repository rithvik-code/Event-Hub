import { PrismaClient, Prisma } from '@prisma/client';
import { hash } from '@node-rs/argon2';
import { addDays, format, setHours, setMinutes } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';

const prisma = new PrismaClient();
const TZ = 'America/Los_Angeles';

const IMG = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1600&q=80`;

const categories = [
  { name: 'Music', slug: 'music', color: '#8b5cf6' },
  { name: 'Tech', slug: 'tech', color: '#2563eb' },
  { name: 'Wellness', slug: 'wellness', color: '#10b981' },
  { name: 'Food', slug: 'food', color: '#f97316' },
  { name: 'Arts', slug: 'arts', color: '#ec4899' },
  { name: 'Community', slug: 'community', color: '#0d9488' },
];

const venues = [
  {
    name: 'Alberta Street Hall',
    addressLine: '1730 NE Alberta St',
    city: 'Portland',
    region: 'OR',
    postalCode: '97211',
    lat: 45.559,
    lng: -122.646,
  },
  {
    name: 'Mississippi Ballroom',
    addressLine: '3939 N Mississippi Ave',
    city: 'Portland',
    region: 'OR',
    postalCode: '97227',
    lat: 45.5519,
    lng: -122.6757,
  },
  {
    name: 'Pioneer Courthouse Square',
    addressLine: '701 SW 6th Ave',
    city: 'Portland',
    region: 'OR',
    postalCode: '97204',
    lat: 45.5189,
    lng: -122.6795,
  },
  {
    name: 'Lan Su Garden Pavilion',
    addressLine: '239 NW Everett St',
    city: 'Portland',
    region: 'OR',
    postalCode: '97209',
    lat: 45.5261,
    lng: -122.6724,
  },
  {
    name: 'The Study Hall',
    addressLine: '215 SE 9th Ave',
    city: 'Portland',
    region: 'OR',
    postalCode: '97214',
    lat: 45.5221,
    lng: -122.6554,
  },
  {
    name: 'Riverview Community Center',
    addressLine: '1100 SE Water Ave',
    city: 'Portland',
    region: 'OR',
    postalCode: '97214',
    lat: 45.515,
    lng: -122.6658,
  },
  {
    name: 'Hawthorne Loft',
    addressLine: '3535 SE Hawthorne Blvd',
    city: 'Portland',
    region: 'OR',
    postalCode: '97214',
    lat: 45.5121,
    lng: -122.6274,
  },
  {
    name: 'North Park Blocks Studio',
    addressLine: '100 NW 8th Ave',
    city: 'Portland',
    region: 'OR',
    postalCode: '97209',
    lat: 45.5246,
    lng: -122.6803,
  },
];

type SeedEvent = {
  title: string;
  summary: string;
  description: string;
  category: string;
  venue: number;
  day: number;
  hour: number;
  minute?: number;
  durationMinutes: number;
  isVip?: boolean;
  capacity?: number;
  image: string;
  published?: boolean;
};

const events: SeedEvent[] = [
  {
    title: 'Neon Nights: Portland Synthwave Social',
    summary: 'A glow-in-the-dark dance party with three local synthwave DJs and a retro arcade lounge.',
    description:
      'Dust off the neon and join us for a night of analog synths, thumping basslines, and a pop-up arcade. Three Portland DJs will trade sets all evening, and the mezzanine turns into a retro lounge with CRT TVs and high-score contests.\n\nDoors at 7:30pm. All ages until 10pm, 21+ after. A portion of every ticket goes to the Alberta Arts District mural fund.',
    category: 'music',
    venue: 0,
    day: 2,
    hour: 19,
    minute: 30,
    durationMinutes: 240,
    capacity: 220,
    image: IMG('photo-1493225457124-a3eb161ffa5f'),
  },
  {
    title: 'Build Night: Ship a Tiny AI App',
    summary: 'A friendly, beginner-welcome build night. Bring a laptop and leave with a deployed app.',
    description:
      'Ever wanted to ship something but kept getting stuck in setup? This hands-on build night walks you from an empty folder to a deployed app in one evening. Mentors are on hand for JavaScript, Python, and design questions.\n\nBring a laptop and a charger. We provide dinner, coffee, and a starter repo. No prior experience required — curiosity is the only prerequisite.',
    category: 'tech',
    venue: 4,
    day: 3,
    hour: 18,
    durationMinutes: 180,
    capacity: 60,
    image: IMG('photo-1516321318423-f06f85e504b3'),
  },
  {
    title: 'Sunrise Yoga on the Square',
    summary: 'A gentle all-levels flow outdoors, followed by coffee and conversation.',
    description:
      'Start your morning with a 45-minute all-levels vinyasa practice on the brick plaza. Mats are provided on a first-come basis; bring your own if you have one. The session ends with a short guided breathing practice and a neighborhood coffee crawl.\n\nWeather policy: if it rains, we move indoors to the Riverview Community Center. Check the event page for updates.',
    category: 'wellness',
    venue: 2,
    day: 4,
    hour: 7,
    minute: 15,
    durationMinutes: 75,
    image: IMG('photo-1544367567-0f2fcb009e0b'),
  },
  {
    title: 'Night Market: Makers & Dumplings',
    summary: 'Thirty local makers, six food stalls, and live acoustic sets under the string lights.',
    description:
      'Our monthly night market fills the hall with ceramics, prints, textiles, and small-batch pantry goods. This month the food courtyard features hand-pulled noodles, dumplings, and a natural wine bar.\n\nEntry is free. Bring a tote bag and a friend. Well-behaved dogs are welcome in the outdoor courtyard.',
    category: 'food',
    venue: 0,
    day: 5,
    hour: 17,
    durationMinutes: 240,
    image: IMG('photo-1488459716781-31db52582fe9'),
  },
  {
    title: 'VIP Listening Room: Acoustic Sessions',
    summary: 'An intimate 60-seat performance with two touring songwriters and a hosted Q&A.',
    description:
      'A rare chance to hear new material in a listening-room setting. Two touring songwriters perform stripped-back sets, followed by a hosted conversation about their writing process. Includes a welcome drink and a signed poster.\n\nThis is a VIP members event. Seats are extremely limited and are not available at the door.',
    category: 'music',
    venue: 7,
    day: 6,
    hour: 20,
    durationMinutes: 120,
    isVip: true,
    capacity: 60,
    image: IMG('photo-1501281668745-f7f57925c3b4'),
  },
  {
    title: 'Introduction to Ceramics: Wheel Throwing',
    summary: 'Learn the basics of wheel throwing in a small, hands-on studio session.',
    description:
      'In this three-hour workshop you will learn centering, pulling, and shaping on the wheel. All clay, tools, firing, and glaze are included. Your pieces will be ready for pickup two weeks later.\n\nWear clothes that can get muddy and bring a towel. Class size is capped at 12 so everyone gets plenty of one-on-one time.',
    category: 'arts',
    venue: 7,
    day: 7,
    hour: 13,
    durationMinutes: 180,
    capacity: 12,
    image: IMG('photo-1565193566173-7a0ee3dbe261'),
  },
  {
    title: 'Community Repair Café',
    summary: 'Free repairs for small appliances, bikes, and clothes. Learn to fix it yourself.',
    description:
      'Bring one broken item and a willingness to learn. Volunteer fixers will help you troubleshoot lamps, toasters, bicycles, hemming, and small electronics. Tools and basic parts are provided.\n\nPlease do not bring items with gas lines, microwaves, or anything unsafe to open. Sign-in closes at 2pm so everyone gets time with a fixer.',
    category: 'community',
    venue: 5,
    day: 8,
    hour: 10,
    durationMinutes: 240,
    image: IMG('photo-1559027615-cd4628902d4a'),
  },
  {
    title: 'Investor Coffee: Founders Only',
    summary: 'A candid, off-the-record roundtable for early-stage founders and operators.',
    description:
      'A small-group conversation about fundraising in the current market, with two seed-stage investors and three founders who have recently closed rounds. Expect honest numbers, real timelines, and no pitch decks.\n\nThis is a VIP members event, limited to 24 seats. Breakfast and coffee are included.',
    category: 'tech',
    venue: 4,
    day: 9,
    hour: 8,
    minute: 30,
    durationMinutes: 90,
    isVip: true,
    capacity: 24,
    image: IMG('photo-1556761175-b413da4baf72'),
  },
  {
    title: 'Jazz in the Garden',
    summary: 'A Sunday afternoon jazz quartet in the courtyard, with tea and pastries.',
    description:
      'The Lan Su Garden courtyard hosts a rotating jazz quartet for two relaxed sets. Admission includes a pot of tea and a small pastry from the garden café. Seating is first-come; blankets are welcome on the lawn.\n\nIn case of heavy rain, the performance moves to the pavilion.',
    category: 'music',
    venue: 3,
    day: 10,
    hour: 14,
    durationMinutes: 150,
    image: IMG('photo-1511192336575-5a79af67a629'),
  },
  {
    title: 'Freelancers Breakfast Club',
    summary: 'Monthly co-working breakfast for designers, developers, and independent creatives.',
    description:
      'Bring your laptop, your current project, and one thing you are stuck on. We start with quick intros, then work quietly together for two hours. A lending library of business books is available.\n\nFree for everyone. Coffee and bagels are sponsored by the Hawthorne Loft.',
    category: 'community',
    venue: 6,
    day: 11,
    hour: 9,
    durationMinutes: 150,
    image: IMG('photo-1442512595331-e89e73853f31'),
  },
  {
    title: 'Portland Indie Film Night',
    summary: 'Three short films from local directors, followed by a Q&A and mixer.',
    description:
      'A curated program of three short films made in the Pacific Northwest, covering animation, documentary, and narrative. Each screening is followed by a short conversation with the director. The evening closes with a mixer in the lobby.\n\nThis event regularly sells out. Arrive early for good seats.',
    category: 'arts',
    venue: 6,
    day: 12,
    hour: 19,
    durationMinutes: 150,
    capacity: 140,
    image: IMG('photo-1489599849927-2ee91cede3ba'),
  },
  {
    title: 'Fresh Start: Community Run Club',
    summary: 'A no-drop 5K along the river, followed by coffee for anyone who wants to stay.',
    description:
      'All paces welcome. We meet at the community center, do a short warm-up, and run an out-and-back 5K on the Eastbank Esplanade. Volunteers mark the turnaround and no one runs alone.\n\nFree, but please register so we know how much coffee to bring.',
    category: 'wellness',
    venue: 5,
    day: 13,
    hour: 8,
    durationMinutes: 90,
    image: IMG('photo-1552674605-db6ffd4facb5'),
  },
  {
    title: 'Sourdough Basics with Marisol',
    summary: 'Mix, shape, and bake your first loaf. Leave with a starter and a warm loaf.',
    description:
      'A hands-on morning in the teaching kitchen. We cover hydration, folding, shaping, and the bake. You will leave with a jar of mature starter, a proofing basket, and a loaf to share.\n\nAprons and all ingredients are provided. Please bring a large container for your starter.',
    category: 'food',
    venue: 5,
    day: 14,
    hour: 10,
    durationMinutes: 210,
    capacity: 16,
    image: IMG('photo-1556910103-1c02745aae4d'),
  },
  {
    title: 'VIP Chef’s Table: Winter Harvest',
    summary: 'An eight-seat dinner with a five-course menu and wine pairings.',
    description:
      'Chef Andre Ruiz prepares a five-course winter menu built around local farms, served at a single communal table. Each course is paired with a low-intervention wine, with commentary from the chef and sommelier.\n\nDietary needs can be accommodated with 72 hours notice. This is a VIP members event.',
    category: 'food',
    venue: 3,
    day: 15,
    hour: 18,
    minute: 30,
    durationMinutes: 210,
    isVip: true,
    capacity: 8,
    image: IMG('photo-1414235077428-338989a2e8c0'),
  },
  {
    title: 'Poetry Open Mic',
    summary: 'Five-minute sets, a welcoming crowd, and a feature reading from a local poet.',
    description:
      'Sign-ups open at 6:30pm and the mic starts at 7. Every reader gets five minutes; first-timers are especially welcome. This month’s feature is Portland poet Nia Okafor, reading from her new collection.\n\nFree to attend and free to read. Books will be available for purchase.',
    category: 'arts',
    venue: 4,
    day: 16,
    hour: 19,
    durationMinutes: 150,
    image: IMG('photo-1455390582262-044cdead277a'),
  },
  {
    title: 'Startup Security 101',
    summary: 'Practical threat modeling, auth hardening, and incident response for small teams.',
    description:
      'A no-jargon security workshop for founders and engineers. We cover the threats that actually hit small companies, how to prioritize fixes, and what to do in the first hour of an incident. Bring a laptop for the tabletop exercise.\n\nSlides and a checklist will be shared afterward. Free for all attendees.',
    category: 'tech',
    venue: 4,
    day: 17,
    hour: 17,
    minute: 30,
    durationMinutes: 150,
    image: IMG('photo-1540575467063-178a50c2df87'),
  },
  {
    title: 'Weekend Garden Workday',
    summary: 'Help plant the winter cover crop and build two new raised beds.',
    description:
      'A family-friendly workday in the community garden. Tasks include spreading compost, planting cover crop, and assembling raised beds. Tools, gloves, and lunch are provided.\n\nWear closed-toe shoes and bring a water bottle. Kids are welcome with a guardian.',
    category: 'community',
    venue: 5,
    day: 18,
    hour: 9,
    durationMinutes: 240,
    image: IMG('photo-1416879595882-3373a0480b5b'),
  },
  {
    title: 'Analog Photography Walk',
    summary: 'Shoot a roll of 35mm film around the Pearl District with a local photographer.',
    description:
      'We provide a loaded camera (or bring your own) and a guided route through alleys, storefronts, and the waterfront. A local photographer shares tips on light, composition, and working with strangers. Film is developed by the lab and shared online two weeks later.\n\nLimited to 15 participants.',
    category: 'arts',
    venue: 7,
    day: 19,
    hour: 15,
    durationMinutes: 180,
    capacity: 15,
    image: IMG('photo-1452780212940-6f5c0d14d848'),
  },
  {
    title: 'Board Game Social',
    summary: 'A relaxed afternoon of modern board games, with teachers for every table.',
    description:
      'Twenty tables, two hundred games, and volunteers who love teaching. Come solo or bring a group; we will match you with a table. Snacks and non-alcoholic drinks are included.\n\nFree entry. A small raffle raises money for the community center’s youth program.',
    category: 'community',
    venue: 6,
    day: 20,
    hour: 13,
    durationMinutes: 240,
    image: IMG('photo-1610890716171-6b1bb98ffd09'),
  },
  {
    title: 'Breathwork & Sound Bath',
    summary: 'A guided breathwork session followed by a 40-minute crystal bowl sound bath.',
    description:
      'A restorative evening for anyone who needs to slow down. We begin with gentle breathwork, then settle in for a sound bath with crystal bowls, chimes, and gongs. Bolsters and blankets are provided.\n\nNot recommended during pregnancy or for people with sound-sensitive conditions. This is a VIP members event.',
    category: 'wellness',
    venue: 7,
    day: 21,
    hour: 19,
    durationMinutes: 90,
    isVip: true,
    capacity: 30,
    image: IMG('photo-1506126613408-eca07ce68773'),
  },
  {
    title: 'Vintage Vinyl & Coffee',
    summary: 'Bring a record, leave with a new favorite. Listening stations and espresso all morning.',
    description:
      'A slow Sunday morning for record lovers. We set up six listening stations, a swap table, and a pop-up espresso bar. Bring records you are ready to part with and a short story about one you love.\n\nFree entry. No dealers, please — this is a community swap.',
    category: 'music',
    venue: 0,
    day: 22,
    hour: 10,
    durationMinutes: 180,
    image: IMG('photo-1510812431401-41d2bd2722f3'),
  },
  {
    title: 'Public Speaking for Quiet People',
    summary: 'A supportive workshop on pacing, presence, and preparing without over-rehearsing.',
    description:
      'A small-group workshop for anyone who dreads the spotlight. We practice short talks in pairs, learn a simple structure for extemporaneous speaking, and get feedback from a speaking coach. Cameras are optional.\n\nLimited to 20 participants. Bring a five-minute story you would like to tell.',
    category: 'community',
    venue: 4,
    day: 23,
    hour: 18,
    durationMinutes: 120,
    capacity: 20,
    image: IMG('photo-1524995997946-a1c2e315a42f'),
  },
  {
    title: 'Holiday Makers Market',
    summary: 'Two floors of handmade gifts, warm cider, and photos with the neighborhood mascot.',
    description:
      'Our biggest market of the season. More than sixty local makers, gift wrapping by donation, and a kids’ craft corner. Warm cider and cocoa are free while supplies last.\n\nEntry is free. The first hour is a quiet hour for shoppers who prefer lower noise and smaller crowds.',
    category: 'food',
    venue: 0,
    day: 24,
    hour: 11,
    durationMinutes: 480,
    image: IMG('photo-1510812431401-41d2bd2722f3'),
  },
  {
    title: 'VIP Studio Visit: Behind the Mural',
    summary: 'A private studio tour and conversation with muralist Elena Cruz.',
    description:
      'Go behind the scenes of the Alberta Arts District’s newest mural. Elena Cruz shares sketches, color studies, and the community stories behind the work, followed by a walk to the finished wall and a Q&A. Includes a signed print.\n\nThis is a VIP members event. Space is limited to 18 guests.',
    category: 'arts',
    venue: 0,
    day: 25,
    hour: 16,
    durationMinutes: 120,
    isVip: true,
    capacity: 18,
    image: IMG('photo-1531058020387-3be344556be6'),
  },
  {
    title: 'Intro to Urban Foraging',
    summary: 'Identify edible greens, berries, and herbs on a guided walk through the neighborhood.',
    description:
      'A two-hour walk with herbalist Sam Rivera. We will identify common edible and medicinal plants, talk about ethical harvesting, and taste a few safe samples. A plant guide is included.\n\nPlease do not eat anything on the walk without confirmation from the guide. Limited to 25 participants.',
    category: 'wellness',
    venue: 5,
    day: 26,
    hour: 10,
    durationMinutes: 120,
    capacity: 25,
    image: IMG('photo-1500530855697-b586d89ba3ee'),
  },
  {
    title: 'Community Potluck: Winter Soups',
    summary: 'Bring a pot of soup or a side, meet your neighbors, and vote for the golden ladle.',
    description:
      'Our quarterly potluck is all about soup. Bring a pot, a side, or bread to share, and a label for ingredients. Bowls, spoons, and drinks are provided. The golden ladle is decided by popular vote.\n\nAll are welcome. Please bring a nut-free option if you can.',
    category: 'food',
    venue: 5,
    day: 28,
    hour: 17,
    minute: 30,
    durationMinutes: 150,
    image: IMG('photo-1414235077428-338989a2e8c0'),
  },
  {
    title: 'Live Coding: Creative Canvas',
    summary: 'Watch three artists make generative art in real time, then try it yourself.',
    description:
      'Three creative coders take the stage with nothing but a laptop and a projector. Each has twenty minutes to build something visual from scratch, narrating their process. Afterward, the room opens for a hands-on jam with starter sketches.\n\nBring a laptop if you want to follow along. Free entry.',
    category: 'tech',
    venue: 4,
    day: 30,
    hour: 19,
    durationMinutes: 150,
    image: IMG('photo-1504384308090-c894fdcc538d'),
  },
  {
    title: 'VIP Founders Dinner: Building in Public',
    summary: 'A private dinner for twelve founders sharing what is actually working.',
    description:
      'A seated dinner for twelve founders and operators. No pitches, no panels — just a moderated conversation about distribution, hiring, and staying sane. Two courses and drinks are included.\n\nThis is a VIP members event. Attendance is capped at twelve to keep the conversation useful.',
    category: 'tech',
    venue: 3,
    day: 32,
    hour: 18,
    minute: 30,
    durationMinutes: 180,
    isVip: true,
    capacity: 12,
    image: IMG('photo-1556761175-b413da4baf72'),
  },
  {
    title: 'Dance Floor Fundamentals',
    summary: 'A joyful, judgment-free intro to social dance with live music.',
    description:
      'Learn the basics of partner dance in a friendly, rotation-based class, then stay for a live band and open dancing. No partner required. Comfortable shoes and a water bottle are all you need.\n\nFree entry. Beginners are the whole point.',
    category: 'music',
    venue: 1,
    day: 34,
    hour: 18,
    durationMinutes: 180,
    image: IMG('photo-1508700115892-45ecd05ae2ad'),
  },
  {
    title: 'Moonlight Makers: Evening Ceramics',
    summary: 'A slow evening of hand-building and glaze tests, with tea and lo-fi records.',
    description:
      'A relaxed hand-building session for all levels. Choose from three projects — a mug, a small planter, or a serving dish — and experiment with our house glazes. Pieces are fired and ready two weeks later.\n\nAll materials included. Limited to 14 participants.',
    category: 'arts',
    venue: 7,
    day: 36,
    hour: 18,
    durationMinutes: 180,
    capacity: 14,
    image: IMG('photo-1565193566173-7a0ee3dbe261'),
  },
  {
    title: 'Neighborhood Cleanup & Picnic',
    summary: 'Pick up litter along the business corridor, then share a picnic lunch.',
    description:
      'We meet at the hall, split into teams, and spend two hours cleaning the corridor and park blocks. Gloves, bags, and pickers are provided. Lunch from a local food cart is free for volunteers.\n\nWear comfortable shoes. Great for families and groups.',
    category: 'community',
    venue: 5,
    day: 38,
    hour: 10,
    durationMinutes: 180,
    image: IMG('photo-1559027615-cd4628902d4a'),
  },
  {
    title: 'Wine & Watercolor',
    summary: 'A guided watercolor evening for beginners, with a glass of wine included.',
    description:
      'Loosen up your painting practice in a two-hour guided session. We cover washes, color mixing, and simple composition while painting a Portland street scene. All supplies are included, as is one glass of wine (21+).\n\nLimited to 24 participants.',
    category: 'arts',
    venue: 6,
    day: 40,
    hour: 18,
    durationMinutes: 150,
    capacity: 24,
    image: IMG('photo-1510812431401-41d2bd2722f3'),
  },
  {
    title: 'Winter Solstice Sound Journey',
    summary: 'A candlelit evening of ambient music and guided rest to mark the longest night.',
    description:
      'A slow, candlelit evening with ambient musicians and a guided rest practice. Bring a blanket, wear something comfortable, and let the sound move through you. Tea is served afterward.\n\nThis event is free, with a suggested donation to the community center.',
    category: 'wellness',
    venue: 3,
    day: 44,
    hour: 19,
    durationMinutes: 120,
    image: IMG('photo-1506126613408-eca07ce68773'),
  },
  {
    title: 'Indie Game Showcase',
    summary: 'Play twenty local games, meet the developers, and vote for the audience award.',
    description:
      'Twenty playable games from Pacific Northwest studios, from tiny experiments to nearly-finished releases. Developers are at every station to talk about their process. The audience picks the winner of the $500 prize.\n\nFree entry. All ages until 8pm.',
    category: 'tech',
    venue: 6,
    day: 48,
    hour: 12,
    durationMinutes: 480,
    image: IMG('photo-1504384308090-c894fdcc538d'),
  },
  {
    title: 'VIP Anniversary Party',
    summary: 'Our members-only birthday: live soul band, oyster bar, and a toast at midnight.',
    description:
      'One year of Local-Event Hub, celebrated with the people who made it happen. Live soul band, an oyster and crudité bar, and a midnight toast. Members may bring one guest.\n\nThis is a VIP members event. Formal-ish dress encouraged, comfortable shoes recommended.',
    category: 'community',
    venue: 1,
    day: 52,
    hour: 20,
    durationMinutes: 240,
    isVip: true,
    capacity: 180,
    image: IMG('photo-1501281668745-f7f57925c3b4'),
  },
  {
    title: 'Printmaking for Everyone',
    summary: 'Carve a linocut block and pull your first prints in this beginner workshop.',
    description:
      'Learn safe carving, inking, and hand-pulling in a small studio group. You will leave with an edition of five prints and your carved block. All tools and paper are included.\n\nLimited to 12 participants. Bring an apron or wear clothes you do not mind staining.',
    category: 'arts',
    venue: 7,
    day: 55,
    hour: 13,
    durationMinutes: 210,
    capacity: 12,
    image: IMG('photo-1531058020387-3be344556be6'),
  },
  {
    title: 'Community Table: Volunteer Orientation',
    summary: 'Meet the team, learn how the pantry works, and sign up for a shift.',
    description:
      'A one-hour orientation for new volunteers at the community pantry. We cover the weekly rhythm, food safety basics, and how to support neighbors with dignity. Stay for a short tour and a cup of coffee.\n\nNo commitment required. Background checks are not needed for most roles.',
    category: 'community',
    venue: 5,
    day: 58,
    hour: 17,
    durationMinutes: 60,
    published: false,
    image: IMG('photo-1559027615-cd4628902d4a'),
  },
  {
    title: 'Late Night Jazz Jam',
    summary: 'An open jam for musicians and listeners, hosted by the Hawthorne house band.',
    description:
      'The house band opens with a short set, then the stage opens to musicians who want to sit in. Bring your horn, sticks, or charts. Listeners are welcome — the bar stays open late.\n\nFree entry. Sign-up sheet opens at 8pm.',
    category: 'music',
    venue: 1,
    day: 59,
    hour: 21,
    durationMinutes: 180,
    published: false,
    image: IMG('photo-1511192336575-5a79af67a629'),
  },
];

function slugify(input: string) {
  return input
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function eventDate(dayOffset: number, hour: number, minute = 0) {
  const base = addDays(new Date(), dayOffset);
  const dateStr = format(base, 'yyyy-MM-dd');
  return fromZonedTime(`${dateStr} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`, TZ);
}

async function main() {
  console.log('🌱 Seeding Local-Event Hub…');

  const argonOptions = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
  const passwordHashes = {
    admin: await hash('Admin12345!', argonOptions),
    premium: await hash('Premium12345!', argonOptions),
    free: await hash('Free12345!', argonOptions),
  };

  await prisma.rateLimit.deleteMany();
  await prisma.emailToken.deleteMany();
  await prisma.reminder.deleteMany();
  await prisma.rsvp.deleteMany();
  await prisma.savedEvent.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.webhookEvent.deleteMany();
  await prisma.event.deleteMany();
  await prisma.category.deleteMany();
  await prisma.venue.deleteMany();

  const categoryRecords = new Map<string, { id: string }>();
  for (const c of categories) {
    const rec = await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name, color: c.color },
      create: c,
      select: { id: true },
    });
    categoryRecords.set(c.slug, rec);
  }

  const venueRecords = [] as { id: string }[];
  for (const v of venues) {
    const existing = await prisma.venue.findFirst({ where: { name: v.name } });
    const rec = existing
      ? await prisma.venue.update({ where: { id: existing.id }, data: v })
      : await prisma.venue.create({ data: v });
    venueRecords.push({ id: rec.id });
  }

  const admin = await prisma.user.upsert({
    where: { email: 'admin@localhub.dev' },
    update: {
      name: 'Avery Admin',
      passwordHash: passwordHashes.admin,
      role: 'ADMIN',
      emailVerifiedAt: new Date(),
    },
    create: {
      email: 'admin@localhub.dev',
      name: 'Avery Admin',
      passwordHash: passwordHashes.admin,
      role: 'ADMIN',
      emailVerifiedAt: new Date(),
    },
  });

  const premium = await prisma.user.upsert({
    where: { email: 'premium@localhub.dev' },
    update: {
      name: 'Priya Premium',
      passwordHash: passwordHashes.premium,
      role: 'USER',
      emailVerifiedAt: new Date(),
    },
    create: {
      email: 'premium@localhub.dev',
      name: 'Priya Premium',
      passwordHash: passwordHashes.premium,
      role: 'USER',
      emailVerifiedAt: new Date(),
    },
  });

  const free = await prisma.user.upsert({
    where: { email: 'free@localhub.dev' },
    update: {
      name: 'Sam Free',
      passwordHash: passwordHashes.free,
      role: 'USER',
      emailVerifiedAt: new Date(),
    },
    create: {
      email: 'free@localhub.dev',
      name: 'Sam Free',
      passwordHash: passwordHashes.free,
      role: 'USER',
      emailVerifiedAt: new Date(),
    },
  });

  await prisma.user.upsert({
    where: { email: 'canceled@localhub.dev' },
    update: { name: 'Casey Canceled', passwordHash: passwordHashes.premium, emailVerifiedAt: new Date() },
    create: {
      email: 'canceled@localhub.dev',
      name: 'Casey Canceled',
      passwordHash: passwordHashes.premium,
      emailVerifiedAt: new Date(),
    },
  });

  await prisma.user.upsert({
    where: { email: 'pastdue@localhub.dev' },
    update: { name: 'Pat Pastdue', passwordHash: passwordHashes.premium, emailVerifiedAt: new Date() },
    create: {
      email: 'pastdue@localhub.dev',
      name: 'Pat Pastdue',
      passwordHash: passwordHashes.premium,
      emailVerifiedAt: new Date(),
    },
  });

  await prisma.user.upsert({
    where: { email: 'unverified@localhub.dev' },
    update: { name: 'Uma Unverified', passwordHash: passwordHashes.free },
    create: {
      email: 'unverified@localhub.dev',
      name: 'Uma Unverified',
      passwordHash: passwordHashes.free,
      emailVerifiedAt: null,
    },
  });

  await prisma.subscription.upsert({
    where: { userId: premium.id },
    update: {
      status: 'active',
      priceId: 'price_demo_monthly',
      currentPeriodEnd: addDays(new Date(), 35),
      cancelAtPeriodEnd: false,
    },
    create: {
      userId: premium.id,
      status: 'active',
      priceId: 'price_demo_monthly',
      stripeCustomerId: 'cus_demo_premium',
      stripeSubscriptionId: 'sub_demo_premium',
      currentPeriodEnd: addDays(new Date(), 35),
    },
  });

  const canceledUser = await prisma.user.findUniqueOrThrow({ where: { email: 'canceled@localhub.dev' } });
  await prisma.subscription.upsert({
    where: { userId: canceledUser.id },
    update: {
      status: 'active',
      priceId: 'price_demo_annual',
      currentPeriodEnd: addDays(new Date(), 12),
      cancelAtPeriodEnd: true,
    },
    create: {
      userId: canceledUser.id,
      status: 'active',
      priceId: 'price_demo_annual',
      currentPeriodEnd: addDays(new Date(), 12),
      cancelAtPeriodEnd: true,
    },
  });

  const pastDueUser = await prisma.user.findUniqueOrThrow({ where: { email: 'pastdue@localhub.dev' } });
  await prisma.subscription.upsert({
    where: { userId: pastDueUser.id },
    update: {
      status: 'past_due',
      priceId: 'price_demo_monthly',
      currentPeriodEnd: addDays(new Date(), -1),
      cancelAtPeriodEnd: false,
    },
    create: {
      userId: pastDueUser.id,
      status: 'past_due',
      priceId: 'price_demo_monthly',
      currentPeriodEnd: addDays(new Date(), -1),
      cancelAtPeriodEnd: false,
    },
  });

  // One pending UPI payment so the admin review flow can be demoed immediately.
  const demoUtr = 'DEMO4163829173';
  const existingDemoPayment = await prisma.manualPayment.findUnique({ where: { utr: demoUtr } });
  if (!existingDemoPayment) {
    await prisma.manualPayment.create({
      data: {
        userId: free.id,
        plan: 'MONTHLY',
        amountInr: 99,
        durationDays: 30,
        utr: demoUtr,
        payerNote: 'Demo GPay payment — safe to approve or reject',
      },
    });
  }

  const createdEvents: { id: string; title: string; isVip: boolean }[] = [];
  for (const e of events) {
    const startAt = eventDate(e.day, e.hour, e.minute ?? 0);
    const endAt = new Date(startAt.getTime() + e.durationMinutes * 60_000);
    const slug = slugify(e.title);
    const rec = await prisma.event.upsert({
      where: { slug },
      update: {
        title: e.title,
        summary: e.summary,
        description: e.description,
        startAt,
        endAt,
        timezone: TZ,
        venueId: venueRecords[e.venue]!.id,
        categoryId: categoryRecords.get(e.category)!.id,
        isVip: e.isVip ?? false,
        isPublished: e.published ?? true,
        capacity: e.capacity ?? null,
        heroImageUrl: e.image,
      },
      create: {
        slug,
        title: e.title,
        summary: e.summary,
        description: e.description,
        startAt,
        endAt,
        timezone: TZ,
        venueId: venueRecords[e.venue]!.id,
        categoryId: categoryRecords.get(e.category)!.id,
        isVip: e.isVip ?? false,
        isPublished: e.published ?? true,
        capacity: e.capacity ?? null,
        heroImageUrl: e.image,
      },
    });
    createdEvents.push({ id: rec.id, title: rec.title, isVip: rec.isVip });
  }

  // Give the demo premium member a schedule.
  const upcoming = await prisma.event.findMany({
    where: { isPublished: true, startAt: { gt: new Date() } },
    orderBy: { startAt: 'asc' },
    take: 4,
  });
  for (const [index, ev] of upcoming.entries()) {
    if (index < 3) {
      await prisma.rsvp.upsert({
        where: { userId_eventId: { userId: premium.id, eventId: ev.id } },
        update: { status: 'GOING' },
        create: { userId: premium.id, eventId: ev.id, status: 'GOING' },
      });
      await prisma.reminder.upsert({
        where: {
          userId_eventId_channel: { userId: premium.id, eventId: ev.id, channel: 'EMAIL' },
        },
        update: { remindAt: new Date(ev.startAt.getTime() - 24 * 60 * 60 * 1000) },
        create: {
          userId: premium.id,
          eventId: ev.id,
          channel: 'EMAIL',
          remindAt: new Date(ev.startAt.getTime() - 24 * 60 * 60 * 1000),
        },
      });
    }
    if (index === 0) {
      await prisma.savedEvent.upsert({
        where: { userId_eventId: { userId: premium.id, eventId: ev.id } },
        update: {},
        create: { userId: premium.id, eventId: ev.id },
      });
    }
  }

  await prisma.auditLog.createMany({
    data: [
      {
        actorUserId: admin.id,
        action: 'admin.seed',
        targetType: 'system',
        metadata: { events: createdEvents.length, note: 'Demo data seeded' },
      },
      {
        actorUserId: premium.id,
        action: 'subscription.demo_active',
        targetType: 'subscription',
        targetId: premium.id,
        metadata: { source: 'seed' },
      },
    ],
  });

  console.log('✅ Seed complete');
  console.log(`   Events: ${createdEvents.length} (${createdEvents.filter((e) => e.isVip).length} VIP)`);
  console.log('   Admin:    admin@localhub.dev / Admin12345!');
  console.log('   Premium:  premium@localhub.dev / Premium12345!');
  console.log('   Free:     free@localhub.dev / Free12345!');
  console.log('   Canceled: canceled@localhub.dev / Premium12345!');
  console.log('   Past due: pastdue@localhub.dev / Premium12345!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

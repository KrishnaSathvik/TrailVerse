import { suggestedDays } from '@/lib/parkVisitLength';
import { SEO_NATIONAL_PARKS } from '@/lib/seoBrowseHub';

/**
 * The one Trailie question offered under a blog post's intro.
 *
 * Built from the post's title, tags and category, so every published post and
 * every future one gets a question that fits without editing post text. Only
 * things the title already says go into a question: no facts are added.
 * Runs on the server (page.jsx) so the park list stays out of the client bundle.
 */

/** Park names that are also ordinary words: a title must be clear it means the park. */
const COMMON_WORD_NAMES = new Set(['Arches', 'Badlands', 'Glacier', 'Hot Springs', 'Olympic', 'Pinnacles', 'Redwood', 'Sequoia', 'Virgin Islands']);

const plain = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f\u02bb\u2018\u2019']/g, '');

const compact = (value) => plain(value).toLowerCase().replace(/[^a-z0-9]/g, '');

/** "Denali National Park & Preserve" → ["Denali"]; the Sequoia & Kings Canyon record holds two parks. */
function shortParkNames(fullName) {
  const name = plain(fullName);
  if (name === 'National Park of American Samoa') return ['American Samoa'];
  return name
    .replace(/ National (and State Parks|Parks?)\b.*$/, '')
    .replace(' - St Elias', '-St. Elias')
    .replace(/ Of The /, ' of the ')
    .split(' & ');
}

/** The days needed guide's number, for a post that does not say how long. */
const DAYS_BY_NAME = new Map(SEO_NATIONAL_PARKS.flatMap(({ code, name }) => shortParkNames(name).map((short) => [short, suggestedDays(code)])));

// Longest first, so "Glacier Bay" is read before "Glacier".
const PARK_NAMES = SEO_NATIONAL_PARKS
  .flatMap(({ name }) => shortParkNames(name))
  .sort((a, b) => b.length - a.length);

/** Titles vary in "Of The" / "of the" and in how Wrangell-St. Elias is punctuated. */
function namePattern(name) {
  if (name.startsWith('Wrangell')) return /\bWrangell\s*[-\u2013]\s*St\.? Elias\b/;
  return new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, name.includes(' of the ') ? 'i' : '');
}

/** Parks a title names, in reading order. */
export function parksInTitle(title, tags = []) {
  const tagKeys = new Set(tags.map((tag) => compact(tag).replace(/nationalpark$/, '')));
  const found = [];
  // A canyon inside Yellowstone, not Grand Canyon National Park.
  let rest = plain(title).replace(/Grand Canyon of (the )?Yellowstone/g, 'Yellowstone');
  for (const name of PARK_NAMES) {
    const match = namePattern(name).exec(rest);
    if (!match) continue;
    const after = rest.slice(match.index + match[0].length);
    if (COMMON_WORD_NAMES.has(name) && match.index !== 0 && !/^ National Park\b/.test(after) && !tagKeys.has(compact(name))) continue;
    found.push({ name, index: match.index });
    rest = rest.slice(0, match.index) + ' '.repeat(match[0].length) + after;
  }
  return found.sort((a, b) => a.index - b.index).map(({ name }) => name);
}

/** The park a post is tagged with, when it is the only one. */
function parkFromTags(tags) {
  const keys = new Set(tags.map((tag) => compact(tag).replace(/nationalpark$/, '')));
  const parks = PARK_NAMES.filter((name) => keys.has(compact(name)));
  return parks.length === 1 ? parks : [];
}

/** Spelled out for Trailie where the short name is an ordinary word (Glacier, Arches). */
const promptPark = (parks) => parks.length === 1 && COMMON_WORD_NAMES.has(parks[0]) ? `${parks[0]} National Park` : listParks(parks);

const listParks = (names) => names.length < 2
  ? names.join('')
  : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

const article = (phrase) => /^(8|11|18|[aeio])/i.test(phrase) ? 'an' : 'a';

function daysInTitle(title) {
  const match = /\b(\d{1,2})[- ]days?\b/i.exec(title);
  const days = match ? Number(match[1]) : 0;
  return days >= 1 && days <= 21 ? days : null;
}

/** " in 2027" when a post was written ahead of the season in its title. */
function yearAhead({ title, publishedAt }) {
  const year = Number(/\b(20\d{2})\b/.exec(title)?.[1]);
  const published = new Date(publishedAt || '').getUTCFullYear();
  return year && published && year > published ? ` in ${year}` : '';
}

const ask = (label, prompt) => ({ label: `Ask Trailie to ${label}`, prompt });

/** Posts whose subject a title rule can't read. Future posts don't need an entry here. */
const BY_SLUG = {
  'kenai-fjords-from-anchorage-in-one-day-2027-seward-day-trip-guide': ask(
    'plan a Kenai Fjords day trip from Anchorage',
    'Plan a one-day Kenai Fjords trip from Anchorage in 2027, with realistic travel times and time on the water.'),
  'denali-national-park-2027-road-reopening-bus-guide-what-s-changed': ask(
    'plan a 3-day Denali trip',
    'Plan a 3-day Denali trip in 2027 that includes a bus ride on the park road, with realistic pacing and where to stay.'),
  'brooks-falls-from-anchorage-the-complete-2027-bear-viewing-guide': ask(
    'plan a Brooks Falls bear-viewing trip',
    'Plan a trip from Anchorage to see the bears at Brooks Falls in Katmai in 2027, with a backup day for weather.'),
  'what-a-7-day-alaska-national-parks-trip-actually-costs-in-2027': ask(
    'plan a 7-day Alaska trip on a budget',
    'Plan a 7-day Alaska national parks trip in 2027 and show me where I can keep costs down.'),
  'lake-tahoe-3-day-itinerary-beaches-hikes-camping-where-to-stay': ask(
    'plan a 3-day Lake Tahoe trip',
    'Plan a 3-day Lake Tahoe trip with beaches, hikes and where to stay, and keep the driving realistic.'),
  'is-the-national-park-annual-pass-worth-it-the-honest-math-2025': ask(
    'plan a trip to three or more parks',
    'Plan a road trip that visits at least three national parks, with realistic driving days, so I can decide if an annual pass is worth it.'),
  '7-cozy-small-town-escapes-that-define-autumn-magic': ask(
    'plan a small-town fall weekend',
    'Plan a fall weekend in a small town near a national park, with an easy walk and a scenic drive.'),
};

/** Subjects for posts that don't name a park, first match wins. */
const THEMES = [
  [/christmas|new year/i, ask('plan a Christmas or New Year park trip',
    'Help me pick a national park for a Christmas or New Year trip, then plan 3 days there with winter conditions in mind.')],
  [/thanksgiving/i, ask('plan a Thanksgiving park trip',
    'Help me pick a national park for Thanksgiving weekend, then plan 3 days there with short daylight in mind.')],
  [/labor day|memorial day|july 4|4th of july|fourth of july|long weekend/i, ask('plan a long weekend in a national park',
    'Help me pick a less crowded national park for a 3-day holiday weekend, then plan it day by day.')],
  [/packing|what to (pack|bring)/i, ask('plan a trip and packing list',
    'Help me pick a national park, then plan 3 days there and give me a packing list.')],
  [/reservation|permit|timed entry/i, ask('plan a trip and list what to book first',
    'Help me plan a 3-day national park trip and tell me which reservations or permits to book first.')],
  [/first[- ]tim/i, ask('pick your first national park',
    'Help me pick a national park for my first visit, then plan 3 easy days there.')],
  [/\b(fall|autumn)\b.*road trip|foliage road trip/i, ask('plan a fall foliage road trip',
    'Plan a fall foliage road trip with scenic drives, short walks and realistic driving days.')],
  [/\b(fall|autumn|foliage)\b/i, ask('plan a fall national park trip',
    'Help me pick a national park for a fall trip, then plan 3 days there.')],
  [/\bwinter\b/i, ask('plan a winter national park trip',
    'Help me pick a national park for a winter trip, then plan 3 days there.')],
  [/\bspring\b|wildflower/i, ask('plan a spring national park trip',
    'Help me pick a national park for a spring trip, then plan 3 days there.')],
  [/\b(summer|june|july|august|cooler)\b/i, ask('plan a cooler summer park trip',
    'Help me pick a national park that stays cooler in late summer, then plan 3 days there.')],
];

const GENERAL = ask('pick a park and plan your trip',
  'Help me pick a national park, then plan 3 days there with realistic pacing.');

function parkQuestion(parks, post, title) {
  const where = listParks(parks);
  const when = yearAhead(post);
  if (/packing|what to (pack|bring)/i.test(title)) {
    return ask(`plan a trip and packing list for ${where}`, `Plan a trip to ${where}${when} and give me a packing list for it.`);
  }
  if (/best time|when to (go|visit)|weather/i.test(title)) {
    return ask(`find the best time to visit ${where}`, `Help me pick the best time to visit ${where}${when}, then plan the trip day by day.`);
  }
  if (parks.length > 1) {
    const days = daysInTitle(title);
    const trip = days ? `${days}-day trip` : 'road trip';
    return ask(`plan ${article(trip)} ${trip} to ${where}`,
      `Plan ${article(trip)} ${trip} to ${where}${when}, with realistic travel times and where to stay.`);
  }
  const season = /\b(winter|spring|summer|fall|autumn)\b/i.exec(title)?.[1].toLowerCase();
  const days = daysInTitle(title) || DAYS_BY_NAME.get(parks[0]) || 3;
  const length = `${days < 1 ? 'half' : days}-day${season ? ` ${season}` : ''}`;
  return ask(`plan ${article(length)} ${length} ${where} trip`,
    `Plan ${article(length)} ${length} ${promptPark(parks)} trip${when} with the must-see stops, realistic pacing and where to stay.`);
}

function nightSkyQuestion(parks) {
  if (!parks.length) {
    return ask('plan a stargazing trip to a dark-sky park',
      'Help me pick a dark-sky national park for stargazing, then plan 3 days there around a new moon.');
  }
  const where = listParks(parks);
  return ask(`plan ${article(where)} ${where} astrophotography trip`,
    `Plan a 3-day ${promptPark(parks)} astrophotography trip around a new moon, with night-sky photo spots and where to stay.`);
}

/** Opens Trailie with the question typed in, not sent (existing `?ask=` behaviour). */
export const trailieAskHref = (prompt) => `/plan-ai?entry=new-trip&ask=${encodeURIComponent(prompt)}`;

/** @returns {{ label: string, prompt: string, href: string }} */
export function trailieAskForPost(post) {
  const title = String(post?.title || '');
  const tags = Array.isArray(post?.tags) ? post.tags : [];
  const titleParks = parksInTitle(title, tags);
  const nightSky = post?.category === 'astrophotography' || /astrophotograph|meteor|stargaz|milky way|dark sk/i.test(title);

  let question;
  if (Object.hasOwn(BY_SLUG, post?.slug || '')) question = BY_SLUG[post.slug];
  else if (nightSky) question = nightSkyQuestion(titleParks);
  else if (titleParks.length) question = parkQuestion(titleParks, post, title);
  else {
    const theme = THEMES.find(([pattern]) => pattern.test(title))?.[1];
    const tagged = theme ? [] : parkFromTags(tags);
    question = theme || (tagged.length ? parkQuestion(tagged, post, title) : GENERAL);
  }
  return { ...question, href: trailieAskHref(question.prompt) };
}

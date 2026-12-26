import parkCrowdFacts from '@/data/parkCrowdFacts.json';
import { monthCrowds } from '@/lib/crowdCalendar';
import { getParkPlanningSnapshot } from '@/lib/parkPlanningContent';
import { htmlToPlainText } from '@/utils/htmlUtils';
import { formatParkFeeCost, pickPrimaryEntranceFee } from '@/utils/parkVisitInfoUtils';

/**
 * What Compare may say about a park. Every value comes from the park's own data or from
 * TrailVerse's own list. Some API fields are filled in by a formula or by the type of park
 * (seasonal temperatures, lodging, food, wheelchair access, confidence, best months, crowds, and the
 * weather used when a source is down). Those are never shown.
 */

export const LOADING = { status: 'loading', value: 'Loading…' };
export const FAILED = { status: 'failed', value: 'Couldn’t load' };
export const NOT_LISTED = { status: 'none', value: 'Not listed' };

const fact = (value, note) => (note ? { status: 'ok', value, note } : { status: 'ok', value });

const plainText = (html) => htmlToPlainText(html).replace(/\s+/g, ' ').trim();

export function truncateText(text, maxLength) {
  if (!text) return '';
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1).trim()}…`;
}

/** "Zion National Park" → "Zion" */
export function compareParkName(fullName) {
  return (fullName || '')
    .replace(/\s+National (and State )?(Parks?|Monument|Preserve|Historical Park|Historic Site|Seashore|Lakeshore|Recreation Area|Memorial)\b.*$/i, '')
    .trim() || fullName || '';
}

function feeFact(park) {
  const fees = park.entranceFees;
  if (fees === undefined) return null;
  // The same as the park page: a park with no fee in the park service's list is free to enter
  if (Array.isArray(fees) && fees.length === 0) return fact('Free');
  const primary = pickPrimaryEntranceFee(fees);
  const cost = formatParkFeeCost(primary?.cost);
  if (!cost) return NOT_LISTED;
  const title = primary.title || '';
  const note = /reservation|motorcycle/i.test(title) ? title
    : /vehicle/i.test(title) ? 'per vehicle'
    : /per person/i.test(title) ? 'per person' : title;
  return fact(cost.replace(/\.00$/, ''), cost === 'Free' ? null : note);
}

/** The crowd calendar's best months, the same as "Best time" on park pages. */
function bestMonthsFact(park) {
  const months = parkCrowdFacts[park.parkCode?.toLowerCase()]?.bestTime;
  return months ? fact(months) : NOT_LISTED;
}

/** What this month is usually like, from the same visitor numbers as the crowd calendar. */
function crowdFact(park) {
  const crowds = monthCrowds(park.parkCode);
  return crowds ? fact(crowds) : NOT_LISTED;
}

function weatherFact(park) {
  const weather = park.weather;
  if (weather === undefined) return null;
  const temperature = weather?.current?.temp ?? weather?.current?.temperature;
  if (weather?.source === 'fallback' || typeof temperature !== 'number') return FAILED;
  return fact(`${Math.round(temperature)}°F`, weather.current.description || weather.current.condition);
}

/**
 * The park service lists activities from A to Z, so the first few said "Arts and Culture" for Zion
 * and left out hiking. What people go for comes first, in the order the MCP server uses.
 */
const VISITOR_ACTIVITIES = [
  'hiking', 'wildlife watching', 'scenic driving', 'camping', 'stargazing', 'paddling', 'kayaking', 'canoeing',
  'boating', 'boat tour', 'fishing', 'birdwatching', 'horseback riding', 'biking', 'swimming', 'snorkeling',
  'climbing', 'caving', 'snowshoeing', 'cross-country skiing', 'guided tours', 'junior ranger program',
  'museum exhibits', 'living history', 'picnicking',
];
const SIDE_ACTIVITIES = new Set([
  'arts and culture', 'auto and atv', 'cultural demonstrations', 'craft demonstrations', 'live music', 'shopping',
  'food', 'dining', 'gift shop and souvenirs', 'bookstore and park store', 'park film', 'theater', 'astronomy',
]);

export function topActivities(names) {
  const rank = (name) => {
    const lower = name.toLowerCase();
    const place = VISITOR_ACTIVITIES.indexOf(lower);
    if (place >= 0) return place;
    return SIDE_ACTIVITIES.has(lower) ? 200 : 100;
  };
  return [...new Set(names)].sort((a, b) => rank(a) - rank(b));
}

function activitiesFact(park) {
  const source = park.topActivities?.length ? park.topActivities : park.activities;
  if (source === undefined) return null;
  const names = (Array.isArray(source) ? source : [])
    .map((activity) => activity?.name || activity?.title || activity)
    .filter((name) => typeof name === 'string' && name);
  return names.length ? fact(topActivities(names).slice(0, 4).join(', ')) : NOT_LISTED;
}

function facilitiesFact(park) {
  const facilities = park.facilities;
  if (facilities === undefined) return null;
  const centers = facilities?.visitorCenters;
  const camping = facilities?.campgrounds ?? facilities?.camping;
  // The API's stand-in when the park service lists fail to load
  const isStandIn = centers?.locations?.[0] === 'Main Visitor Center'
    && camping?.locations?.[0] === 'Main Campground';
  if (typeof centers?.count !== 'number' || typeof camping?.count !== 'number' || isStandIn) return FAILED;
  const count = (n, one) => (n > 0 ? `${n} ${one}${n === 1 ? '' : 's'}` : `no ${one}s listed`);
  const text = `${count(centers.count, 'visitor center')}, ${count(camping.count, 'campground')}`;
  return fact(text.charAt(0).toUpperCase() + text.slice(1));
}

function parkingFact(lots, failed) {
  // The park service lists only some lots, so a count would mislead; the link opens what it does list
  if (Array.isArray(lots)) return lots.length ? fact('') : NOT_LISTED;
  return failed ? FAILED : LOADING;
}

function hoursFact(park) {
  if (park.operatingHours === undefined) return null;
  const text = plainText(park.operatingHours?.find((entry) => entry?.description)?.description);
  const sentence = text.match(/^.+?[.!?](?=\s+[A-Z]|$)/)?.[0] || text;
  return sentence ? fact(truncateText(sentence, 100)) : NOT_LISTED;
}

function nearbyCityFact(park) {
  const town = getParkPlanningSnapshot(park).baseTown;
  // Without a city the snapshot falls back to the state alone, which isn't a city
  return town?.includes(',') ? fact(town) : NOT_LISTED;
}

function aboutFact(park) {
  if (park.description === undefined) return null;
  const text = plainText(park.description);
  return text ? fact(text) : NOT_LISTED;
}

/** Rows read as the same only when every park has loaded and says the same thing. */
export function isSameRow(cells) {
  if (cells.length < 2 || cells.some((cell) => cell.status === 'loading')) return false;
  const [first, ...rest] = cells.map((cell) => `${cell.value}|${cell.note || ''}`);
  return rest.every((text) => text === first);
}

/**
 * @param {object[]} parks Selected parks, with the comparison data merged in where it loaded
 * @param {{ isLoading: boolean, parkingByCode?: object, parkingFailedByCode?: object }} state
 */
export function buildCompareRows(parks, { isLoading, parkingByCode = {}, parkingFailedByCode = {} }) {
  const missing = isLoading ? LOADING : FAILED;
  const row = (key, label, read, hint) => {
    const cells = parks.map((park) => read(park) ?? missing);
    return { key, label, hint, cells, same: isSameRow(cells) };
  };

  return [
    row('fee', 'Entrance fee', feeFact),
    row('bestMonths', 'Best time to visit', bestMonthsFact),
    row('crowds', 'Crowds this month', crowdFact),
    row('weather', 'Weather now', weatherFact),
    row('activities', 'Top activities', activitiesFact),
    row('facilities', 'Facilities', facilitiesFact),
    row('parking', 'Parking', (park) => parkingFact(parkingByCode[park.parkCode], parkingFailedByCode[park.parkCode])),
    row('hours', 'Hours', hoursFact),
    row('city', 'Nearby city', nearbyCityFact),
    row('about', 'About', aboutFact),
  ];
}

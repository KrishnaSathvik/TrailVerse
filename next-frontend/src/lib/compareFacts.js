import PARK_CROWD_SCORES from '@/data/parkCrowdScores.json';
import { getParkPlanningSnapshot } from '@/lib/parkPlanningContent';
import { htmlToPlainText } from '@/utils/htmlUtils';
import { formatParkFeeCost, pickPrimaryEntranceFee } from '@/utils/parkVisitInfoUtils';
import { summarizeCompareParking } from '@/utils/parkingUtils';

/**
 * What Compare may say about a park. Every value comes from the park's own data or from
 * TrailVerse's own list. Some API fields are filled in by a formula or by the type of park
 * (seasonal temperatures, lodging, food, wheelchair access, confidence, best months, and the
 * weather and crowds used when a source is down). Those are never shown.
 */

export const LOADING = { status: 'loading', value: 'Loading…' };
export const FAILED = { status: 'failed', value: 'Couldn’t load' };
export const NOT_LISTED = { status: 'none', value: 'Not listed' };

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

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

/** ['March','April','May','September'] → "March to May, September". Runs over the new year too. */
export function monthRanges(months = []) {
  const picked = MONTHS.map((month) => months.includes(month));
  if (picked.every(Boolean)) return 'January to December';
  const ranges = [];
  MONTHS.forEach((month, index) => {
    if (!picked[index] || picked[(index + 11) % 12]) return;
    let end = index;
    while (picked[(end + 1) % 12]) end += 1;
    ranges.push(end === index ? month : `${month} to ${MONTHS[end % 12]}`);
  });
  return ranges.join(', ');
}

function feeFact(park) {
  const fees = park.entranceFees;
  if (fees === undefined) return null;
  const primary = pickPrimaryEntranceFee(fees);
  const cost = formatParkFeeCost(primary?.cost);
  if (!cost) return NOT_LISTED;
  const title = primary.title || '';
  const note = /vehicle/i.test(title) && !/reservation|motorcycle/i.test(title) ? 'per vehicle' : title;
  return fact(cost.replace(/\.00$/, ''), cost === 'Free' ? null : note);
}

/** Open months with some visitors but no peak, the same rule as "Best time" on park pages. */
export function bestMonths(parkCode) {
  const scores = PARK_CROWD_SCORES[parkCode?.toLowerCase()] || [];
  const peak = Math.max(...scores);
  return MONTHS.filter((_, index) => scores[index] >= 2 && scores[index] <= 7 && scores[index] < peak);
}

function bestMonthsFact(park) {
  const months = monthRanges(bestMonths(park.parkCode));
  return months ? fact(months) : NOT_LISTED;
}

function crowdFact(park) {
  const crowd = park.crowdLevel;
  if (crowd === undefined) return null;
  return crowd?.level && crowd.source !== 'basic_model' ? fact(crowd.level) : FAILED;
}

function weatherFact(park) {
  const weather = park.weather;
  if (weather === undefined) return null;
  const temperature = weather?.current?.temp ?? weather?.current?.temperature;
  if (weather?.source === 'fallback' || typeof temperature !== 'number') return FAILED;
  return fact(`${Math.round(temperature)}°F`, weather.current.description || weather.current.condition);
}

function activitiesFact(park) {
  const source = park.topActivities?.length ? park.topActivities : park.activities;
  if (source === undefined) return null;
  const names = (Array.isArray(source) ? source : [])
    .map((activity) => activity?.name || activity?.title || activity)
    .filter((name) => typeof name === 'string' && name);
  return names.length ? fact([...new Set(names)].slice(0, 4).join(', ')) : NOT_LISTED;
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
  if (Array.isArray(lots)) {
    const { primaryLabel, liveNote } = summarizeCompareParking(lots);
    return fact(primaryLabel, liveNote);
  }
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

function ratingFact(park) {
  const reviews = park.reviews;
  if (reviews === undefined) return null;
  if (typeof reviews?.totalReviews !== 'number') return FAILED;
  if (reviews.totalReviews === 0) return fact('No TrailVerse reviews yet');
  if (typeof reviews.averageRating !== 'number') return FAILED;
  return fact(
    `${reviews.averageRating.toFixed(1)} from ${reviews.totalReviews} review${reviews.totalReviews === 1 ? '' : 's'}`
  );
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
    row('crowds', 'Crowds today', crowdFact, 'Estimate, not live counts'),
    row('weather', 'Weather now', weatherFact),
    row('activities', 'Top activities', activitiesFact),
    row('facilities', 'Facilities', facilitiesFact),
    row('parking', 'Parking', (park) => parkingFact(parkingByCode[park.parkCode], parkingFailedByCode[park.parkCode])),
    row('hours', 'Hours', hoursFact),
    row('city', 'Nearby city', nearbyCityFact),
    row('rating', 'Traveler rating', ratingFact),
    row('about', 'About', aboutFact),
  ];
}

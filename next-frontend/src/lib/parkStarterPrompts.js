/**
 * Park-aware welcome chips for /plan-ai, built from the park's own NPS record.
 *
 * This is UI copy selection, not travel reasoning:
 *  - the park must be a canonical park record (validated by the caller);
 *  - chips are QUESTIONS for Trailie, never answers, and state no facts
 *    beyond the park's name and its official NPS activity/topic tags;
 *  - which questions appear is decided by those tags (the NPS taxonomy), so
 *    there is no per-park prompt list to maintain;
 *  - no model call, and no data beyond what the app already fetches.
 *
 * Trailie answers the chosen question with its normal model-first runtime.
 */
import { promptRequestsLiveData } from '@/lib/trailieDemoPrompts';
import { suggestedDays } from '@/lib/parkVisitLength';

/**
 * Reusable question patterns keyed by official NPS activity or topic names.
 * Ordered most- to least-distinctive: tags almost every park has (Hiking,
 * Camping) sit last so they only fill a slot when nothing more specific exists.
 * Wildlife sits above glaciers/volcanoes so two landform chips (e.g. geothermal
 * and volcanoes) don't crowd out a different kind of experience.
 */
const TAG_PATTERNS = [
  { id: 'geothermal', topics: ['Geothermal', 'Hot Springs', 'Geysers'], icon: 'mapPin', text: (n) => `How should I plan a day around the geothermal areas in ${n}?` },
  { id: 'tidepools', activities: ['Tidepooling', 'Tide Pooling'], topics: ['Tide Pools', 'Tidepools', 'Tides'], icon: 'calendar', text: (n) => `How do I time a visit to the tide pools in ${n}?` },
  { id: 'caves', activities: ['Caving', 'Cave Tours'], topics: ['Caves, Caverns and Karst'], icon: 'mapPin', text: (n) => `What should I know before touring the caves at ${n}?` },
  { id: 'wildlife', activities: ['Wildlife Watching'], icon: 'mapPin', text: (n) => `Where are the best places to watch wildlife in ${n}?` },
  { id: 'glaciers', topics: ['Glaciers'], icon: 'mapPin', text: (n) => `What are good ways to see the glaciers in ${n}?` },
  { id: 'volcanoes', topics: ['Volcanoes'], icon: 'mapPin', text: (n) => `How can I see the volcanic landscapes in ${n}?` },
  { id: 'stargazing', activities: ['Stargazing', 'Astronomy'], topics: ['Dark Skies', 'Night Sky'], icon: 'sparkles', text: (n) => `Where are good stargazing spots in ${n}?` },
  { id: 'paddling', activities: ['Paddling', 'Kayaking', 'Canoeing', 'Boating', 'Boat Tour'], icon: 'mapPin', text: (n) => `What are the best ways to get out on the water at ${n}?` },
  { id: 'winter', activities: ['Snowshoeing', 'Cross-Country Skiing', 'Skiing', 'Snow Play'], icon: 'calendar', text: (n) => `What is there to do in ${n} in winter?` },
  { id: 'climbing', activities: ['Climbing', 'Rock Climbing'], icon: 'mapPin', text: (n) => `What should a climber know about ${n}?` },
  { id: 'scenic-drive', activities: ['Scenic Driving'], icon: 'mapPin', text: (n) => `Which scenic drives in ${n} are worth the time?` },
  { id: 'history', activities: ['Living History', 'Guided Tours', 'Museum Exhibits'], icon: 'sparkles', text: (n) => `What should I prioritize on a first visit to ${n}?` },
  { id: 'backcountry', activities: ['Backcountry Camping', 'Backcountry Hiking'], icon: 'calendar', text: (n) => `How do I plan a first backpacking trip in ${n}?` },
  { id: 'hiking', activities: ['Hiking', 'Front-Country Hiking'], icon: 'mapPin', text: (n) => `Which hikes in ${n} suit a moderate fitness level?` },
];

const TIMING = { id: 'timing', icon: 'calendar', text: (n) => `When is the best time of year to visit ${n}?` };
const ACCESS = { id: 'access', icon: 'compare', text: (n) => `Do I need any reservations or permits to visit ${n}?` };

const PARK_NAME_SUFFIX = /\s+(National Park(?:s)?(?: (?:and|&) Preserve)?|National (?:Historical Park|Historic Site|Monument|Preserve|Seashore|Lakeshore|Recreation Area|Memorial|Battlefield|Military Park)|National and State Parks)$/i;

/** "Yellowstone National Park" → "Yellowstone"; leaves names without a known suffix intact. */
export function shortParkLabel(fullName) {
  const name = typeof fullName === 'string' ? fullName.trim() : '';
  if (!name) return '';
  const short = name.replace(PARK_NAME_SUFFIX, '').trim();
  return short || name;
}

/** How long a first visit takes: the days needed guide's number for a national park, the designation for the rest. */
export function visitLengthPhrase(park) {
  const days = suggestedDays(park?.parkCode);
  if (days) return days < 1 ? 'a half-day visit to' : days === 1 ? 'a day visit to' : `a ${days}-day trip to`;
  const label = `${park?.designation || ''} ${park?.fullName || ''}`;
  if (/Scenic Trail|Historic Trail|Parkway/i.test(label)) return 'a few days on a section of';
  if (/National Park|National Preserve/i.test(label)) return 'a 3-day trip to';
  if (/Seashore|Lakeshore|Recreation Area|Monument|Historical Park|Military Park/i.test(label)) return 'a 1–2 day visit to';
  return 'a day visit to';
}

/**
 * Tolerant tag key: case, punctuation, "&"/"and", spacing and a trailing plural
 * "s" are ignored, so "Tide Pools", "tidepools" and "Tide-Pool" compare equal.
 * Tags that match no pattern are simply ignored (graceful fallback).
 */
export function tagKey(name) {
  if (typeof name !== 'string') return '';
  const key = name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  return key.length > 3 ? key.replace(/s$/, '') : key;
}

function tagNames(list) {
  return new Set((Array.isArray(list) ? list : [])
    .map((item) => (typeof item === 'string' ? item : item?.name))
    .map(tagKey)
    .filter(Boolean));
}

function matches(pattern, activities, topics) {
  return (pattern.activities || []).some((n) => activities.has(tagKey(n)))
    || (pattern.topics || []).some((n) => topics.has(tagKey(n)));
}

/** Which patterns a park's tags select (for coverage checks against live NPS data). */
export function matchedPatternIds(details) {
  const activities = tagNames(details?.activities);
  const topics = tagNames(details?.topics);
  return TAG_PATTERNS.filter((pattern) => matches(pattern, activities, topics)).map((p) => p.id);
}

/**
 * Four chips for a validated park. `details` is the park's full NPS record
 * (activities/topics); without it, the chips still work from name and
 * designation alone.
 *
 * @param {{ parkCode: string, fullName: string, designation?: string }} park canonical record
 * @param {{ activities?: Array, topics?: Array } | null} details
 * @returns {Array<{ id: string, icon: string, capability: string, text: string }>}
 */
export function getParkStarterPrompts(park, details = null) {
  const fullName = typeof park?.fullName === 'string' ? park.fullName.trim() : '';
  const code = typeof park?.parkCode === 'string' ? park.parkCode.toLowerCase() : '';
  if (!fullName || !code) return [];
  const short = shortParkLabel(fullName);

  const activities = tagNames(details?.activities);
  const topics = tagNames(details?.topics);
  const tagged = TAG_PATTERNS.filter((pattern) => matches(pattern, activities, topics));

  const chips = [{
    id: 'plan',
    icon: 'sparkles',
    capability: 'itinerary',
    text: `Plan ${visitLengthPhrase(park)} ${fullName} for first-time visitors`,
  }];
  // Two slots for what makes this park distinct; timing and access fill the rest.
  for (const pattern of tagged.slice(0, 2)) chips.push({ id: pattern.id, icon: pattern.icon, capability: 'discovery', text: pattern.text(short) });
  chips.push({ id: TIMING.id, icon: TIMING.icon, capability: 'timing', text: TIMING.text(short) });
  if (chips.length < 4) chips.push({ id: ACCESS.id, icon: ACCESS.icon, capability: 'logistics', text: ACCESS.text(short) });
  if (chips.length < 4) {
    chips.push({ id: 'explore', icon: 'mapPin', capability: 'discovery', text: `What are the highlights of ${short} for a first visit?` });
  }

  return chips.slice(0, 4)
    .filter((chip) => !promptRequestsLiveData(chip.text))
    .map((chip) => ({ ...chip, id: `park-${code}-${chip.id}` }));
}

/**
 * Resolve the `park` URL code against the canonical park list. Returns the
 * canonical record or null. The URL `name` is never used.
 */
export function resolveCanonicalPark(parkCode, allParks) {
  if (typeof parkCode !== 'string' || !Array.isArray(allParks)) return null;
  const code = parkCode.trim().toLowerCase();
  if (!/^[a-z]{4}$/.test(code)) return null;
  const park = allParks.find((p) => String(p?.parkCode || '').toLowerCase() === code);
  return park && typeof park.fullName === 'string' && park.fullName.trim() ? park : null;
}

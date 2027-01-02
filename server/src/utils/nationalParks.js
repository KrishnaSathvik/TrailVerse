/**
 * Which NPS records are national parks.
 *
 * NPS gives most national parks one of three designations. Two national parks
 * have a designation that doesn't say so: American Samoa (blank) and Redwood
 * ("National and State Parks"). A name match is not safe: it pulls in
 * Roosevelt Campobello International Park, Wolf Trap National Park for the
 * Performing Arts and National Parks of New York Harbor, none of which are
 * national parks.
 *
 * A park NPS adds later with the "National Park" designation is picked up
 * with no change here (as Chiricahua was in Oct 2026). One that NPS has not
 * renamed yet goes in utils/redesignatedParks.js.
 *
 * Keep in step with next-frontend/src/lib/nationalParks.js.
 */

const NATIONAL_PARK_DESIGNATIONS = new Set([
  'national park',
  'national park & preserve',
  'national park and preserve',
  'national parks',
]);

/** National parks whose NPS designation field doesn't say so. */
const NATIONAL_PARK_CODES_WITHOUT_DESIGNATION = new Set(['npsa', 'redw']);

/**
 * NPS records that stand for more than one national park.
 * Sequoia and Kings Canyon are two national parks in one record.
 */
const NATIONAL_PARKS_PER_RECORD = { seki: 2 };

function parkCodeOf(park) {
  return String(park?.parkCode || '').trim().toLowerCase();
}

function isNationalParkRecord(park) {
  if (!park) return false;
  if (NATIONAL_PARK_CODES_WITHOUT_DESIGNATION.has(parkCodeOf(park))) return true;
  const designation = String(park.designation || '').trim().toLowerCase();
  return NATIONAL_PARK_DESIGNATIONS.has(designation);
}

function filterNationalParks(parks) {
  return Array.isArray(parks) ? parks.filter(isNationalParkRecord) : [];
}

/** Number of national parks (not records): Sequoia and Kings Canyon count as two. */
function countNationalParks(parks) {
  return filterNationalParks(parks).reduce(
    (total, park) => total + (NATIONAL_PARKS_PER_RECORD[parkCodeOf(park)] || 1),
    0
  );
}

module.exports = {
  NATIONAL_PARK_DESIGNATIONS,
  NATIONAL_PARK_CODES_WITHOUT_DESIGNATION,
  NATIONAL_PARKS_PER_RECORD,
  isNationalParkRecord,
  filterNationalParks,
  countNationalParks,
};

'use strict';

const parkCrowdScores = require('../data/parkCrowdScores.json');
const parkCrowdFacts = require('../data/parkCrowdFacts.json');

/**
 * Best months for fewer people, one line per park, from the same files as the crowd calendar, the park pages and
 * Compare. Trailie always has the whole list, so the model decides when it matters and no wording switches it on.
 */
const PARK_MONTHS = Object.entries(parkCrowdScores)
  .map(([code, { name }]) => `${name}: ${parkCrowdFacts[code].bestTime}; busiest ${parkCrowdFacts[code].peakMonth}`)
  .sort()
  .join('\n');

const BEST_TIME_RULE = `When the traveler asks when to go to a national park on this list, give both answers and say which reason each one is for: the months with fewer people, exactly as listed, and the months that usually have the best weather, from your own knowledge. If some months are in both, say so. Then say which you would pick for this traveler and why. Never present one set as the only best time, and never call a month quiet because of its weather. The list already leaves out months with dangerous heat, storms, deep snow or a closed main road, so do not add other quiet months without saying what is wrong with them. If the traveler has already chosen dates, do not argue; mention how busy those months usually are only when it helps.`;

const PARK_MONTHS_REFERENCE = `BEST TIME TO VISIT
${BEST_TIME_RULE}
Months with fewer people, then the busiest month, from park visitor counts for 2021 to 2025:
${PARK_MONTHS}`;

module.exports = { PARK_MONTHS_REFERENCE, BEST_TIME_RULE };

/**
 * The crowd calendar's months, for the park comparison and Trailie. The numbers are monthly averages of the visitor
 * counts from 2021 to 2025, written by next-frontend/scripts/build-when-to-go-data.py.
 */
const parkCrowdScores = require('../data/parkCrowdScores.json');
const parkCrowdFacts = require('../data/parkCrowdFacts.json');

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const codeOf = (parkCode) => String(parkCode || '').toLowerCase();

function levelOf(score) {
  if (score <= 2) return 'Very Low';
  if (score <= 4) return 'Low';
  if (score <= 6) return 'Moderate';
  if (score <= 8) return 'High';
  return 'Very High';
}

/** How busy the park usually is in that month. Null for places without monthly counts here. */
function countedCrowdLevel(parkCode, date = new Date()) {
  const park = parkCrowdScores[codeOf(parkCode)];
  if (!park) return null;
  return {
    level: levelOf(park.scores[date.getMonth()]),
    month: MONTHS[date.getMonth()],
    source: 'visitor_counts',
    lastUpdated: new Date().toISOString(),
  };
}

/** Best months for fewer people, the same as on the calendar and the park's page. Null without monthly counts. */
function calendarBestTime(parkCode, date = new Date()) {
  const code = codeOf(parkCode);
  const park = parkCrowdScores[code];
  if (!park) return null;
  const { peakMonth, goodToKnow } = parkCrowdFacts[code];
  return {
    months: park.bestMonths.map((month) => MONTHS[month]),
    reasons: [`Fewer visitors than in ${peakMonth}, the busiest month`, ...(goodToKnow ? [goodToKnow] : [])],
    crowdLevel: countedCrowdLevel(code, date).level,
    weather: null,
    source: 'crowd_calendar',
    lastUpdated: new Date().toISOString(),
  };
}

module.exports = { countedCrowdLevel, calendarBestTime };

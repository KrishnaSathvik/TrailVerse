import parkCrowdFacts from '@/data/parkCrowdFacts.json';

/** How busy a park usually is in a month (0-11), in the crowd calendar's words. Null without a calendar. */
export function monthCrowds(parkCode, month = new Date().getMonth()) {
  return parkCrowdFacts[(parkCode || '').toLowerCase()]?.monthCrowds[month] || null;
}

/** True when this park has month-by-month data in /reports/when-to-go (all 65 national parks). */
export function hasCrowdCalendar(park) {
  const code = (park?.parkCode || '').toLowerCase();
  return Boolean(code && parkCrowdFacts[code]);
}

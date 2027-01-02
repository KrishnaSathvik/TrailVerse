import parkVisitFacts from '@/data/parkVisitFacts.json';

/** Days for a first visit, as in the days needed guide and on the park's page (0.5 = half a day). Null when unknown. */
export function suggestedDays(parkCode) {
  return parkVisitFacts[String(parkCode || '').toLowerCase()]?.days ?? null;
}

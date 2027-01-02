/**
 * Landing "new park" spotlight — shown as the first "Start exploring" card.
 * Facts are from the NPS announcement (see docs/research/ocmulgee-mounds-national-park-2026.md).
 */
export const NEW_PARK_SPOTLIGHT = {
  parkCode: 'ocmu',
  fullName: 'Ocmulgee Mounds National Park',
  states: 'GA',
  badge: 'New · 65th national park',
  // NPS photo "Great Temple and Lesser Temple Mound" (NPS API images for ocmu).
  image:
    'https://www.nps.gov/common/uploads/structured_data/3C797774-1DD8-B71B-0B2DA9E973C5AD89.jpg',
  imageAlt: 'Two flat-topped grassy mounds, the taller one with stairs to the top, above a field and a line of trees',
  /** The spotlight stops rendering after this date (UTC). */
  showUntil: '2027-03-31T23:59:59Z',
};

export function isNewParkSpotlightActive(now = new Date()) {
  return now.getTime() <= Date.parse(NEW_PARK_SPOTLIGHT.showUntil);
}

/**
 * Featured cards for "Start exploring": while the spotlight is active the new
 * park leads and the last default pick drops so the grid stays 3×2.
 */
export function withNewParkSpotlight(featuredParks, allParks, now = new Date()) {
  if (!isNewParkSpotlightActive(now)) return featuredParks;
  const live = allParks.find((park) => park.parkCode === NEW_PARK_SPOTLIGHT.parkCode) || {};
  const { parkCode, fullName, states, badge, image, imageAlt } = NEW_PARK_SPOTLIGHT;
  const card = { ...live, parkCode, fullName: live.fullName || fullName, states: live.states || states, badge, image, imageAlt };
  return [card, ...featuredParks.filter((park) => park.parkCode !== parkCode)].slice(0, featuredParks.length);
}

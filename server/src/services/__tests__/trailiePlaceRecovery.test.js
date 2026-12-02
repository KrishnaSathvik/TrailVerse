'use strict';
const { buildPlaceRecovery, requiredPlaceRecoveryIssues } = require('../trailiePlaceRecovery');
const { normalizeEvidenceLocation } = require('../../utils/trailieCanonicalLocation');
const NOW = new Date('2026-10-16T12:00:00Z');
function identity(name, requestedName, id = 'place:second') {
  return normalizeEvidenceLocation({ evidenceId: id, topic: 'activities', claim: { identity: id,
    normalizedValue: { name, requestedName, providerSource: 'google', latitude: 40, longitude: -110 } },
    source: { provider: 'named_place', sourceClass: 'commercial_structured' },
    observation: { observedAt: NOW.toISOString(), expiresAt: '2026-10-17T12:00:00Z' } });
}
test.each([
  ['Bryce', 'Bryce Canyon National Park'], ['Portland', 'Portland, Maine'], ['Harbor Hotel', 'Harbor Hotel Downtown'],
])('confirmed alias %s remains required after canonicalization', (requested, canonical) => {
  const recovery = buildPlaceRecovery({ unresolved: [{ place: requested }], travelerText: `Visit ${requested}`, now: NOW });
  const row = identity(canonical, requested);
  const plan = { days: [{ stops: [{ name: canonical, canonicalPlaceId: row.claim.identity }] }] };
  expect(requiredPlaceRecoveryIssues(recovery, plan, [row], NOW)).toEqual([]);
  expect(requiredPlaceRecoveryIssues(recovery, { days: [] }, [row], NOW)).toEqual(['traveler_required_place_unresolved']);
  for (const change of [r => { r.claim.normalizedValue.alternativeFor = requested; },
    r => { r.observation.expiresAt = '2020-01-01'; }, r => { r.source.provider = 'tavily'; }]) {
    const invalid = structuredClone(row); change(invalid);
    expect(requiredPlaceRecoveryIssues(recovery, plan, [invalid], NOW)).toEqual(['traveler_required_place_unresolved']);
  }
  expect(requiredPlaceRecoveryIssues(recovery, plan, [row, identity(canonical, requested, 'other')], NOW)).toEqual(['traveler_required_place_unresolved']);
});
test('a destination is represented by its official activity, never just overview prose', () => {
  const row = identity('Second National Park', null, 'nps:park:second');
  row.source = { provider: 'nps', sourceClass: 'official_owner' };
  row.topic = 'destination_identity'; row.claim.normalizedValue.identityAliases = ['Second'];
  const activity = identity('Lake walk', null, 'walk');
  activity.claim.normalizedValue.destinationId = row.claim.identity;
  const recovery = buildPlaceRecovery({ unresolved: [{ place: 'Second' }], travelerText: 'Visit Second', now: NOW });
  expect(requiredPlaceRecoveryIssues(recovery, { days: [{ stops: [{ name: 'Lake walk', evidenceRef: 'walk' }] }] }, [row, activity], NOW)).toEqual([]);
  expect(requiredPlaceRecoveryIssues(recovery, { intro: 'Visit Second', days: [] }, [row, activity], NOW)).toEqual(['traveler_required_place_unresolved']);
});

test('a confirmed hotel survives folding into the overnight base; an outing does not', () => {
  const row = identity('Harbor Hotel Downtown', 'Harbor Hotel');
  row.claim.normalizedValue.placeKind = 'lodging';
  const recovery = buildPlaceRecovery({ unresolved: [{ place: 'Harbor Hotel' }], travelerText: 'Stay at Harbor Hotel', now: NOW });
  const plan = { days: [{ overnightLocation: 'Harbor Hotel Downtown', stops: [] }] };
  expect(requiredPlaceRecoveryIssues(recovery, plan, [row], NOW)).toEqual([]);
  row.claim.normalizedValue.placeKind = 'attraction';
  expect(requiredPlaceRecoveryIssues(recovery, plan, [row], NOW)).toEqual(['traveler_required_place_unresolved']);
});

describe('a traveler-required place kept as an explicit experience block', () => {
  // Shape seen in the 2026-12-01 Glacier MCP 422: "Highline Trail" was unresolved and
  // the corrected plan kept it as a non-spatial experience labelled without the word "Trail".
  const travelerText = 'We want Going-to-the-Sun Road, the Highline Trail and the Grinnell Glacier hike.';
  const recovery = buildPlaceRecovery({ unresolved: [{ place: 'Highline Trail' }], travelerText, now: NOW });
  const planWith = (block) => ({ days: [{ stops: [], dayStructure: { blocks: [{ kind: 'transfer', label: 'Drive to Logan Pass', note: 'Early start', stopIds: [] }, block] } }] });
  const experience = (label, note = 'Weather-dependent; no verified route.') => ({ kind: 'experience', label, note, stopIds: [] });

  test('the requirement still applies', () => {
    expect(recovery.failedPlaces).toEqual([expect.objectContaining({ name: 'Highline Trail', provenance: 'traveler_required_place' })]);
  });

  test.each([
    ['Highline Trail out-and-back'],
    ['Highline hike from Logan Pass'],
    ['Highline out-and-back (weather permitting)'],
  ])('label "%s" represents it', (label) => {
    expect(requiredPlaceRecoveryIssues(recovery, planWith(experience(label)), [], NOW)).toEqual([]);
  });

  test('the full name in the note also represents it', () => {
    expect(requiredPlaceRecoveryIssues(recovery, planWith(experience('Big alpine day', 'Hike the Highline Trail as far as conditions allow.')), [], NOW)).toEqual([]);
  });

  test.each([
    ['Avalanche Lake hike'],
    ['Alpine trail hike'],
    ['Scenic loop walk'],
  ])('an experience about something else ("%s") does not', (label) => {
    expect(requiredPlaceRecoveryIssues(recovery, planWith(experience(label)), [], NOW)).toEqual(['traveler_required_place_unresolved']);
  });

  test('a partial name in the note does not; the label is the block identity', () => {
    expect(requiredPlaceRecoveryIssues(recovery, planWith(experience('Alpine day', 'Highline views if open.')), [], NOW)).toEqual(['traveler_required_place_unresolved']);
  });

  test('a non-experience block naming it does not count', () => {
    const plan = { days: [{ stops: [], dayStructure: { blocks: [{ kind: 'transfer', label: 'Drive toward the Highline', note: 'n', stopIds: [] }] } }] };
    expect(requiredPlaceRecoveryIssues(recovery, plan, [], NOW)).toEqual(['traveler_required_place_unresolved']);
  });

  test('a name made only of generic words needs its full form', () => {
    const generic = buildPlaceRecovery({ unresolved: [{ place: 'The Loop' }], travelerText: 'Do The Loop', now: NOW });
    expect(requiredPlaceRecoveryIssues(generic, planWith(experience('Loop')), [], NOW)).toEqual(['traveler_required_place_unresolved']);
    expect(requiredPlaceRecoveryIssues(generic, planWith(experience('The Loop walk')), [], NOW)).toEqual([]);
  });

  test('a name whose only distinctive word is a landform needs its full form', () => {
    const lake = buildPlaceRecovery({ unresolved: [{ place: 'Lake Trail' }], travelerText: 'We want the Lake Trail', now: NOW });
    expect(requiredPlaceRecoveryIssues(lake, planWith(experience('Avalanche Lake swim')), [], NOW)).toEqual(['traveler_required_place_unresolved']);
    expect(requiredPlaceRecoveryIssues(lake, planWith(experience('Lake Trail morning walk')), [], NOW)).toEqual([]);
  });

  test('a distinctive name with a landform word still shortens ("Grinnell Glacier Trail")', () => {
    const grinnell = buildPlaceRecovery({ unresolved: [{ place: 'Grinnell Glacier Trail' }], travelerText: 'Hike the Grinnell Glacier Trail', now: NOW });
    expect(requiredPlaceRecoveryIssues(grinnell, planWith(experience('Grinnell Glacier hike')), [], NOW)).toEqual([]);
    expect(requiredPlaceRecoveryIssues(grinnell, planWith(experience('Glacier viewpoint stop')), [], NOW)).toEqual(['traveler_required_place_unresolved']);
  });
});

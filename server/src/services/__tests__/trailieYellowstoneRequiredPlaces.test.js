'use strict';
// End-to-end research path for the 2026-12 Yellowstone failures: the traveler
// required Artist Point and West Thumb Geyser Basin, and the planner put both
// stays with their dates into one lodging string.
const { createNamedPlaceEvidenceProvider } = require('../providers/namedPlaceEvidenceProvider');
const { createEvidenceBroker } = require('../evidenceBrokerService');
const { createSimpleTravelTools } = require('../trailieTravelData');

const NOW = new Date('2026-12-11T12:00:00Z');
const yell = { source: 'nps', parkCode: 'yell', sourceId: 'nps:park:yell', name: 'Yellowstone National Park', shortName: 'Yellowstone',
  country: 'US', states: ['WY', 'MT', 'ID'], latitude: 44.6, longitude: -110.5, sourceUrl: 'https://www.nps.gov/yell/index.htm' };
const official = (title, id, lat, lng) => ({ name: title, place_id: `nps:place:${id}`, types: ['point_of_interest'], officialParkCode: 'yell',
  officialUrl: `https://www.nps.gov/places/000/${id}.htm`, address_components: [{ short_name: 'US', types: ['country'] }], formatted_address: 'WY, MT, ID',
  geometry: { location: { lat, lng } } });
const records = [
  official('Grand Canyon of the Yellowstone - Artist Point', 'artist-point', 44.7203, -110.4794),
  official('West Thumb Geyser Basin Trailhead', 'west-thumb-trailhead', 44.4167, -110.5735),
  official('Hayden Valley', 'hayden-valley', 44.65, -110.45),
];

function tools(lookup = jest.fn(async () => [])) {
  const named = createNamedPlaceEvidenceProvider({ lookup, catalog: {}, now: () => NOW, officialLookup: async () => records, onDiagnostic: () => {} });
  const broker = createEvidenceBroker({ providers: [named], now: () => NOW, refreshHashSecret: 'offline-identity-test', recordRefreshEvent: async () => {},
    acquireLease: async () => { throw Error('ephemeral only'); }, releaseLease: async () => { throw Error('ephemeral only'); } });
  const travel = createSimpleTravelTools({ broker, now: () => NOW,
    destinationResolver: async () => ({ entityId: 'nps:park:yell', displayName: 'Yellowstone National Park', destinationAnchors: [yell], administrativeRegions: [{ code: 'WY' }] }) });
  return { lookup, travel };
}
const lodging = 'Fishing Bridge RV Park June 20–23; Old Faithful Inn June 23–24';
const args = { destination: 'Yellowstone National Park', question: 'Plan 3 days', topics: [],
  places: ['Artist Point', 'West Thumb Geyser Basin', 'Hayden Valley'], context: { lodging } };
const ctx = { requestId: 'yell-required', userMessage: `3 days in Yellowstone. Must see Artist Point and West Thumb Geyser Basin. Lodging: ${lodging}.` };

test('Artist Point resolves to the official NPS place; the stay string is resolved place by place', async () => {
  const { lookup, travel } = tools();
  const result = await travel.execute('read_travel', args, ctx);
  const byName = Object.fromEntries(result.namedPlaceResolutions.map(row => [row.requestedName, row]));
  expect(Object.keys(byName)).toEqual(['Artist Point', 'West Thumb Geyser Basin', 'Hayden Valley', 'Fishing Bridge RV Park', 'Old Faithful Inn']);
  expect(byName['Artist Point']).toMatchObject({ status: 'resolved', canonicalPlaceId: 'nps:place:artist-point', mapEligible: true });
  expect(byName['Hayden Valley']).toMatchObject({ status: 'resolved', canonicalPlaceId: 'nps:place:hayden-valley' });
  // No official record is the basin itself, and its trailhead is not it by name:
  // only the structured place lookup may still ground it.
  expect(byName['West Thumb Geyser Basin'].status).toBe('unresolved');
  const queries = lookup.mock.calls.map(([query]) => query);
  expect(queries).toEqual(expect.arrayContaining(['West Thumb Geyser Basin', 'Fishing Bridge RV Park', 'Old Faithful Inn']));
  expect(queries).not.toContain('Artist Point');
  expect(queries.some(query => /June/.test(query))).toBe(false);
  expect(JSON.stringify(result.unresolved)).not.toContain('June');
  expect(result.namedPlaceDiagnostics.some(row => /June|;/.test(row.inputName))).toBe(false);
});

test('Dec 16: Google listing West Thumb twice a short walk apart pins one stop, not an unresolved experience', async () => {
  const listing = (id, types, lat) => ({ name: 'West Thumb Geyser Basin', place_id: id, types, formatted_address: 'Wyoming',
    address_components: [{ short_name: 'US', types: ['country'] }, { short_name: 'WY', types: ['administrative_area_level_1'] }],
    geometry: { location: { lat, lng: -110.5745 } } });
  const lookup = jest.fn(async query => query === 'West Thumb Geyser Basin'
    ? [listing('ChIJ5VEPQUf6UVMRQQb4a6gYd_k', ['tourist_attraction', 'point_of_interest', 'establishment'], 44.4187),
      listing('ChIJSYRnLz_6UVMREEw4MzT4dCI', ['establishment'], 44.42005)]
    : []);
  const { travel } = tools(lookup);
  const result = await travel.execute('read_travel', args, ctx);
  const westThumb = result.namedPlaceResolutions.find(row => row.requestedName === 'West Thumb Geyser Basin');
  expect(westThumb).toMatchObject({ status: 'resolved', mapEligible: true, canonicalPlaceId: 'google:place:ChIJ5VEPQUf6UVMRQQb4a6gYd_k', alternatives: [] });
  // The official trailhead is still not the basin by name.
  expect(westThumb.canonicalPlaceId).not.toBe('nps:place:west-thumb-trailhead');
});

describe('the Dec 11 plan_trip 422 (traveler_required_place_unresolved)', () => {
  const { createSimpleRuntime } = require('../trailieSimpleRuntime');
  const { stubMemoryVerifier } = require('../../../tests/helpers/memoryAuthority');
  const { normalizeEvidenceLocation } = require('../../utils/trailieCanonicalLocation');
  const generation = value => ({ completionStatus: 'completed', outputText: '', toolCalls: [], provider: 'openai', model: 'gpt-6-sol', costStatus: 'priced', costUsd: 0, ...value });
  const proposal = input => generation({ toolCalls: [{ id: 'call-1', name: 'propose_trip_update', input }] });
  const place = normalizeEvidenceLocation({ evidenceId: 'hayden', entityId: 'nps:place:hayden-valley', topic: 'activities',
    claim: { identity: 'nps:place:hayden-valley', normalizedValue: { name: 'Hayden Valley', latitude: 44.65, longitude: -110.45 } },
    source: { provider: 'nps', sourceClass: 'official_owner', url: 'https://www.nps.gov/places/000/hayden-valley.htm' },
    observation: { observedAt: NOW.toISOString(), expiresAt: '2026-12-12T12:00:00Z' }, quality: { authorityClass: 'official_owner', conflictStatus: 'none' } });
  const day = (n, overnightLocation, experience) => ({ id: `d${n}`, dayNumber: n, label: `Day ${n}`, overnightLocation,
    stops: n === 1 ? [{ id: 's1', order: 1, type: 'viewpoint', name: 'Hayden Valley', note: '', why: '', startTime: '', timeWindow: 'Morning', duration: 60, evidenceRef: 'hayden' }] : [],
    dayStructure: { type: 'rest', startPeriod: 'morning', endPeriod: 'evening', summary: 'An easy day.', blocks: [
      n === 1 ? { kind: 'outing', periods: ['morning'], label: 'Wildlife', note: 'Watch from pullouts.', stopIds: ['s1'] }
        : { kind: 'experience', periods: ['morning'], label: experience, note: 'Route and access unconfirmed.', stopIds: [] },
      ...(n === 3 ? [{ kind: 'transfer', periods: ['midday', 'afternoon'], label: 'Move to Old Faithful', note: 'Drive time not measured.', stopIds: [] }] : []),
      { kind: 'downtime', periods: n === 3 ? ['evening'] : ['midday', 'evening'], label: 'Rest', note: 'Lunch, rest and dinner.', stopIds: [] }] } });
  const plan = () => ({ parkName: 'Yellowstone National Park', intro: 'Three easy days.', days: [
    day(1, 'Fishing Bridge RV Park'), day(2, 'Fishing Bridge RV Park', 'Artist Point'), day(3, 'Old Faithful Inn', 'West Thumb Geyser Basin')] });

  test('stays named as overnight bases satisfy the requirement and the plan is saved', async () => {
    const model = jest.fn().mockResolvedValueOnce(proposal({ response: 'Trip', plan: { ...plan(), days: [] } }))
      .mockResolvedValueOnce(proposal({ response: 'Your Yellowstone trip.', plan: plan() }));
    const travelTools = { definitions: [], execute: jest.fn(), finalizeProposal: jest.fn(async () => ({ evidence: [place],
      unresolved: [{ place: 'Artist Point' }, { place: 'West Thumb Geyser Basin' }, { place: lodging }] })) };
    const run = createSimpleRuntime({ model, travelTools, verifyMemory: stubMemoryVerifier(), now: () => NOW });
    const result = await run({ message: ctx.userMessage });
    expect(result.telemetry.mutationIssues).not.toContain('traveler_required_place_unresolved');
    expect(result.status).toBe('complete');
    expect(result.telemetry.mutationAccepted).toBe(true);
    expect(result.telemetry.placeRecovery.failedPlaces.map(p => p.name)).toEqual(['Artist Point', 'West Thumb Geyser Basin', 'Fishing Bridge RV Park', 'Old Faithful Inn']);
  });
});

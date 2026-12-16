'use strict';
// Production 2026-12-11/16 (Yellowstone): traveler-required "Artist Point" and
// "West Thumb Geyser Basin" never became pinned stops, and a stay note passed as one
// place name ("Fishing Bridge RV Park June 20–23; Old Faithful Inn June 23–24") left a
// required place that no plan could represent, so plan_trip returned 422.
const { createNamedPlaceEvidenceProvider } = require('../providers/namedPlaceEvidenceProvider');
const { buildPlaceRecovery, requiredPlaceRecoveryIssues } = require('../trailiePlaceRecovery');
const { placeNameParts } = require('../../utils/placeNameParts');

const yell = { source: 'nps', parkCode: 'yell', sourceId: 'nps:park:yell', name: 'Yellowstone National Park', shortName: 'Yellowstone', country: 'US', states: ['WY', 'MT', 'ID'] };
const official = (title, id, lat = 44.72, lng = -110.48) => ({ name: title, place_id: `nps:place:${id}`, types: ['point_of_interest'], officialParkCode: 'yell',
  officialUrl: `https://www.nps.gov/places/000/${id}.htm`, address_components: [{ short_name: 'US', types: ['country'] }], formatted_address: 'WY, MT, ID',
  geometry: { location: { lat, lng } } });
// Official /places titles as NPS publishes them for these features.
const yellowstoneRecords = [
  official('Grand Canyon of the Yellowstone - Artist Point', 'grand-canyon-of-the-yellowstone-artist-point', 44.7203, -110.4794),
  official('Artist Point Vault Toilets', 'artist-point-vault-toilets', 44.7199, -110.4786),
  official('West Thumb Geyser Basin Trailhead', 'west-thumb-geyser-basin-trailhead', 44.4167, -110.5735),
  official('Grand Prismatic Spring', 'grand-prismatic-spring', 44.5251, -110.8382),
  official('Lamar Valley - Wolf Watching', 'wolf', 44.869164, -110.166472),
];
const resolve = async (name, records = yellowstoneRecords, lookup = jest.fn(async () => [])) => {
  const p = createNamedPlaceEvidenceProvider({ catalog: {}, lookup, officialLookup: async () => records, onDiagnostic: () => {} });
  const request = p.buildRequest({ entity: { displayName: name }, queryProvenance: { destinationAnchors: [yell], contextualRegions: [{ code: 'WY' }] } });
  const result = await p.fetch(request);
  return { result, lookup, rows: result.raw ? p.normalize(result.raw, request, result.metadata) : [] };
};

describe('official "<feature> - <place>" records are that place', () => {
  test('Artist Point resolves to its official NPS record without Google', async () => {
    const { result, lookup, rows } = await resolve('Artist Point');
    expect(lookup).not.toHaveBeenCalled();
    expect(result.raw).toMatchObject({ canonicalId: 'nps:place:grand-canyon-of-the-yellowstone-artist-point', source: 'nps', name: 'Artist Point' });
    expect(rows[0]).toMatchObject({ source: { sourceClass: 'official_owner' }, claim: { status: 'resolved_place_identity',
      normalizedValue: { name: 'Artist Point', requestedName: 'Artist Point', latitude: 44.7203, longitude: -110.4794 } } });
  });
  test('an exact official title still wins over a sub-place title', async () => {
    const { result } = await resolve('Artist Point', [...yellowstoneRecords, official('Artist Point', 'exact', 44.7, -110.4)]);
    expect(result.raw.canonicalId).toBe('nps:place:exact');
  });
  test('two official records with the same sub-place name stay unresolved officially', async () => {
    const lookup = jest.fn(async () => []);
    const { result } = await resolve('Artist Point', [...yellowstoneRecords, official('Mount Example - Artist Point', 'other', 45, -111)], lookup);
    expect(result.raw).toBeNull();
    expect(lookup).toHaveBeenCalled();
  });
  test('a one-word caption after the separator is not a place name', async () => {
    const lookup = jest.fn(async () => []);
    const { result } = await resolve('Overlook', [official('Grand Prismatic Spring - Overlook', 'gp-overlook')], lookup);
    expect(result.raw).toBeNull();
  });
  test('West Thumb Geyser Basin is never its trailhead by name; the structured place lookup still runs', async () => {
    const lookup = jest.fn(async () => []);
    const { result } = await resolve('West Thumb Geyser Basin', yellowstoneRecords, lookup);
    expect(result.raw).toBeNull();
    expect(lookup).toHaveBeenCalledWith('West Thumb Geyser Basin', expect.anything());
  });
});

describe('stay notes and lists in a place name', () => {
  test.each([
    ['Fishing Bridge RV Park June 20–23; Old Faithful Inn June 23–24', ['Fishing Bridge RV Park', 'Old Faithful Inn']],
    ['Old Faithful Inn (June 23-24)', ['Old Faithful Inn']],
    ['Lake Lodge, Jun 20 to Jun 22, 2027', ['Lake Lodge']],
    ['June 20–23: Canyon Lodge', ['Canyon Lodge']],
    ['Grant Village 2 nights', ['Grant Village']],
    ['Old Faithful Inn 2026-06-23 to 2026-06-24', ['Old Faithful Inn']],
  ])('%s', (name, parts) => expect(placeNameParts(name)).toEqual(parts));
  test.each(['Artist Point', 'West Thumb Geyser Basin', 'Fourth of July Pass', 'May Lake', 'Camp 4', 'Mt. Rainier',
    'Grand Canyon of the Yellowstone - Artist Point', 'Mammoth Hot Springs & Terraces'])('a real name is unchanged: %s', name => {
    expect(placeNameParts(name)).toEqual([name]);
  });
});

describe('a combined stay string never becomes an unrepresentable required place', () => {
  const NOW = new Date('2026-12-11T12:00:00Z');
  const combined = 'Fishing Bridge RV Park June 20–23; Old Faithful Inn June 23–24';
  const travelerText = `3 days in Yellowstone. Must see Artist Point and West Thumb Geyser Basin. Lodging: ${combined}.`;
  const recovery = buildPlaceRecovery({ unresolved: [{ place: combined }], travelerText, now: NOW });
  const day = (overnightLocation, blocks = []) => ({ overnightLocation, stops: [], dayStructure: { blocks } });

  test('each stay is protected on its own', () => {
    expect(recovery.failedPlaces.map(p => [p.name, p.provenance])).toEqual([
      ['Fishing Bridge RV Park', 'traveler_required_place'], ['Old Faithful Inn', 'traveler_required_place']]);
  });
  test('overnight bases naming the stays represent them', () => {
    const plan = { days: [day('Fishing Bridge RV Park'), day('Fishing Bridge RV Park'), day('Old Faithful Inn')] };
    expect(requiredPlaceRecoveryIssues(recovery, plan, [], NOW)).toEqual([]);
    expect(requiredPlaceRecoveryIssues(recovery, { days: [day('Fishing Bridge RV Park')] }, [], NOW)).toEqual(['traveler_required_place_unresolved']);
  });
  test('an outing cannot hide in an overnight base', () => {
    const outing = buildPlaceRecovery({ unresolved: [{ place: 'Artist Point' }], travelerText, now: NOW });
    expect(requiredPlaceRecoveryIssues(outing, { days: [day('Artist Point')] }, [], NOW)).toEqual(['traveler_required_place_unresolved']);
  });
});

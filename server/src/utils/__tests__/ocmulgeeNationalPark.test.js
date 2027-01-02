'use strict';

/**
 * Ocmulgee Mounds National Historical Park became Ocmulgee Mounds National Park
 * (the 65th national park) on Dec 30, 2026. The NPS code `ocmu` is unchanged, and
 * the NPS API kept returning the old name after the law was signed.
 */

const {
  extractAllParksFromMessage,
  getParkIdentityByCode,
  setDynamicMapForTests,
  clearDynamicMapForTests,
} = require('../parkExtractor');
const { resolveDestinationsFromMessage } = require('../genericDestinationResolver');
const { withCurrentParkNames } = require('../redesignatedParks');
const { countNationalParks } = require('../nationalParks');

const OLD_NAME = 'Ocmulgee Mounds National Historical Park';
const NEW_NAME = 'Ocmulgee Mounds National Park';
const oldRecord = () => ({
  parkCode: 'ocmu',
  fullName: OLD_NAME,
  designation: 'National Historical Park',
  description: `Welcome to ${OLD_NAME}.`,
  latitude: '32.83816576',
  longitude: '-83.60224853',
});

describe('renaming NPS records that still have the old name', () => {
  test('the park record becomes a national park and is counted as one', () => {
    const acadia = { parkCode: 'acad', fullName: 'Acadia National Park', designation: 'National Park' };
    const parks = withCurrentParkNames([acadia, oldRecord()]);
    expect(parks[0]).toBe(acadia);
    expect(parks[1]).toMatchObject({ fullName: NEW_NAME, designation: 'National Park', description: `Welcome to ${NEW_NAME}.` });
    expect(countNationalParks(parks)).toBe(2);
  });

  test('parks named inside other records are renamed, and NPS text is left as written', () => {
    const trail = { title: 'Main Trail', shortDescription: `A walk in ${OLD_NAME}`, relatedParks: [oldRecord()] };
    const activity = { name: 'Hiking', parks: [oldRecord()] };
    const [renamedTrail, renamedActivity] = withCurrentParkNames([trail, activity]);
    expect(renamedTrail.relatedParks[0].fullName).toBe(NEW_NAME);
    expect(renamedTrail.shortDescription).toBe(trail.shortDescription);
    expect(renamedActivity.parks[0].fullName).toBe(NEW_NAME);
  });

  test('a record NPS has updated passes through untouched', () => {
    const updated = { parkCode: 'ocmu', fullName: NEW_NAME, designation: 'National Park', description: `Formerly ${OLD_NAME}.` };
    expect(withCurrentParkNames([updated])[0]).toBe(updated);
    expect(withCurrentParkNames(undefined)).toBeUndefined();
  });

  test('every NPS answer goes through the rename', async () => {
    const { NPSService } = require('../../services/npsService');
    const service = new NPSService({ apiKey: 'test-key' });
    service.api.defaults.adapter = async (config) => ({
      data: { total: '1', data: [oldRecord()] }, status: 200, statusText: 'OK', headers: {}, config,
    });
    const response = await service.api.get('/parks');
    expect(response.data.data[0].fullName).toBe(NEW_NAME);
  });
});

describe('Ocmulgee Mounds (ocmu) in Trailie', () => {
  afterEach(() => clearDynamicMapForTests());

  describe.each([
    ['no dynamic map', null],
    ['the NPS catalog under the new name', ['ocmulgee mounds national park', 'ocmulgee mounds']],
    ['a catalog from before the rename', ['ocmulgee mounds national historical park', 'ocmulgee mounds']],
  ])('with %s', (_label, keys) => {
    beforeEach(() => {
      clearDynamicMapForTests();
      if (keys) setDynamicMapForTests(keys.map((key) => ({ key, code: 'ocmu', lat: 32.838, lon: -83.602 })));
    });

    test.each([
      'Plan 1 day in Ocmulgee Mounds',
      `Plan 1 day at ${NEW_NAME}`,
      `Plan 1 day at ${OLD_NAME}`,
    ])('%s → ocmu', (message) => {
      expect(extractAllParksFromMessage(message).map((p) => p.parkCode)).toEqual(['ocmu']);
      const destinations = resolveDestinationsFromMessage(message);
      expect(destinations).toHaveLength(1);
      expect(destinations[0]).toMatchObject({ parkCode: 'ocmu', entityType: 'national_park', status: 'resolved' });
    });

    test('has the national park name', () => {
      expect(getParkIdentityByCode('ocmu')).toMatchObject({ code: 'ocmu', parkName: NEW_NAME, kind: 'national_park' });
    });
  });

  test('has its own size, airports and crowd months', () => {
    const parkSizeService = require('../../services/parkSizeService');
    expect(parkSizeService.getParkSize(NEW_NAME, 'ocmu')).toBe('2,002 acres');
    expect(require('../../data/parkCrowdScores.json').ocmu.bestMonths).toEqual([0, 1, 11]);
  });
});

const path = require('path');
const {
  isNationalParkRecord,
  filterNationalParks,
  countNationalParks,
} = require('../nationalParks');

const parkSlugs = require(path.resolve(
  __dirname,
  '../../../../next-frontend/src/data/park-slugs.json'
));

// The 64 NPS records that are national parks (Sequoia & Kings Canyon share `seki`).
const EXPECTED_NATIONAL_PARK_CODES = [
  'acad', 'arch', 'badl', 'bibe', 'bisc', 'blca', 'brca', 'cany', 'care', 'cave',
  'chis', 'chir', 'cong', 'crla', 'cuva', 'dena', 'deva', 'drto', 'ever', 'gaar',
  'glac', 'glba', 'grba', 'grca', 'grsa', 'grsm', 'grte', 'gumo', 'hale', 'havo',
  'hosp', 'indu', 'isro', 'jeff', 'jotr', 'kefj', 'kova', 'lacl', 'lavo', 'maca',
  'meve', 'mora', 'neri', 'noca', 'npsa', 'ocmu', 'olym', 'pefo', 'pinn', 'redw', 'romo',
  'sagu', 'seki', 'shen', 'thro', 'viis', 'voya', 'whsa', 'wica', 'wrst', 'yell',
  'yose', 'zion', 'katm',
].sort();

describe('national parks rule', () => {
  test('park-slugs.json yields exactly the 64 national park records', () => {
    const codes = filterNationalParks(parkSlugs).map((p) => p.parkCode).sort();
    expect(codes).toHaveLength(64);
    expect(codes).toEqual(EXPECTED_NATIONAL_PARK_CODES);
  });

  test('64 records count as 65 national parks (Sequoia and Kings Canyon are two)', () => {
    expect(countNationalParks(parkSlugs)).toBe(65);
  });

  test('leaves out sites whose names only contain "national park"', () => {
    for (const code of ['roca', 'wotr', 'npnh']) {
      const park = parkSlugs.find((p) => p.parkCode === code);
      expect(park).toBeTruthy();
      expect(isNationalParkRecord(park)).toBe(false);
    }
  });

  test('includes American Samoa and Redwood despite their designations', () => {
    expect(isNationalParkRecord({ parkCode: 'npsa', designation: '' })).toBe(true);
    expect(
      isNationalParkRecord({ parkCode: 'REDW', designation: 'National and State Parks' })
    ).toBe(true);
  });

  test('a future park NPS designates "National Park" is picked up', () => {
    expect(isNationalParkRecord({ parkCode: 'newp', designation: 'National Park' })).toBe(true);
    expect(isNationalParkRecord({ parkCode: 'newq', designation: ' national park ' })).toBe(true);
  });

  test('other NPS designations are not national parks', () => {
    for (const designation of [
      'National Monument',
      'National Preserve',
      'National Historical Park',
      'International Park',
      'National Lakeshore',
      '',
    ]) {
      expect(isNationalParkRecord({ parkCode: 'xxxx', designation })).toBe(false);
    }
    expect(isNationalParkRecord(null)).toBe(false);
    expect(countNationalParks(null)).toBe(0);
  });
});

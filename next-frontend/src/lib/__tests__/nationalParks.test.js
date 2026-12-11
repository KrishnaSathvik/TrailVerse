import { describe, expect, test } from 'vitest';
import parkSlugsData from '@/data/park-slugs.json';
import {
  countNationalParks,
  filterNationalParks,
  isNationalParkRecord,
} from '@/lib/nationalParks';
import { SEO_NATIONAL_PARKS } from '@/lib/seoBrowseHub';

describe('national parks rule (frontend)', () => {
  test('park-slugs.json yields 63 records, counted as 64 national parks', () => {
    const records = filterNationalParks(parkSlugsData);
    expect(records).toHaveLength(63);
    expect(countNationalParks(parkSlugsData)).toBe(64);
  });

  test('includes Chiricahua, American Samoa, Redwood and Sequoia & Kings Canyon', () => {
    const codes = new Set(filterNationalParks(parkSlugsData).map((p) => p.parkCode));
    for (const code of ['chir', 'npsa', 'redw', 'seki', 'dena', 'neri']) {
      expect(codes.has(code)).toBe(true);
    }
  });

  test('leaves out Campobello, Wolf Trap and New York Harbor', () => {
    for (const code of ['roca', 'wotr', 'npnh']) {
      const park = parkSlugsData.find((p) => p.parkCode === code);
      expect(park).toBeTruthy();
      expect(isNationalParkRecord(park)).toBe(false);
    }
  });

  test('a future park NPS designates "National Park" is picked up', () => {
    expect(isNationalParkRecord({ parkCode: 'newp', designation: 'National Park' })).toBe(true);
  });

  test('map SEO list uses the same rule', () => {
    expect(SEO_NATIONAL_PARKS.map((p) => p.code).sort()).toEqual(
      filterNationalParks(parkSlugsData).map((p) => p.parkCode).sort()
    );
  });
});

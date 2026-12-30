import { describe, expect, test } from 'vitest';
import parkSlugsData from '@/data/park-slugs.json';
import { filterNationalParks } from '@/lib/nationalParks';
import { nationalParkOptions } from '@/lib/nationalParkOptions';

describe('national park choices for the trip form', () => {
  const options = nationalParkOptions(parkSlugsData);

  test('lists all 64 national parks A to Z, each with its own value', () => {
    expect(options).toHaveLength(64);
    expect(new Set(options.map((option) => option.value)).size).toBe(64);
    expect(options.map((option) => option.name)).toEqual(
      options.map((option) => option.name).sort((a, b) => a.localeCompare(b))
    );
    expect(new Set(options.map((option) => option.parkCode))).toEqual(
      new Set(filterNationalParks(parkSlugsData).map((park) => park.parkCode))
    );
  });

  test('has the parks NPS labels as something other than "National Park"', () => {
    const codes = options.map((option) => option.parkCode);
    for (const code of ['dena', 'gaar', 'glba', 'grsa', 'katm', 'lacl', 'neri', 'wrst', 'npsa', 'redw', 'seki']) {
      expect(codes).toContain(code);
    }
  });

  test('Sequoia and Kings Canyon are both listed under their own letter and pick the same record', () => {
    const listings = options.filter((option) => option.parkCode === 'seki');
    expect(listings.map((option) => option.name[0])).toEqual(['K', 'S']);
  });

  test('is empty while the park list is loading', () => {
    expect(nationalParkOptions(undefined)).toEqual([]);
  });
});

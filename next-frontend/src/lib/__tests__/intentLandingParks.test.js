import { describe, expect, it } from 'vitest';
import { INTENT_LANDINGS } from '@/data/intentLandings';
import { chosenParks, landingParkCodes } from '../intentLandingApi';

describe('the parks on a trip list', () => {
  it('shows only the parks chosen for the list, standouts first', () => {
    const landing = { standouts: [{ parkCode: 'olym' }, { parkCode: 'acad' }], featuredParkCodes: ['acad', 'chis'] };
    const found = ['shen', 'acad', 'chis', 'olym', 'isro'].map((parkCode) => ({ parkCode }));
    expect(chosenParks(found, landing).map((park) => park.parkCode)).toEqual(['olym', 'acad', 'chis']);
  });

  it('has a park written up on every list', () => {
    INTENT_LANDINGS.forEach((landing) => expect(landingParkCodes(landing).length, landing.path).toBeGreaterThanOrEqual(8));
  });
});

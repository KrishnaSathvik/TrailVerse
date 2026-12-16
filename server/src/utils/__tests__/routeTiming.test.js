'use strict';

const { SEASONAL_DETOUR, straightLineMeters, assessSeasonalDetour, routeTimingBasis, routeTimingForModel,
  annotateRouteRow, edgeRouteTiming } = require('../routeTiming');
const { resolveTravelDates } = require('../travelDateResolution');

const NOW = new Date('2026-12-16T18:00:00Z');
const WEST_THUMB = { lat: 44.4185508, lon: -110.5729846 };
const OLD_FAITHFUL = { lat: 44.4604788, lon: -110.8281376 };

describe('seasonal detour detection', () => {
  test('West Thumb -> Old Faithful: the 122 km winter detour is flagged, the 28 km summer road is not', () => {
    expect(straightLineMeters(WEST_THUMB, OLD_FAITHFUL)).toBeCloseTo(20787, -1);
    expect(assessSeasonalDetour({ origin: WEST_THUMB, destination: OLD_FAITHFUL, distanceMeters: 122226 }))
      .toEqual({ suspect: true, detourRatio: 5.9 });
    expect(assessSeasonalDetour({ origin: WEST_THUMB, destination: OLD_FAITHFUL, distanceMeters: 28000 }))
      .toEqual({ suspect: false, detourRatio: 1.3 });
  });

  // Road distance as a multiple of straight-line distance, for legs that are ordinary in season.
  test.each([
    ['winding mountain road (Trail Ridge Road, ~2.3x, +44 km)', 33000, 77000],
    ['Going-to-the-Sun Road (~2x, +40 km)', 40000, 80000],
    ['short switchback climb (4x but only +9 km)', 3000, 12000],
    ['long scenic loop leg (2.9x, +95 km)', 50000, 145000],
  ])('%s is not flagged', (_label, straight, road) => {
    const origin = { lat: 40, lon: -105 };
    const destination = { lat: 40 + straight / 111195, lon: -105 };
    expect(assessSeasonalDetour({ origin, destination, distanceMeters: road }).suspect).toBe(false);
  });

  test('both the ratio and the absolute excess are required', () => {
    expect(SEASONAL_DETOUR).toEqual({ minRatio: 3, minExcessMeters: 40000 });
    const origin = { lat: 40, lon: -105 }, destination = { lat: 40 + 20000 / 111195, lon: -105 };
    expect(assessSeasonalDetour({ origin, destination, distanceMeters: 61000 }).suspect).toBe(true);
    expect(assessSeasonalDetour({ origin, destination, distanceMeters: 59000 }).suspect).toBe(false);
  });

  test('missing coordinates or distance never flag', () => {
    expect(assessSeasonalDetour({ origin: null, destination: OLD_FAITHFUL, distanceMeters: 122226 }).suspect).toBe(false);
    expect(assessSeasonalDetour({ origin: WEST_THUMB, destination: WEST_THUMB, distanceMeters: 50000 }).suspect).toBe(false);
    expect(assessSeasonalDetour({ origin: WEST_THUMB, destination: OLD_FAITHFUL, distanceMeters: null }).suspect).toBe(false);
  });
});

describe('routing basis', () => {
  test('no dates anywhere: current roads, departing now (no hidden date)', () => {
    expect(routeTimingBasis({ now: NOW })).toEqual({ basis: 'current_roads', departureTimeBucket: NOW.toISOString(), month: null });
  });

  test('a travel month routes mid-month, never in the past', () => {
    expect(routeTimingBasis({ now: NOW, formData: { travelMonth: '2027-07' } }))
      .toEqual({ basis: 'travel_month', departureTimeBucket: '2027-07-16T17:00:00.000Z', month: 'July 2027' });
    // The current month: today's roads are that month's roads.
    expect(routeTimingBasis({ now: NOW, planningDates: { travelMonth: 'December' } }))
      .toEqual({ basis: 'travel_month', departureTimeBucket: NOW.toISOString(), month: 'December 2026' });
  });

  test('the research start date keeps its existing role for dated trips', () => {
    expect(routeTimingBasis({ now: NOW, modelStartDate: '2027-08-01' }))
      .toEqual({ basis: 'travel_dates', departureTimeBucket: '2027-08-01', month: null });
    expect(routeTimingBasis({ now: NOW, planningDates: { startDate: '2027-05-20' } }))
      .toEqual({ basis: 'travel_dates', departureTimeBucket: '2027-05-20', month: null });
  });

  test('a past trip mentioned in conversation is not a travel date', () => {
    const travelDates = resolveTravelDates({ texts: ['We went in July 2019. Plan 2 days in Yellowstone'], now: NOW });
    expect(routeTimingBasis({ now: NOW, travelDates }).basis).toBe('current_roads');
  });

  test('model-facing note: none for dated trips, explicit for undated and month trips', () => {
    expect(routeTimingForModel({ basis: 'travel_dates' })).toBeNull();
    expect(routeTimingForModel({ basis: 'current_roads' }).note).toMatch(/measured on current roads/);
    expect(routeTimingForModel({ basis: 'travel_month', month: 'July 2027' })).toMatchObject({ month: 'July 2027', note: expect.stringMatching(/July 2027/) });
  });
});

describe('route rows and edges', () => {
  const row = value => ({ evidenceId: 'ev-route', topic: 'driving_time', claim: { normalizedValue: { travelMode: 'driving', ...value } } });
  const current = { basis: 'current_roads' };

  test('a suspected detour loses every time and distance; the input row is untouched', () => {
    const input = row({ durationSeconds: 9272, distanceMeters: 122226, baseDurationSeconds: 9000, durationInTrafficSeconds: 9272 });
    const { row: out, seasonalRoadAccess } = annotateRouteRow(input, { timing: current, origin: WEST_THUMB, destination: OLD_FAITHFUL });
    expect(seasonalRoadAccess).toBe(true);
    expect(out.claim.normalizedValue).toMatchObject({ durationSeconds: null, distanceMeters: null, baseDurationSeconds: null, durationInTrafficSeconds: null,
      routeTiming: { basis: 'current_roads', seasonalRoadAccess: true, detourRatio: 5.9 } });
    expect(input.claim.normalizedValue.durationSeconds).toBe(9272);
    expect(edgeRouteTiming(out.claim.normalizedValue)).toEqual({ basis: 'current_roads', seasonalRoadAccess: true });
  });

  test('a route measured without the requested departure time describes current roads', () => {
    const { row: out, seasonalRoadAccess } = annotateRouteRow(row({ durationSeconds: 9272, distanceMeters: 122226, departureTimeApplied: false }),
      { timing: { basis: 'travel_month', month: 'July 2027' }, origin: WEST_THUMB, destination: OLD_FAITHFUL });
    expect(seasonalRoadAccess).toBe(true);
    expect(out.claim.normalizedValue.routeTiming.basis).toBe('current_roads');
  });

  test('dated routes are returned exactly as measured', () => {
    const input = row({ durationSeconds: 9272, distanceMeters: 122226 });
    expect(annotateRouteRow(input, { timing: { basis: 'travel_dates' }, origin: WEST_THUMB, destination: OLD_FAITHFUL }))
      .toEqual({ row: input, seasonalRoadAccess: false });
  });

  test('walking is never judged as a seasonal road detour', () => {
    const { seasonalRoadAccess } = annotateRouteRow(row({ travelMode: 'walking', durationSeconds: 90000, distanceMeters: 122226 }),
      { timing: current, origin: WEST_THUMB, destination: OLD_FAITHFUL });
    expect(seasonalRoadAccess).toBe(false);
  });
});

'use strict';

const { SEASONAL_DETOUR, straightLineMeters, assessSeasonalDetour, seasonalClosureApplies, routeTimingBasis, routeTimingForModel,
  annotateRouteRow, edgeRouteTiming } = require('../routeTiming');
const { resolveTravelDates } = require('../travelDateResolution');

const NOW = new Date('2026-12-16T18:00:00Z');
const WEST_THUMB = { lat: 44.4185508, lon: -110.5729846 };
const OLD_FAITHFUL = { lat: 44.4604788, lon: -110.8281376 };
const MANY_PARKS = { lat: 40.3953, lon: -105.6219 };
const FOREST_CANYON = { lat: 40.4013, lon: -105.7244 };
const ALPINE_VC = { lat: 40.4413, lon: -105.7537 };
const SHEEP_LAKES = { lat: 40.4035, lon: -105.6211 };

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
    expect(SEASONAL_DETOUR).toEqual({ minRatio: 3, minExcessMeters: 40000, steepRatio: 4, steepMinExcessMeters: 20000 });
    const origin = { lat: 40, lon: -105 }, destination = { lat: 40 + 20000 / 111195, lon: -105 };
    expect(assessSeasonalDetour({ origin, destination, distanceMeters: 61000 }).suspect).toBe(true);
    expect(assessSeasonalDetour({ origin, destination, distanceMeters: 59000 }).suspect).toBe(false);
  });

  test('Trail Ridge Road closed: both Rocky Mountain detours from the Dec 16 audit are flagged', () => {
    // Many Parks Curve -> Forest Canyon Overlook came back 36.6 km; Alpine Visitor Center -> Sheep Lakes 275 km.
    expect(assessSeasonalDetour({ origin: MANY_PARKS, destination: FOREST_CANYON, distanceMeters: 36600 }).suspect).toBe(true);
    expect(assessSeasonalDetour({ origin: ALPINE_VC, destination: SHEEP_LAKES, distanceMeters: 275000 }).suspect).toBe(true);
    // The live undated run on Dec 16: 28.4 km for the planner's own pins ~6.9 km apart (4.1x, +21.5 km).
    expect(assessSeasonalDetour({ origin: { lat: 40.3878041206, lon: -105.632800543 }, destination: { lat: 40.39576721191406, lon: -105.71388244628906 },
      distanceMeters: 28403 })).toEqual({ suspect: true, detourRatio: 4.1 });
    // In season over Trail Ridge Road.
    expect(assessSeasonalDetour({ origin: MANY_PARKS, destination: FOREST_CANYON, distanceMeters: 15500 }).suspect).toBe(false);
    expect(assessSeasonalDetour({ origin: ALPINE_VC, destination: SHEEP_LAKES, distanceMeters: 30000 }).suspect).toBe(false);
  });

  test('missing coordinates or distance never flag', () => {
    expect(assessSeasonalDetour({ origin: null, destination: OLD_FAITHFUL, distanceMeters: 122226 }).suspect).toBe(false);
    expect(assessSeasonalDetour({ origin: WEST_THUMB, destination: WEST_THUMB, distanceMeters: 50000 }).suspect).toBe(false);
    expect(assessSeasonalDetour({ origin: WEST_THUMB, destination: OLD_FAITHFUL, distanceMeters: null }).suspect).toBe(false);
  });
});

describe('routing basis', () => {
  test('no dates anywhere: current roads, departing now (no hidden date)', () => {
    expect(routeTimingBasis({ now: NOW })).toEqual({ basis: 'current_roads', departureTimeBucket: NOW.toISOString(), month: null,
      startDate: null, endDate: null, today: '2026-12-16' });
  });

  test('a travel month routes mid-month, never in the past', () => {
    expect(routeTimingBasis({ now: NOW, formData: { travelMonth: '2027-07' } }))
      .toEqual({ basis: 'travel_month', departureTimeBucket: '2027-07-16T17:00:00.000Z', month: 'July 2027',
        startDate: '2027-07-01', endDate: '2027-07-31', today: '2026-12-16' });
    // The current month: today's roads are that month's roads.
    expect(routeTimingBasis({ now: NOW, planningDates: { travelMonth: 'December' } }))
      .toMatchObject({ basis: 'travel_month', departureTimeBucket: NOW.toISOString(), month: 'December 2026', today: '2026-12-16' });
  });

  test('the research start date keeps its existing role for dated trips', () => {
    expect(routeTimingBasis({ now: NOW, modelStartDate: '2027-08-01' }))
      .toEqual({ basis: 'travel_dates', departureTimeBucket: '2027-08-01', month: null, startDate: '2027-08-01', endDate: '2027-08-01', today: '2026-12-16' });
    expect(routeTimingBasis({ now: NOW, planningDates: { startDate: '2027-05-20', endDate: '2027-05-23' } }))
      .toEqual({ basis: 'travel_dates', departureTimeBucket: '2027-05-20', month: null, startDate: '2027-05-20', endDate: '2027-05-23', today: '2026-12-16' });
    // The research start date with the traveler's own end date.
    expect(routeTimingBasis({ now: NOW, modelStartDate: '2027-05-20', planningDates: { startDate: '2027-05-20', endDate: '2027-05-23' } }))
      .toMatchObject({ startDate: '2027-05-20', endDate: '2027-05-23' });
  });

  test("today is the traveler's calendar day, not the UTC day", () => {
    // 8:30 PM Dec 16 in Denver is already Dec 17 in UTC.
    const evening = new Date('2026-12-17T03:30:00Z');
    const dates = { startDate: '2026-12-14', endDate: '2026-12-16' };
    const denver = routeTimingBasis({ now: evening, planningDates: dates, timeZone: 'America/Denver' });
    expect(denver).toMatchObject({ basis: 'travel_dates', today: '2026-12-16' });
    expect(seasonalClosureApplies(denver)).toBe(true);
    // The traveler's zone can also arrive with the resolved travel dates.
    expect(routeTimingBasis({ now: evening, planningDates: dates, travelDates: { timeZone: 'America/Los_Angeles', readings: [] } }).today)
      .toBe('2026-12-16');
    // Early morning Dec 17 in Tokyo is still Dec 16 in UTC; a trip that ended Dec 16 is past there.
    const tokyo = routeTimingBasis({ now: new Date('2026-12-16T16:00:00Z'), planningDates: dates, timeZone: 'Asia/Tokyo' });
    expect(tokyo.today).toBe('2026-12-17');
    expect(seasonalClosureApplies(tokyo)).toBe(false);
    // No zone given: the same fallback zone the traveler's dates are read in.
    expect(routeTimingBasis({ now: new Date('2026-12-17T03:30:00Z') }).today).toBe('2026-12-16');
  });

  test('a past trip mentioned in conversation is not a travel date', () => {
    const travelDates = resolveTravelDates({ texts: ['We went in July 2019. Plan 2 days in Yellowstone'], now: NOW });
    expect(routeTimingBasis({ now: NOW, travelDates }).basis).toBe('current_roads');
  });

  test('model-facing note: none for dated trips without a seasonal detour, explicit otherwise', () => {
    expect(routeTimingForModel({ basis: 'travel_dates' })).toBeNull();
    expect(routeTimingForModel({ basis: 'travel_dates' }, { unverified: true }).note).toMatch(/cannot be verified.*Never state or estimate/);
    expect(routeTimingForModel({ basis: 'travel_dates' }, { applies: true }).note).toMatch(/expected to last through the travel dates/);
    expect(routeTimingForModel({ basis: 'travel_month', month: 'July 2027' }, { unverified: true }).note).toMatch(/July 2027.*seasonal_road_access/);
    expect(routeTimingForModel({ basis: 'current_roads' }).note).toMatch(/measured on current roads/);
    expect(routeTimingForModel({ basis: 'travel_month', month: 'July 2027' })).toMatchObject({ month: 'July 2027', note: expect.stringMatching(/July 2027/) });
  });
});

describe('route rows and edges', () => {
  const row = value => ({ evidenceId: 'ev-route', topic: 'driving_time', claim: { normalizedValue: { travelMode: 'driving', ...value } } });
  const current = { basis: 'current_roads' };
  const dated = (startDate, endDate, today = '2026-12-16') => ({ basis: 'travel_dates', startDate, endDate, today });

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

  test('dated routes without a detour are returned exactly as measured', () => {
    const input = row({ durationSeconds: 1700, distanceMeters: 28000 });
    expect(annotateRouteRow(input, { timing: dated('2027-07-10', '2027-07-11'), origin: WEST_THUMB, destination: OLD_FAITHFUL }))
      .toEqual({ row: input, seasonalRoadAccess: false });
  });

  test('summer-dated trip measured in December: the winter detour keeps no time', () => {
    const input = row({ durationSeconds: 14679, distanceMeters: 275000 });
    const { row: out, seasonalRoadAccess } = annotateRouteRow(input, { timing: dated('2027-07-14', '2027-07-16'), origin: ALPINE_VC, destination: SHEEP_LAKES });
    expect(seasonalRoadAccess).toBe(true);
    expect(out.claim.normalizedValue).toMatchObject({ durationSeconds: null, distanceMeters: null,
      routeTiming: { basis: 'travel_dates', seasonalRoadAccess: true } });
    expect(edgeRouteTiming(out.claim.normalizedValue)).toEqual({ basis: 'travel_dates', seasonalRoadAccess: true });
  });

  test('winter-dated trip measured in December: the detour is the real drive and keeps its time', () => {
    const input = row({ durationSeconds: 9272, distanceMeters: 122226 });
    const { row: out, seasonalRoadAccess } = annotateRouteRow(input, { timing: dated('2027-01-10', '2027-01-12'), origin: WEST_THUMB, destination: OLD_FAITHFUL });
    expect(seasonalRoadAccess).toBe(false);
    expect(out.claim.normalizedValue).toMatchObject({ durationSeconds: 9272, distanceMeters: 122226,
      routeTiming: { basis: 'travel_dates', seasonalClosureApplies: true } });
    expect(edgeRouteTiming(out.claim.normalizedValue)).toEqual({ basis: 'travel_dates', seasonalClosureApplies: true });
  });

  test('a summer month trip gets no time for the detour; a January month trip keeps it', () => {
    const july = { basis: 'travel_month', month: 'July 2027', startDate: '2027-07-01', endDate: '2027-07-31', today: '2026-12-16' };
    const january = { basis: 'travel_month', month: 'January 2027', startDate: '2027-01-01', endDate: '2027-01-31', today: '2026-12-16' };
    const input = row({ durationSeconds: 9272, distanceMeters: 122226 });
    expect(annotateRouteRow(input, { timing: july, origin: WEST_THUMB, destination: OLD_FAITHFUL }).seasonalRoadAccess).toBe(true);
    const kept = annotateRouteRow(input, { timing: january, origin: WEST_THUMB, destination: OLD_FAITHFUL }).row.claim.normalizedValue;
    expect(kept).toMatchObject({ durationSeconds: 9272, routeTiming: { basis: 'travel_month', month: 'January 2027', seasonalClosureApplies: true } });
  });

  test('a long route measured in high summer for a dated trip is kept as measured', () => {
    const input = row({ durationSeconds: 16000, distanceMeters: 340000 });
    expect(annotateRouteRow(input, { timing: dated('2027-08-01', '2027-08-02', '2027-07-15'), origin: WEST_THUMB, destination: OLD_FAITHFUL }))
      .toEqual({ row: input, seasonalRoadAccess: false });
  });

  test('walking is never judged as a seasonal road detour', () => {
    const { seasonalRoadAccess } = annotateRouteRow(row({ travelMode: 'walking', durationSeconds: 90000, distanceMeters: 122226 }),
      { timing: current, origin: WEST_THUMB, destination: OLD_FAITHFUL });
    expect(seasonalRoadAccess).toBe(false);
  });
});

describe('does a closure seen today hold for the trip?', () => {
  const t = (startDate, endDate, today, basis = 'travel_dates') => ({ basis, startDate, endDate, today });
  test.each([
    ['trip within two weeks of today', t('2026-12-20', '2026-12-23', '2026-12-16'), true],
    ['late-May trip planned a week ahead (closures still in effect)', t('2027-05-20', '2027-05-22', '2027-05-12'), true],
    ['January trip planned in December', t('2027-01-10', '2027-01-12', '2026-12-16'), true],
    ['March trip planned in December', t('2027-03-25', '2027-03-30', '2026-12-16'), true],
    ['July trip planned in December', t('2027-07-14', '2027-07-16', '2026-12-16'), false],
    ['April trip planned in December (roads may open)', t('2027-04-20', '2027-04-22', '2026-12-16'), false],
    ['trip from late March into April', t('2027-03-29', '2027-04-02', '2026-12-16'), false],
    ['January trip planned in October', t('2027-01-10', '2027-01-12', '2026-10-20'), false],
    ['undated', t(null, null, '2026-12-16', 'current_roads'), false],
    ['a past July trip being edited in December', t('2026-07-10', '2026-07-12', '2026-12-16'), false],
    ['a past January trip being edited in February', t('2026-01-10', '2026-01-12', '2026-02-20'), false],
    ['a trip under way (started yesterday, ends in two days)', t('2026-12-15', '2026-12-18', '2026-12-16'), true],
    ['a trip that ends today', t('2026-12-14', '2026-12-16', '2026-12-16'), true],
    ['a trip that ended yesterday', t('2026-12-13', '2026-12-15', '2026-12-16'), false],
    ['a trip ending exactly 14 days out', t('2026-12-28', '2026-12-30', '2026-12-16'), true],
    ['a trip ending 15 days out in April (roads may open)', t('2027-03-30', '2027-04-01', '2027-03-17'), false],
  ])('%s', (_label, timing, expected) => {
    expect(seasonalClosureApplies(timing)).toBe(expected);
  });
});

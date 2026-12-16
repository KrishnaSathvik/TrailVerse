'use strict';
/**
 * Undated itineraries: drive times measured on today's roads must not mislead.
 *
 * Reproduces the live Yellowstone case (Dec 16 2026): an undated 2-day plan was
 * routed "now", while Craig Pass was closed, and West Thumb Geyser Basin -> Old
 * Faithful came back as a 154-minute, 122 km winter detour shown as a verified
 * drive (the in-season drive is ~28 km). No live providers: the broker is a
 * fake that answers like Google would for the requested departure time.
 */
const { withDayStructure } = require('../../../tests/helpers/dayStructure');
const { createSimpleRuntime } = require('../trailieSimpleRuntime');
const { createSimpleTravelTools } = require('../trailieTravelData');

const NOW = new Date('2026-12-16T18:00:00Z');
const WEST_THUMB = { name: 'West Thumb Geyser Basin', latitude: 44.4185508, longitude: -110.5729846 };
const OLD_FAITHFUL = { name: 'Old Faithful', latitude: 44.4604788, longitude: -110.8281376 };
const GRAND_PRISMATIC = { name: 'Grand Prismatic Spring', latitude: 44.5250, longitude: -110.8382 };
const WINTER_DETOUR = { durationSeconds: 9272, distanceMeters: 122226 };
const SUMMER_ROUTE = { durationSeconds: 1700, distanceMeters: 28000 };
const NORMAL_LEG = { durationSeconds: 900, distanceMeters: 13000 };

const answer = text => ({ completionStatus: 'completed', outputText: text, toolCalls: [] });
const action = (name, input, id = name) => ({ ...answer(''), toolCalls: [{ name, input, id }] });
const candidate = (topic, name, value = {}) => ({ topic, entityId: name, observedAt: NOW.toISOString(),
  claim: { identity: name, normalizedValue: { name, ...value } }, source: { provider: 'nps', sourceClass: 'official_owner', url: 'https://www.nps.gov/yell' } });

// Interior roads (Craig Pass) are closed November through April.
const winter = bucket => [10, 11, 0, 1, 2, 3].includes(new Date(bucket).getUTCMonth());

// Like Google: it routes around the closures in effect today (December) for any departure time.
function backend({ maxRouteLegs = 0, todaysRoads = false } = {}) {
  const broker = { dispatchEphemeral: jest.fn(async ({ requirement: r }) => {
    if (r.topic === 'activities') {
      return { status: 'fulfilled', normalizedCandidates: [WEST_THUMB, OLD_FAITHFUL, GRAND_PRISMATIC]
        .map(({ name, latitude, longitude }) => candidate('activities', name, { latitude, longitude })) };
    }
    if (r.topic === 'driving_time') {
      const { origin, destination, departureTimeBucket } = r.routeScope;
      const westThumb = [origin, destination].some(p => p.latitude === WEST_THUMB.latitude);
      const value = westThumb ? (todaysRoads || winter(departureTimeBucket) ? WINTER_DETOUR : SUMMER_ROUTE) : NORMAL_LEG;
      return { status: 'fulfilled', normalizedCandidates: [{ ...candidate('driving_time', 'route', { ...value, travelMode: r.routeScope.travelMode }),
        source: { provider: 'google_maps', sourceClass: 'commercial_structured', url: null },
        scope: { route: { originEntityId: origin.entityId, destinationEntityId: destination.entityId, travelMode: r.routeScope.travelMode } } }] };
    }
    return { status: 'unsupported', reasonCode: 'provider_not_configured', normalizedCandidates: [] };
  }) };
  const tools = createSimpleTravelTools({ broker, now: () => NOW, maxRouteLegs,
    destinationResolver: async () => ({ entityId: 'nps:park:yell', displayName: 'Yellowstone National Park', latitude: 44.6, longitude: -110.5, sourceClass: 'official_owner' }) });
  return { broker, tools };
}
const routeCalls = b => b.broker.dispatchEphemeral.mock.calls.map(([r]) => r.requirement).filter(r => r.topic === 'driving_time');
const ask = (extra = {}) => ({ destination: 'Yellowstone National Park', question: 'Plan two days', topics: ['activities'],
  places: [WEST_THUMB.name, OLD_FAITHFUL.name, GRAND_PRISMATIC.name], ...extra });
const plan = () => withDayStructure({ parkName: 'Yellowstone National Park', intro: 'Geyser country.', days: [{ id: 'd1', dayNumber: 1, label: 'Day 1',
  stops: [WEST_THUMB, OLD_FAITHFUL, GRAND_PRISMATIC].map(({ name }, i) => ({ id: `s${i}`, order: i + 1, name, type: 'viewpoint', duration: 45, note: '', why: 'Thermal features', startTime: '' })) }] });
const DRIVER = { planningState: { transportation: { rentalCar: true } } };

function harness(b, readArgs = ask()) {
  const model = jest.fn()
    .mockResolvedValueOnce(action('read_travel', readArgs))
    .mockResolvedValueOnce(action('propose_trip_update', { response: 'Two days in geyser country.', plan: plan() }));
  return { model, run: createSimpleRuntime({ model, travelTools: b.tools, now: () => NOW }) };
}
const researchOutput = model => JSON.parse(model.mock.calls[1][0].input.find(item => item.type === 'function_call_output').output);
const edgesOf = r => r.response.itineraryData.days[0].travelEdges;
const stopsOf = r => r.response.itineraryData.days[0].stops;

describe('fully undated trip: routed on current roads, no hidden date', () => {
  test('the West Thumb -> Old Faithful winter detour is not presented as a verified drive', async () => {
    const b = backend();
    const h = harness(b);
    const r = await h.run({ message: 'Plan a 2-day Yellowstone trip', snapshot: structuredClone(DRIVER) });
    expect(r.status).toBe('complete');

    // No invented date: every route is measured for "now".
    expect(routeCalls(b).map(c => c.routeScope.departureTimeBucket)).toEqual([NOW.toISOString(), NOW.toISOString()]);

    const [detour, normal] = edgesOf(r);
    expect(detour).toMatchObject({ sourceStopId: 's0', targetStopId: 's1', status: 'unverified', durationSeconds: null,
      distanceMeters: null, source: null, travelMode: null, routeTiming: { basis: 'current_roads', seasonalRoadAccess: true } });
    expect(stopsOf(r)[1]).not.toHaveProperty('drivingTimeFromPreviousMin');

    // A normal leg keeps its measured time, labelled as measured on current roads.
    expect(normal).toMatchObject({ sourceStopId: 's1', targetStopId: 's2', status: 'verified', travelMode: 'driving',
      durationSeconds: 900, distanceMeters: 13000, routeTiming: { basis: 'current_roads' } });
    expect(normal.routeTiming).not.toHaveProperty('seasonalRoadAccess');
    expect(stopsOf(r)[2].drivingTimeFromPreviousMin).toBe(15);

    // The detour minutes and kilometres appear nowhere in what the traveler or MCP receives.
    const delivered = JSON.stringify(r.response);
    expect(delivered).not.toMatch(/9272|122226|154\.5/);
    expect(r.telemetry.finalization.unresolved).toEqual(expect.arrayContaining([
      expect.objectContaining({ topic: 'driving_time', reasonCode: 'seasonal_road_access' })]));
  });

  test('the synthesis model is told drive times are measured on current roads', async () => {
    const b = backend();
    const h = harness(b);
    await h.run({ message: 'Plan a 2-day Yellowstone trip', snapshot: structuredClone(DRIVER) });
    const output = researchOutput(h.model);
    expect(output.routeTiming).toMatchObject({ basis: 'current_roads' });
    expect(output.routeTiming.note).toMatch(/current roads/);
    expect(output.routeTiming.note).toMatch(/no date is assumed/);
  });

  test('a planning-time leg over the detour reaches the model without minutes', async () => {
    const b = backend({ maxRouteLegs: 6 });
    const h = harness(b, ask({ legs: [{ from: WEST_THUMB.name, to: OLD_FAITHFUL.name }, { from: OLD_FAITHFUL.name, to: GRAND_PRISMATIC.name }] }));
    const r = await h.run({ message: 'Plan a 2-day Yellowstone trip', snapshot: structuredClone(DRIVER) });
    const output = researchOutput(h.model);
    const [detour, normal] = output.travelTimes;
    expect(detour).toMatchObject({ from: WEST_THUMB.name, to: OLD_FAITHFUL.name, status: 'unresolved', reason: 'seasonal_road_access' });
    expect(detour).not.toHaveProperty('minutes');
    expect(normal).toMatchObject({ status: 'measured', minutes: 15 });
    // Not in travelTimes, facts or anywhere else the model reads.
    expect(JSON.stringify(output)).not.toMatch(/9272|122226/);
    // Finalization reuses the research measurement and keeps it unverified.
    expect(routeCalls(b)).toHaveLength(2);
    expect(edgesOf(r)[0]).toMatchObject({ status: 'unverified', durationSeconds: null, routeTiming: { seasonalRoadAccess: true } });
  });
});

describe('trip with a travel month: routed for that month', () => {
  test('a form travel month routes mid-month and labels the estimate', async () => {
    const b = backend();
    const h = harness(b);
    const r = await h.run({ message: 'Plan a 2-day Yellowstone trip', snapshot: structuredClone(DRIVER),
      requestContext: { formData: { travelMonth: 'July' } } });
    expect(routeCalls(b).map(c => c.routeScope.departureTimeBucket)).toEqual(['2027-07-16T17:00:00.000Z', '2027-07-16T17:00:00.000Z']);
    const [summer, normal] = edgesOf(r);
    expect(summer).toMatchObject({ status: 'verified', durationSeconds: 1700, distanceMeters: 28000,
      routeTiming: { basis: 'travel_month', month: 'July 2027' } });
    expect(normal).toMatchObject({ status: 'verified', durationSeconds: 900, routeTiming: { basis: 'travel_month', month: 'July 2027' } });
    expect(stopsOf(r)[1].drivingTimeFromPreviousMin).toBeCloseTo(1700 / 60);
    expect(researchOutput(h.model).routeTiming).toMatchObject({ basis: 'travel_month', month: 'July 2027' });
    expect(researchOutput(h.model).routeTiming.note).toMatch(/estimated for July 2027/);
  });

  test('a month in the traveler\'s own words is read the same way', async () => {
    const b = backend();
    const h = harness(b);
    await h.run({ message: 'Plan 2 days in Yellowstone in late June', snapshot: structuredClone(DRIVER) });
    expect(routeCalls(b).map(c => c.routeScope.departureTimeBucket)).toEqual(['2027-06-25T17:00:00.000Z', '2027-06-25T17:00:00.000Z']);
  });

  test('a saved travel month (trip memory) is used on later turns', async () => {
    const b = backend();
    const h = harness(b);
    await h.run({ message: 'Plan a 2-day Yellowstone trip', snapshot: { planningState: { ...DRIVER.planningState, dates: { travelMonth: 'September' } } } });
    expect(routeCalls(b)[0].routeScope.departureTimeBucket).toBe('2027-09-15T17:00:00.000Z');
  });
});

describe('dated trip', () => {
  test('routes for the research start date with no timing annotation', async () => {
    const b = backend();
    const h = harness(b, ask({ dates: { startDate: '2027-07-10', endDate: '2027-07-11' } }));
    const r = await h.run({ message: 'Plan Yellowstone July 10-11, 2027', snapshot: structuredClone(DRIVER) });
    expect(routeCalls(b).map(c => c.routeScope.departureTimeBucket)).toEqual(['2027-07-10', '2027-07-10']);
    const [first, second] = edgesOf(r);
    expect(first).toMatchObject({ status: 'verified', durationSeconds: 1700 });
    expect(second).toMatchObject({ status: 'verified', durationSeconds: 900 });
    expect(first).not.toHaveProperty('routeTiming');
    expect(second).not.toHaveProperty('routeTiming');
    expect(researchOutput(h.model)).not.toHaveProperty('routeTiming');
  });

  test('a winter-dated trip keeps the real winter detour: on those dates it is the drive', async () => {
    const b = backend();
    const h = harness(b, ask({ dates: { startDate: '2027-01-10', endDate: '2027-01-11' } }));
    const r = await h.run({ message: 'Plan Yellowstone January 10-11, 2027', snapshot: structuredClone(DRIVER) });
    expect(edgesOf(r)[0]).toMatchObject({ status: 'verified', durationSeconds: 9272, distanceMeters: 122226,
      routeTiming: { basis: 'travel_dates', seasonalClosureApplies: true } });
  });

  test('exact traveler dates route for those dates even when research omitted them', async () => {
    const b = backend();
    const h = harness(b);
    const r = await h.run({ message: 'Plan a 2-day Yellowstone trip', snapshot: structuredClone(DRIVER),
      requestContext: { formData: { startDate: '2027-07-10' } } });
    expect(routeCalls(b)[0].routeScope.departureTimeBucket).toBe('2027-07-10');
    expect(edgesOf(r)[0]).toMatchObject({ status: 'verified', durationSeconds: 1700 });
    expect(edgesOf(r)[0]).not.toHaveProperty('routeTiming');
  });
});

describe('Google routes on today\'s winter roads whatever the departure date', () => {
  test('summer-dated trip: the winter detour is not shown as the July drive', async () => {
    const b = backend({ todaysRoads: true, maxRouteLegs: 6 });
    const h = harness(b, ask({ dates: { startDate: '2027-07-10', endDate: '2027-07-11' },
      legs: [{ from: WEST_THUMB.name, to: OLD_FAITHFUL.name }, { from: OLD_FAITHFUL.name, to: GRAND_PRISMATIC.name }] }));
    const r = await h.run({ message: 'Plan Yellowstone July 10-11, 2027', snapshot: structuredClone(DRIVER) });
    expect(routeCalls(b).map(c => c.routeScope.departureTimeBucket)).toEqual(['2027-07-10', '2027-07-10']);
    const [detour, normal] = edgesOf(r);
    expect(detour).toMatchObject({ status: 'unverified', durationSeconds: null, distanceMeters: null,
      routeTiming: { basis: 'travel_dates', seasonalRoadAccess: true } });
    expect(normal).toMatchObject({ status: 'verified', durationSeconds: 900 });
    expect(normal).not.toHaveProperty('routeTiming');
    expect(JSON.stringify(r.response)).not.toMatch(/9272|122226|154\.5/);
    const output = researchOutput(h.model);
    expect(output.travelTimes[0]).toMatchObject({ status: 'unresolved', reason: 'seasonal_road_access' });
    expect(output.travelTimes[0]).not.toHaveProperty('minutes');
    expect(output.routeTiming).toMatchObject({ basis: 'travel_dates' });
    expect(output.routeTiming.note).toMatch(/cannot be verified/);
    expect(JSON.stringify(output)).not.toMatch(/9272|122226/);
  });

  test('winter-dated trip: the same detour is the real January drive and keeps its time', async () => {
    const b = backend({ todaysRoads: true, maxRouteLegs: 6 });
    const h = harness(b, ask({ dates: { startDate: '2027-01-10', endDate: '2027-01-11' },
      legs: [{ from: WEST_THUMB.name, to: OLD_FAITHFUL.name }] }));
    const r = await h.run({ message: 'Plan Yellowstone January 10-11, 2027', snapshot: structuredClone(DRIVER) });
    expect(edgesOf(r)[0]).toMatchObject({ status: 'verified', durationSeconds: 9272,
      routeTiming: { basis: 'travel_dates', seasonalClosureApplies: true } });
    expect(researchOutput(h.model).travelTimes[0]).toMatchObject({ status: 'measured', minutes: 155, seasonalClosureApplies: true });
    expect(researchOutput(h.model).routeTiming.note).toMatch(/expected to last through the travel dates/);
  });

  test('summer month trip: no time for the detour', async () => {
    const b = backend({ todaysRoads: true });
    const h = harness(b);
    const r = await h.run({ message: 'Plan a 2-day Yellowstone trip', snapshot: structuredClone(DRIVER),
      requestContext: { formData: { travelMonth: 'July' } } });
    expect(edgesOf(r)[0]).toMatchObject({ status: 'unverified', durationSeconds: null,
      routeTiming: { basis: 'travel_month', month: 'July 2027', seasonalRoadAccess: true } });
    expect(edgesOf(r)[1]).toMatchObject({ status: 'verified', routeTiming: { basis: 'travel_month', month: 'July 2027' } });
  });

  test('undated trip: unchanged, no time for the detour', async () => {
    const b = backend({ todaysRoads: true });
    const h = harness(b);
    const r = await h.run({ message: 'Plan a 2-day Yellowstone trip', snapshot: structuredClone(DRIVER) });
    expect(edgesOf(r)[0]).toMatchObject({ status: 'unverified', durationSeconds: null,
      routeTiming: { basis: 'current_roads', seasonalRoadAccess: true } });
  });
});

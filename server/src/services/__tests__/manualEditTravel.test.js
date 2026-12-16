'use strict';

const { applyManualMutation } = require('../manualTripMutation');
const { createManualEditRouteMeasurer } = require('../manualEditRoutes');

const NOW = new Date('2027-06-01T12:00:00Z');
const loc = (lat, lon) => ({ status: 'resolved', lat, lon });
const stop = (id, lat, lon, extra = {}) => ({ id, order: 1, type: 'viewpoint', name: `Place ${id}`, note: '', timeWindow: 'Morning', duration: 30,
  canonicalPlaceId: `place:${id}`, evidenceRef: `ev-${id}`, location: loc(lat, lon), ...extra });
const verified = (a, b, seconds) => ({ sourceStopId: a, targetStopId: b, relationship: 'transfer', modeIntent: 'drive', modeAuthority: 'traveler',
  travelMode: 'driving', status: 'verified', durationSeconds: seconds, distanceMeters: seconds * 10,
  source: { evidenceId: `ev-route-${a}-${b}`, provider: 'google_maps', url: null } });
const shape = (ids) => ({ type: 'sightseeing', startPeriod: 'morning', endPeriod: 'evening', summary: 'Places.',
  blocks: [{ kind: 'outing', periods: ['morning', 'midday', 'afternoon'], label: 'Out', note: 'Go.', stopIds: ids },
    { kind: 'downtime', periods: ['evening'], label: 'Evening', note: 'Rest.', stopIds: [] }] });

function plan() {
  return {
    days: [
      { id: 'day-1', dayNumber: 1, label: 'Day 1', overnightLocation: 'Base',
        stops: [stop('a', 40, -110), stop('b', 40.1, -110, { drivingTimeFromPreviousMin: 10 }), stop('c', 40.2, -110, { drivingTimeFromPreviousMin: 20 })],
        dayStructure: shape(['a', 'b', 'c']), travelEdges: [verified('a', 'b', 600), verified('b', 'c', 1200)] },
      { id: 'day-2', dayNumber: 2, label: 'Day 2', overnightLocation: 'Base',
        stops: [stop('d', 41, -111), stop('e', 41.1, -111, { drivingTimeFromPreviousMin: 15 })],
        dayStructure: shape(['d', 'e']), travelEdges: [verified('d', 'e', 900)] },
    ],
  };
}
const edges = (result, dayId) => result.plan.days.find((d) => d.id === dayId).travelEdges;
const stopOf = (result, id) => result.plan.days.flatMap((d) => d.stops).find((s) => s.id === id);

describe('manual edits keep unaffected travel times and mark only new segments', () => {
  test('remove_stop: the surviving pair loses nothing; the new adjacency is pending', () => {
    const r = applyManualMutation(plan(), { op: 'remove_stop', stopId: 'c' });
    expect(edges(r, 'day-1')).toEqual([verified('a', 'b', 600)]);
    expect(r.pendingEdges).toEqual([]);
    expect(stopOf(r, 'b').drivingTimeFromPreviousMin).toBe(10);

    const middle = applyManualMutation(plan(), { op: 'remove_stop', stopId: 'b' });
    expect(edges(middle, 'day-1')).toEqual([expect.objectContaining({ sourceStopId: 'a', targetStopId: 'c', status: 'unverified', durationSeconds: null })]);
    expect(middle.pendingEdges).toEqual([{ dayId: 'day-1', sourceStopId: 'a', targetStopId: 'c' }]);
    // c's old 20-minute figure belonged to b→c; it must not be shown for a→c.
    expect(stopOf(middle, 'c').drivingTimeFromPreviousMin).toBeUndefined();
  });

  test('reorder within a day: only changed pairs are pending', () => {
    const r = applyManualMutation(plan(), { op: 'move_stop', stopId: 'a', toDayId: 'day-1', index: 2 }); // b, c, a
    expect(edges(r, 'day-1')).toEqual([verified('b', 'c', 1200), expect.objectContaining({ sourceStopId: 'c', targetStopId: 'a', status: 'unverified' })]);
    expect(r.pendingEdges).toEqual([{ dayId: 'day-1', sourceStopId: 'c', targetStopId: 'a' }]);
    expect(stopOf(r, 'b').drivingTimeFromPreviousMin).toBeUndefined(); // now first
    expect(stopOf(r, 'c').drivingTimeFromPreviousMin).toBe(20); // predecessor unchanged
    expect(edges(r, 'day-2')).toEqual([verified('d', 'e', 900)]);
  });

  test('cross-day move: both days reconcile; untouched pairs keep their times', () => {
    const r = applyManualMutation(plan(), { op: 'move_stop', stopId: 'b', toDayId: 'day-2', index: 1 }); // day1 a,c ; day2 d,b,e
    expect(edges(r, 'day-1')).toEqual([expect.objectContaining({ sourceStopId: 'a', targetStopId: 'c', status: 'unverified' })]);
    expect(edges(r, 'day-2').map((e) => [e.sourceStopId, e.targetStopId, e.status]))
      .toEqual([['d', 'b', 'unverified'], ['b', 'e', 'unverified']]);
    expect(r.pendingEdges).toHaveLength(3);
    expect(stopOf(r, 'b').drivingTimeFromPreviousMin).toBeUndefined();
    expect(stopOf(r, 'e').drivingTimeFromPreviousMin).toBeUndefined();
  });

  test('add_day and remove_day leave every other day byte-identical', () => {
    const before = plan();
    const added = applyManualMutation(before, { op: 'add_day', afterDayNumber: 1 });
    expect(added.pendingEdges).toEqual([]);
    expect(edges(added, 'day-1')).toEqual(before.days[0].travelEdges);
    expect(edges(added, 'day-2')).toEqual(before.days[1].travelEdges);
    const removed = applyManualMutation(before, { op: 'remove_day', dayId: 'day-1' });
    expect(removed.plan.days[0].travelEdges).toEqual(before.days[1].travelEdges);
    expect(removed.plan.days[0].stops).toEqual(before.days[1].stops);
  });

  test('add_place: keeps unaffected segments (no longer drops the whole day)', () => {
    const seed = { ...stop('x', 40.05, -110), id: undefined };
    const r = applyManualMutation(plan(), { op: 'add_place', dayId: 'day-1', index: 3, stop: seed });
    const newId = r.plan.days[0].stops[3].id;
    expect(edges(r, 'day-1')).toEqual([verified('a', 'b', 600), verified('b', 'c', 1200),
      expect.objectContaining({ sourceStopId: 'c', targetStopId: newId, status: 'unverified' })]);
    expect(r.pendingEdges).toEqual([{ dayId: 'day-1', sourceStopId: 'c', targetStopId: newId }]);
  });

  test('pairs inside one activity group are not transfers', () => {
    const p = plan();
    p.days[0].activityGroups = [{ stopIds: ['a', 'c'] }];
    const r = applyManualMutation(p, { op: 'remove_stop', stopId: 'b' });
    expect(edges(r, 'day-1')).toEqual([]);
    expect(r.pendingEdges).toEqual([]);
  });

  test('the input plan is never mutated', () => {
    const p = plan();
    const copy = JSON.parse(JSON.stringify(p));
    applyManualMutation(p, { op: 'move_stop', stopId: 'b', toDayId: 'day-2', index: 0 });
    expect(p).toEqual(copy);
  });
});

describe('measuring only the new segments', () => {
  const route = (seconds) => ({ distanceMeters: seconds * 12, durationSeconds: seconds });
  function fakeProvider(impl) {
    const { createMapsEvidenceProvider } = require('../providers/mapsEvidenceProvider');
    const real = createMapsEvidenceProvider({ mapsClient: { getRoute: async () => null }, now: () => NOW });
    const fetch = jest.fn(async (request, opts) => ({ raw: await impl(request.parameters, opts), metadata: { observedAt: NOW.toISOString() } }));
    return { provider: { ...real, fetch }, fetch };
  }
  const measurer = (impl, options = {}) => {
    const fake = fakeProvider(impl);
    return { ...fake, m: createManualEditRouteMeasurer({ provider: fake.provider, now: () => NOW, ...options }) };
  };
  const removeB = () => applyManualMutation(plan(), { op: 'remove_stop', stopId: 'b' });

  test('a new segment is measured and shown; unaffected segments are untouched', async () => {
    const r = removeB();
    const { m, fetch } = measurer(async () => route(1500));
    const out = await m.measurePendingEdges(r.plan, r.pendingEdges, { planningState: { transportation: { rentalCar: true } } });
    expect(fetch).toHaveBeenCalledTimes(1);
    const edge = out.plan.days[0].travelEdges[0];
    expect(edge).toMatchObject({ sourceStopId: 'a', targetStopId: 'c', status: 'verified', travelMode: 'driving', durationSeconds: 1500,
      modeIntent: 'drive', modeAuthority: 'traveler', source: { provider: 'google_maps' } });
    expect(edge.source.evidenceId).toMatch(/^ev_[0-9a-f]{24}$/);
    expect(out.plan.days[0].stops[1].drivingTimeFromPreviousMin).toBe(25);
    expect(out.plan.days[1]).toEqual(r.plan.days[1]);
    expect(out.telemetry).toMatchObject({ pending: 1, requested: 1, measured: 1, unverified: 0 });
  });

  test('a verified measurement already in the trip is reused without a request', async () => {
    const p = plan();
    p.days[1].stops.push(stop('a2', 40, -110, { canonicalPlaceId: 'place:a' }), stop('c2', 40.2, -110, { canonicalPlaceId: 'place:c' }));
    p.days[1].dayStructure = shape(['d', 'e', 'a2', 'c2']);
    p.days[1].travelEdges.push({ ...verified('a2', 'c2', 1400), source: { evidenceId: 'ev-known', provider: 'google_maps', url: null } });
    const r = applyManualMutation(p, { op: 'remove_stop', stopId: 'b' });
    const { m, fetch } = measurer(async () => route(9999));
    const out = await m.measurePendingEdges(r.plan, r.pendingEdges, {});
    expect(fetch).not.toHaveBeenCalled();
    expect(out.plan.days[0].travelEdges[0]).toMatchObject({ status: 'verified', durationSeconds: 1400, source: { evidenceId: 'ev-known' } });
    expect(out.telemetry.reused).toBe(1);
  });

  test('the same place pair is requested once', async () => {
    const r = removeB();
    const pending = [...r.pendingEdges, ...r.pendingEdges];
    const { m, fetch } = measurer(async () => route(1500));
    await m.measurePendingEdges(r.plan, pending, {});
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['provider failure', async () => { throw Object.assign(new Error('down'), { code: 'ECONNRESET' }); }, 'provider_failed'],
    ['no route', async () => null, 'no_result'],
  ])('%s leaves the segment unverified with no time', async (_, impl, reason) => {
    const r = removeB();
    const { m } = measurer(impl);
    const out = await m.measurePendingEdges(r.plan, r.pendingEdges, {});
    expect(out.plan.days[0].travelEdges[0]).toMatchObject({ status: 'unverified', durationSeconds: null, source: null });
    expect(out.plan.days[0].stops[1].drivingTimeFromPreviousMin).toBeUndefined();
    expect(out.telemetry.reasons).toEqual({ [reason]: 1 });
  });

  test('a slow provider times out into unverified, never an estimate', async () => {
    const r = removeB();
    const { m } = measurer((params, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    }), { timeoutMs: 20 });
    const out = await m.measurePendingEdges(r.plan, r.pendingEdges, {});
    expect(out.plan.days[0].travelEdges[0].status).toBe('unverified');
    expect(out.telemetry.reasons).toEqual({ timeout: 1 });
  });

  test.each([
    ['driving prohibited with no alternative', { noCar: true }, 'mode_unavailable'],
    ['a shuttle-only traveler (not routable)', { mode: 'shuttle' }, 'mode_not_routable'],
  ])('%s: no request, unverified', async (_, transportation, reason) => {
    const r = removeB();
    const { m, fetch } = measurer(async () => route(1500));
    const out = await m.measurePendingEdges(r.plan, r.pendingEdges, { planningState: { transportation } });
    expect(fetch).not.toHaveBeenCalled();
    expect(out.telemetry.reasons).toEqual({ [reason]: 1 });
  });

  test('a walking traveler gets a walking measurement and no drive figure', async () => {
    const r = removeB();
    const { m, fetch } = measurer(async () => route(3000));
    const out = await m.measurePendingEdges(r.plan, r.pendingEdges, { planningState: { transportation: { mode: 'walking' } } });
    expect(fetch.mock.calls[0][0].parameters.travelMode).toBe('walking');
    expect(out.plan.days[0].travelEdges[0]).toMatchObject({ travelMode: 'walking', modeIntent: null, status: 'verified' });
    expect(out.plan.days[0].stops[1].drivingTimeFromPreviousMin).toBeUndefined();
  });

  describe('seasonal roads (same reading as the planner)', () => {
    // a (40,-110) -> c (40.2,-110) are ~22 km apart; 122 km of road is a closure detour.
    const detour = { distanceMeters: 122226, durationSeconds: 9272 };
    const driver = extra => ({ planningState: { transportation: { rentalCar: true }, ...extra } });

    test('undated trip: routed on current roads; a detour stays unverified with no time', async () => {
      const r = removeB();
      const { m, fetch } = measurer(async () => detour);
      const out = await m.measurePendingEdges(r.plan, r.pendingEdges, driver());
      expect(fetch.mock.calls[0][0].parameters.departureTimeBucket).toBe(NOW.toISOString());
      expect(out.plan.days[0].travelEdges[0]).toMatchObject({ status: 'unverified', durationSeconds: null, distanceMeters: null, source: null,
        routeTiming: { basis: 'current_roads', seasonalRoadAccess: true } });
      expect(out.plan.days[0].stops[1].drivingTimeFromPreviousMin).toBeUndefined();
      expect(out.telemetry.reasons).toEqual({ seasonal_road_access: 1 });
      expect(JSON.stringify(out.plan)).not.toMatch(/9272|122226/);
    });

    test('undated trip: an ordinary leg keeps its time, labelled as current roads', async () => {
      const r = removeB();
      const { m } = measurer(async () => route(1500));
      const out = await m.measurePendingEdges(r.plan, r.pendingEdges, driver());
      expect(out.plan.days[0].travelEdges[0]).toMatchObject({ status: 'verified', durationSeconds: 1500, routeTiming: { basis: 'current_roads' } });
    });

    test('saved travel month: routed for that month', async () => {
      const r = removeB();
      const { m, fetch } = measurer(async () => route(1500));
      const out = await m.measurePendingEdges(r.plan, r.pendingEdges, driver({ dates: { travelMonth: 'July' } }));
      expect(fetch.mock.calls[0][0].parameters.departureTimeBucket).toBe('2027-07-16T17:00:00.000Z');
      expect(out.plan.days[0].travelEdges[0]).toMatchObject({ status: 'verified', routeTiming: { basis: 'travel_month', month: 'July 2027' } });
    });

    test('saved summer dates: today\'s winter detour is not shown as the July drive', async () => {
      const r = removeB();
      const { m, fetch } = measurer(async () => detour);
      const out = await m.measurePendingEdges(r.plan, r.pendingEdges, driver({ dates: { startDate: '2027-07-10' } }));
      expect(fetch.mock.calls[0][0].parameters.departureTimeBucket).toBe('2027-07-10T00:00:00.000Z');
      expect(out.plan.days[0].travelEdges[0]).toMatchObject({ status: 'unverified', durationSeconds: null,
        routeTiming: { basis: 'travel_dates', seasonalRoadAccess: true } });
    });

    test('saved dates within the next two weeks: today\'s detour is the real drive and keeps its time', async () => {
      const r = removeB();
      const { m } = measurer(async () => detour);
      const out = await m.measurePendingEdges(r.plan, r.pendingEdges, driver({ dates: { startDate: '2027-06-05', endDate: '2027-06-07' } }));
      expect(out.plan.days[0].travelEdges[0]).toMatchObject({ status: 'verified', durationSeconds: 9272,
        routeTiming: { basis: 'travel_dates', seasonalClosureApplies: true } });
    });

    test('saved summer dates: an ordinary long route keeps its time and no annotation', async () => {
      const r = removeB();
      const { m } = measurer(async () => route(1500));
      const out = await m.measurePendingEdges(r.plan, r.pendingEdges, driver({ dates: { startDate: '2027-07-10' } }));
      expect(out.plan.days[0].travelEdges[0]).toMatchObject({ status: 'verified', durationSeconds: 1500 });
      expect(out.plan.days[0].travelEdges[0]).not.toHaveProperty('routeTiming');
    });
  });

  test('an unresolved stop location is never routed', async () => {
    const r = removeB();
    r.plan.days[0].stops[1].location = { status: 'unresolved' };
    const { m, fetch } = measurer(async () => route(1500));
    const out = await m.measurePendingEdges(r.plan, r.pendingEdges, {});
    expect(fetch).not.toHaveBeenCalled();
    expect(out.telemetry.reasons).toEqual({ location_unresolved: 1 });
  });
});

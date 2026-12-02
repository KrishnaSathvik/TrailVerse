'use strict';
/**
 * Phase 3 — planning-time travel legs. The model may ask read_travel to measure
 * specific legs; measured times reach the model BEFORE it proposes, unknown
 * stays unknown (never zero), and finalization reuses an equivalent measurement.
 * No live providers: the broker is a fake.
 */
const { withDayStructure } = require('../../../tests/helpers/dayStructure');
const { createSimpleRuntime } = require('../trailieSimpleRuntime');
const { createSimpleTravelTools, READ_TOOL } = require('../trailieTravelData');

const NOW = new Date('2026-09-30T12:00:00Z');
const answer = text => ({ completionStatus: 'completed', outputText: text, toolCalls: [] });
const action = (name, input, id = name) => ({ ...answer(''), toolCalls: [{ name, input, id }] });
const candidate = (topic, name, value = {}) => ({ topic, entityId: name, observedAt: NOW.toISOString(),
  claim: { identity: name, normalizedValue: { name, ...value } }, source: { provider: 'nps', sourceClass: 'official_owner', url: 'https://www.nps.gov/example' } });

function backend({ routeFails = false, overrides = {} } = {}) {
  const broker = { dispatchEphemeral: jest.fn(async ({ requirement: r }) => {
    if (r.topic === 'activities') {
      return { status: 'fulfilled', normalizedCandidates: [
        candidate('activities', 'First Overlook', { coordinates: { latitude: 40, longitude: -110 } }),
        candidate('activities', 'Second Overlook', { latitude: 41, longitude: -111 }),
        candidate('activities', 'Third Overlook', { latitude: 42, longitude: -112 }),
        candidate('activities', 'Unmapped Spot'),
      ] };
    }
    if (r.topic === 'driving_time') {
      if (routeFails) return { status: 'unsupported', reasonCode: 'provider_not_configured', normalizedCandidates: [] };
      return { status: 'fulfilled', normalizedCandidates: [{ ...candidate('driving_time', 'route', { durationSeconds: 1500, distanceMeters: 16093 }),
        source: { provider: 'google_maps', sourceClass: 'commercial_structured', url: null },
        scope: { route: { originEntityId: r.routeScope.origin.entityId, destinationEntityId: r.routeScope.destination.entityId, travelMode: r.routeScope.travelMode } } }] };
    }
    return { status: 'unsupported', reasonCode: 'provider_not_configured', normalizedCandidates: [] };
  }) };
  // Legs are opt-in in production; these tests exercise the enabled capability.
  const tools = createSimpleTravelTools({ broker, now: () => NOW, maxRouteLegs: 6,
    destinationResolver: async () => ({ entityId: 'nps:park:exmp', displayName: 'Example Park', latitude: 40, longitude: -110, sourceClass: 'official_owner' }),
    ...overrides });
  return { broker, tools };
}
const routeCalls = b => b.broker.dispatchEphemeral.mock.calls.filter(([r]) => r.requirement.topic === 'driving_time').map(([r]) => r.requirement);
const ask = (extra = {}) => ({ destination: 'Example Park', question: 'Does this day fit?', topics: ['activities'], ...extra });
const research = (b, args, snapshot = {}) => b.tools.execute('read_travel', args, { requestId: `r-${Math.random()}`, userMessage: 'Plan', snapshot });

describe('read_travel legs', () => {
  test('no legs → no routing calls and no travelTimes (simple questions are unaffected)', async () => {
    const b = backend();
    const result = await research(b, ask());
    expect(routeCalls(b)).toHaveLength(0);
    expect(result.modelContext).not.toHaveProperty('travelTimes');
    expect(result.routeLegs).toEqual({ requested: 0, measured: 0, unresolved: 0, notMeasured: 0 });
  });

  test('valid legs are measured with provenance, mode and distance', async () => {
    const b = backend();
    const result = await research(b, ask({ legs: [{ from: 'First Overlook', to: 'Second Overlook' }, { from: 'Second Overlook', to: 'Third Overlook' }] }));
    expect(routeCalls(b)).toHaveLength(2);
    expect(result.modelContext.travelTimes).toEqual([
      expect.objectContaining({ from: 'First Overlook', to: 'Second Overlook', mode: 'driving', status: 'measured', minutes: 25, miles: 10, provider: 'google_maps', evidenceId: expect.any(String) }),
      expect.objectContaining({ from: 'Second Overlook', to: 'Third Overlook', status: 'measured', minutes: 25 }),
    ]);
    expect(result.modelContext.travelTimesNote).toMatch(/unknown time, not zero/);
    expect(result.routeLegs).toEqual({ requested: 2, measured: 2, unresolved: 0, notMeasured: 0 });
  });

  test('a failed route is unresolved — never zero minutes', async () => {
    const b = backend({ routeFails: true });
    const result = await research(b, ask({ legs: [{ from: 'First Overlook', to: 'Second Overlook' }] }));
    const [leg] = result.modelContext.travelTimes;
    expect(leg).toMatchObject({ status: 'unresolved', reason: 'route_unavailable' });
    expect(leg).not.toHaveProperty('minutes');
  });

  test('an unknown place or a place without coordinates is unresolved and not routed', async () => {
    const b = backend();
    const result = await research(b, ask({ legs: [{ from: 'First Overlook', to: 'Nowhere In Particular' }, { from: 'First Overlook', to: 'Unmapped Spot' }] }));
    expect(result.modelContext.travelTimes.map(t => t.reason)).toEqual(['place_unresolved', 'location_unknown']);
    expect(routeCalls(b)).toHaveLength(0);
  });

  test('travel mode follows the request, and a car-free traveler with no usable mode gets no routing', async () => {
    const walking = backend();
    const result = await research(walking, ask({ travelMode: 'walking', legs: [{ from: 'First Overlook', to: 'Second Overlook' }] }));
    expect(routeCalls(walking).map(r => r.routeScope.travelMode)).toEqual(['walking']);
    expect(result.modelContext.travelTimes[0]).toMatchObject({ mode: 'walking', status: 'measured' });

    const carFree = backend();
    const blocked = await research(carFree, ask({ legs: [{ from: 'First Overlook', to: 'Second Overlook' }] }), { planningState: { transportation: { noCar: true } } });
    expect(routeCalls(carFree)).toHaveLength(0);
    expect(blocked.modelContext.travelTimes[0]).toMatchObject({ status: 'unresolved', reason: 'no_usable_travel_mode', mode: null });
  });

  test('duplicate legs are measured once and a place-to-itself leg is dropped', async () => {
    const b = backend();
    const result = await research(b, ask({ legs: [
      { from: 'First Overlook', to: 'Second Overlook' }, { from: 'first overlook', to: 'Second Overlook ' }, { from: 'Third Overlook', to: 'Third Overlook' },
    ] }));
    expect(routeCalls(b)).toHaveLength(1);
    expect(result.modelContext.travelTimes).toHaveLength(1);
  });

  test('legs beyond the limit are reported as not measured (incomplete, not verified)', async () => {
    const b = backend();
    const names = ['First Overlook', 'Second Overlook', 'Third Overlook'];
    const legs = [];
    for (const from of names) for (const to of names) if (from !== to) legs.push({ from, to });
    legs.push({ from: 'First Overlook', to: 'Unmapped Spot' }, { from: 'Unmapped Spot', to: 'Third Overlook' });
    const result = await research(b, ask({ legs }));
    expect(result.routeLegs).toMatchObject({ requested: 8, notMeasured: 2 });
    expect(result.modelContext.travelTimes.slice(6).every(t => t.status === 'not_measured' && t.reason === 'leg_limit_reached')).toBe(true);
    expect(routeCalls(b)).toHaveLength(6);
  });

  test('the limit is configurable (0–6) and reflected in the tool schema; oversized input is rejected', async () => {
    const two = backend({ overrides: { maxRouteLegs: 2 } });
    expect(two.tools.definitions[0].input_schema.properties.legs.maxItems).toBe(2);
    expect(READ_TOOL.input_schema.properties.legs.maxItems).toBe(6);
    expect(() => backend({ overrides: { maxRouteLegs: 7 } })).toThrow('Invalid route leg limit');
    const many = Array.from({ length: 25 }, (_, i) => ({ from: `A${i}`, to: `B${i}` }));
    const rejected = await research(backend(), ask({ legs: many }));
    expect(rejected).toMatchObject({ status: 'unsupported', unresolved: [{ reasonCode: 'invalid_legs' }] });
    const malformed = await research(backend(), ask({ legs: [{ from: 'A' }] }));
    expect(malformed.unresolved[0].reasonCode).toBe('invalid_legs');
  });

  test('legs are opt-in (TRAILIE_PLANNING_LEGS=on); off restores the pre-legs tool and measures no legs', async () => {
    const { planningLegsLimit, PRE_LEGS_READ_TOOL_DESCRIPTION } = require('../trailieTravelData');
    expect(planningLegsLimit({})).toBe(0);
    expect(planningLegsLimit({ TRAILIE_PLANNING_LEGS: 'yes' })).toBe(0);
    expect(planningLegsLimit({ TRAILIE_PLANNING_LEGS: ' ON ' })).toBe(6);
    expect(planningLegsLimit({ TRAILIE_PLANNING_LEGS: 'off' })).toBe(0);
    expect(planningLegsLimit({ TRAILIE_PLANNING_LEGS: 'on' })).toBe(6);
    const off = backend({ overrides: { maxRouteLegs: 0 } });
    const definition = off.tools.definitions[0];
    expect(definition.input_schema.properties.legs).toBeUndefined();
    expect(definition.description).toBe(PRE_LEGS_READ_TOOL_DESCRIPTION);
    expect(READ_TOOL.input_schema.properties.legs).toBeDefined();
    const result = await research(off, ask({ legs: [{ from: 'First Overlook', to: 'Second Overlook' }] }));
    expect(routeCalls(off)).toHaveLength(0);
    expect(result.routeLegs).toMatchObject({ requested: 0, measured: 0 });
    // A stray `legs` argument is ignored entirely: nothing about legs reaches the model.
    expect(result.modelContext).toBeDefined();
    expect(result.modelContext).not.toHaveProperty('travelTimes');
  });

  test('the tool description no longer claims routes are resolved during research', () => {
    expect(READ_TOOL.description).not.toMatch(/dependent routes/);
    expect(READ_TOOL.description).toMatch(/measured only for the legs you list/);
  });
});

describe('planning-time legs in the runtime', () => {
  const plan = (names = ['First Overlook', 'Second Overlook']) => withDayStructure({ parkName: 'Example Park', intro: 'A measured day.', days: [{ id: 'd1', dayNumber: 1, label: 'Day 1', stops:
    names.map((name, i) => ({ id: `s${i}`, order: i + 1, name, type: 'viewpoint', duration: 30, note: '', why: 'A distinct view', startTime: '' })) }] });
  function harness(outputs, tools) {
    const model = jest.fn(); outputs.forEach(o => model.mockResolvedValueOnce(o));
    return { model, run: createSimpleRuntime({ model, travelTools: tools, now: () => NOW }) };
  }

  test('the model sees measured travel times before it proposes, and finalization reuses them', async () => {
    const b = backend();
    const h = harness([
      action('read_travel', ask({ legs: [{ from: 'First Overlook', to: 'Second Overlook' }] })),
      action('propose_trip_update', { response: 'About 25 minutes between the overlooks.', plan: plan() }),
    ], b.tools);
    const r = await h.run({ message: 'Plan a day', snapshot: { planningState: { transportation: { rentalCar: true } } } });
    expect(r.status).toBe('complete');
    // The second model call (the decision) already holds the measured leg.
    const researchOutput = h.model.mock.calls[1][0].input.find(item => item.type === 'function_call_output');
    expect(JSON.parse(researchOutput.output).travelTimes).toEqual([
      expect.objectContaining({ from: 'First Overlook', to: 'Second Overlook', status: 'measured', minutes: 25, mode: 'driving' }),
    ]);
    // One routing request total: research measured it, finalization reused it.
    expect(routeCalls(b)).toHaveLength(1);
    const edge = r.response.itineraryData.days[0].travelEdges[0];
    expect(edge).toMatchObject({ status: 'verified', travelMode: 'driving', durationSeconds: 1500 });
    expect(r.telemetry.tools[0].routeLegs).toEqual({ requested: 1, measured: 1, unresolved: 0, notMeasured: 0 });
    expect(JSON.stringify(r.telemetry.tools[0].routeLegStatuses)).not.toMatch(/Overlook/);
  });

  test('a measurement is reused only for the same pair and mode', async () => {
    const b = backend();
    const context = { requestId: 'same-session', userMessage: 'Plan', snapshot: {} };
    const leg = [{ from: 'First Overlook', to: 'Second Overlook' }];
    await b.tools.execute('read_travel', ask({ travelMode: 'walking', legs: leg }), context);
    await b.tools.execute('read_travel', ask({ travelMode: 'driving', legs: leg }), context);
    await b.tools.execute('read_travel', ask({ travelMode: 'driving', legs: leg }), context);
    await b.tools.execute('read_travel', ask({ travelMode: 'driving', legs: [{ from: 'Second Overlook', to: 'First Overlook' }] }), context);
    // walking, driving, then the reverse direction — the repeated driving leg is reused.
    expect(routeCalls(b).map(r => `${r.routeScope.travelMode}`)).toEqual(['walking', 'driving', 'driving']);
  });

  test('validation never treats an unmeasured leg as a verified route', async () => {
    const b = backend({ routeFails: true });
    const h = harness([
      action('read_travel', ask({ legs: [{ from: 'First Overlook', to: 'Second Overlook' }] })),
      action('propose_trip_update', { response: 'Two overlooks; driving time unconfirmed.', plan: plan() }),
    ], b.tools);
    const r = await h.run({ message: 'Plan a day', snapshot: { planningState: { transportation: { rentalCar: true } } } });
    const edge = r.response.itineraryData.days[0].travelEdges[0];
    expect(edge).toMatchObject({ status: 'unverified', durationSeconds: null });
    expect(r.response.itineraryData.days[0].stops[1]).not.toHaveProperty('drivingTimeFromPreviousMin');
  });
});

describe('website / MCP parity', () => {
  test('every Trailie route, including MCP plan-itinerary, uses the one handler and one tool factory', () => {
    const fs = require('fs');
    const path = require('path');
    const source = fs.readFileSync(path.resolve(__dirname, '../../routes/modelFirstTrailie.js'), 'utf8');
    for (const route of ['/chat', '/chat-stream', '/chat-anonymous', '/chat-anonymous-stream', '/plan-itinerary']) {
      expect(source).toMatch(new RegExp(`router\\.post\\('${route}', (?:[a-zA-Z]+, )?handle\\);`));
    }
    expect(source.match(/createSimpleTravelTools\(/g)).toHaveLength(1);
    expect(require('../trailieSimpleTools').createSimpleTravelTools).toBe(createSimpleTravelTools);
  });
});

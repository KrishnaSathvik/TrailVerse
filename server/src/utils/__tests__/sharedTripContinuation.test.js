'use strict';

/**
 * Anonymous shared trips + "Continue this trip" (Dec 2026).
 *
 * The owner trip fixture is stuffed with LEAK-* markers in every private place
 * (account, form inputs, planning state, internal plan fields, message
 * internals). A copy is built only from the public share payload, so no marker
 * may appear in what a viewer gets.
 */

const { buildSharedTripPayload } = require('../sharedTripPayload');
const {
  SHARED_TRIP_HISTORY_ORIGIN,
  buildSharedTripSeedMessages,
  buildSharedTripCopyForUser,
  buildSharedTripGuestSeed,
  countSharedCopies,
} = require('../sharedTripContinuation');
const { selectGuestCanonicalPlanForMigration } = require('../guestCanonicalPlanMigration');
const { deriveTrailieStoredPresentation, VIEWER_CONTEXT } = require('../trailieStoredPresentation');
const { hashPayload } = require('../canonicalResponse');

const records = require('../../../../docs/audits/trailie-itinerary-comparison-2026-10-16-plans.json');
const realPlan = (scenario) => structuredClone(
  records.find((r) => r.environment === 'local' && r.scenario === scenario && r.turn === 2)
    .latestPersistedLocalItinerary
);

const LEAK = /LEAK-[A-Za-z]+/g;
const leaksIn = (value) => [...new Set(JSON.stringify(value ?? null).match(LEAK) || [])].sort();

function ownerTrip({ scenario = 'Zion/Bryce', shareScope = 'full_conversation', conversation, plan } = {}) {
  const base = realPlan(scenario);
  return {
    _id: 'owner-trip-id',
    userId: 'owner-user-id',
    shareId: 'share-abc',
    shareScope,
    title: 'Zion and Bryce road trip',
    parkName: 'Zion National Park',
    parkCode: 'zion',
    formData: { homeCity: 'LEAK-HomeCity', budget: 'LEAK-Budget', notes: 'LEAK-Notes' },
    planningState: { travelers: 'LEAK-PlanningState' },
    entryContext: { source: 'LEAK-EntryContext' },
    createdAt: new Date('2026-12-01T12:00:00Z'),
    conversation: conversation || [
      { role: 'user', content: 'Zion and Bryce, five days from Vegas', provider: 'LEAK-Provider' },
      { role: 'assistant', content: 'Stay in Springdale and Tropic. Here is your plan.', model: 'LEAK-Model',
        reviewMeta: { prompt: 'LEAK-Reviewer' } },
      { role: 'user', content: 'Can day 2 start later?' },
      { role: 'assistant', content: 'Day 2 now starts after breakfast in Springdale.' },
    ],
    plan: plan === undefined ? {
      ...base,
      responseId: 'owner-response',
      responseVersion: 3,
      itineraryHash: 'owner-itinerary-hash',
      reviewMeta: { reviewerPrompt: 'LEAK-ReviewMeta' },
      auditTrail: { npsFacts: 'LEAK-AuditTrail' },
      persistenceDecision: 'LEAK-Persistence',
    } : plan,
  };
}

describe('anonymous share payload', () => {
  test('carries no sharedBy field and no owner identity', () => {
    const payload = buildSharedTripPayload(ownerTrip(), { scope: 'full_conversation', sharedBy: { name: 'LEAK-Name' } });
    expect(payload).not.toHaveProperty('sharedBy');
    expect(JSON.stringify(payload)).not.toMatch(/owner-user-id|LEAK-Name/);
  });
});

describe('seed messages', () => {
  const now = new Date('2026-12-11T15:00:00Z');
  let n = 0;
  const randomUUID = () => `seed-response-${++n}`;

  test('copies the public conversation and puts the plan on the last assistant reply', () => {
    const trip = ownerTrip();
    const payload = buildSharedTripPayload(trip, { scope: trip.shareScope });
    const seed = buildSharedTripSeedMessages(payload, { now, randomUUID, conversationId: 'conv-1' });

    expect(seed.map((m) => [m.role, m.content])).toEqual(payload.conversation.map((m) => [m.role, m.content]));
    expect(seed.every((m) => m.historyOrigin === SHARED_TRIP_HISTORY_ORIGIN && m.conversationId === 'conv-1')).toBe(true);
    const times = seed.map((m) => m.timestamp.getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(new Set(times).size).toBe(times.length);

    const withPlan = seed.filter((m) => m.canonicalPlan);
    expect(withPlan).toHaveLength(1);
    expect(seed.indexOf(withPlan[0])).toBe(seed.length - 1);
    expect(withPlan[0].canonicalPlan.days).toEqual(payload.plan.days);
    expect(withPlan[0].responseId).not.toBe('owner-response');
    expect(withPlan[0].contentHash).toBe(hashPayload(withPlan[0].content));
    expect(leaksIn(seed)).toEqual([]);
  });

  test('the seeded plan displays for its new owner and survives a later sign-in', () => {
    const trip = ownerTrip();
    const seed = buildSharedTripSeedMessages(buildSharedTripPayload(trip, { scope: trip.shareScope }), { now, randomUUID });
    const owner = seed.find((m) => m.canonicalPlan);

    const shown = deriveTrailieStoredPresentation({
      response: owner, canonicalPlan: owner.canonicalPlan, viewerContext: VIEWER_CONTEXT.OWNER,
    });
    expect(shown.showItinerary).toBe(true);
    expect(shown.showProse).toBe(true);

    const migrated = selectGuestCanonicalPlanForMigration(seed, { parkName: trip.parkName, parkCode: trip.parkCode });
    expect(migrated).not.toBeNull();
    expect(migrated.days).toEqual(owner.canonicalPlan.days);
    expect(migrated.responseId).toBe(owner.responseId);
    expect(migrated.itineraryHash).toBe(owner.itineraryHash);
  });

  test.each(['Chicago', 'Acadia', 'Yellowstone', 'Olympic'])('round-trips the real %s plan', (scenario) => {
    const trip = ownerTrip({ scenario });
    const payload = buildSharedTripPayload(trip, { scope: trip.shareScope });
    const seed = buildSharedTripSeedMessages(payload, { now, randomUUID });
    const migrated = selectGuestCanonicalPlanForMigration(seed, {});
    expect(migrated?.days).toEqual(payload.plan.days);
  });

  test('a plan-only share becomes one assistant reply carrying the plan', () => {
    const trip = ownerTrip({ shareScope: 'plan_only' });
    const payload = buildSharedTripPayload(trip, { scope: trip.shareScope });
    expect(payload.conversation).toEqual([]);
    const seed = buildSharedTripSeedMessages(payload, { now, randomUUID });
    expect(seed).toHaveLength(1);
    expect(seed[0].role).toBe('assistant');
    expect(seed[0].content.length).toBeGreaterThan(0);
    expect(seed[0].canonicalPlan.days).toEqual(payload.plan.days);
  });

  test('a conversation without a plan copies as plain messages', () => {
    const trip = ownerTrip({ plan: null });
    const seed = buildSharedTripSeedMessages(buildSharedTripPayload(trip, { scope: trip.shareScope }), { now, randomUUID });
    expect(seed).toHaveLength(4);
    expect(seed.some((m) => m.canonicalPlan || m.responseId)).toBe(false);
  });

  test('a share with nothing in it has nothing to continue', () => {
    const trip = ownerTrip({ shareScope: 'plan_only', plan: null, conversation: [{ role: 'user', content: 'Hi' }] });
    expect(buildSharedTripSeedMessages(buildSharedTripPayload(trip, { scope: trip.shareScope }), { now })).toEqual([]);
    expect(buildSharedTripCopyForUser(trip, { userId: 'viewer' })).toBeNull();
    expect(buildSharedTripGuestSeed(trip, { conversationId: 'c' })).toEqual([]);
  });
});

describe('signed-in copy', () => {
  test('is a new private trip for the viewer with no private owner data', () => {
    const trip = ownerTrip();
    const before = structuredClone(trip);
    const doc = buildSharedTripCopyForUser(trip, { userId: 'viewer-user-id' });

    expect(trip).toEqual(before); // the owner's trip is only read
    expect(doc.userId).toBe('viewer-user-id');
    expect(doc).not.toHaveProperty('shareId');
    expect(doc.formData).toEqual({});
    expect(doc.planningState).toBeUndefined();
    expect(doc.entryContext).toBeUndefined();
    expect(doc.title).toBe('Zion and Bryce road trip');
    expect(doc.parkCode).toBe('zion');
    expect(doc.conversation.map((m) => m.content)).toEqual(
      buildSharedTripPayload(trip, { scope: trip.shareScope }).conversation.map((m) => m.content)
    );
    expect(doc.plan.days).toEqual(buildSharedTripPayload(trip, { scope: trip.shareScope }).plan.days);
    expect(doc.plan.responseId).not.toBe('owner-response');
    expect(leaksIn(doc)).toEqual([]);
    expect(JSON.stringify(doc)).not.toMatch(/owner-user-id|owner-trip-id/);
  });
});

describe('guest copies', () => {
  test('counts distinct shared copies in a session', () => {
    const session = {
      messages: [
        { role: 'user', content: 'a', historyOrigin: 'shared_trip', conversationId: 'c1' },
        { role: 'assistant', content: 'b', historyOrigin: 'shared_trip', conversationId: 'c1' },
        { role: 'user', content: 'c', historyOrigin: 'shared_trip', conversationId: 'c2' },
        { role: 'user', content: 'd', conversationId: 'c3' },
        { role: 'user', content: 'e', historyOrigin: 'device_recovery' },
      ],
    };
    expect(countSharedCopies(session)).toBe(2);
  });
});

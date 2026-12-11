'use strict';

/**
 * "Continue this trip" as a guest, then sign in: the shared copy moves to the
 * new account through the existing guest -> account path, keeps the plan, and
 * Trailie can keep planning it.
 */

const mongoose = require('mongoose');
const { startTransactionalMongo } = require('../../../tests/support/transactionalMongo');
const { migrateGuestConversation } = require('../guestConversationMigration');
const { mintGuestSessionId } = require('../../utils/anonymousIdGenerator');
const { buildSharedTripGuestSeed, buildSharedTripCopyForUser } = require('../../utils/sharedTripContinuation');
const { buildSharedTripPayload } = require('../../utils/sharedTripPayload');
const { createSimpleRuntime } = require('../trailieSimpleRuntime');
const { createSimpleTripStore } = require('../trailieSimpleStore');

let harness;
let AnonymousSession;
let TripPlan;

beforeAll(async () => {
  harness = await startTransactionalMongo();
  const guestSchema = require('../../models/AnonymousSession').schema.clone();
  guestSchema.set('autoIndex', false);
  AnonymousSession = harness.connection.model('AnonymousSession', guestSchema);
  TripPlan = harness.modelFrom(require('../../models/TripPlan'));
  await Promise.all([AnonymousSession.createCollection(), TripPlan.createCollection()]);
});
afterAll(async () => { await harness?.stop(); });

const records = require('../../../../docs/audits/trailie-itinerary-comparison-2026-10-16-plans.json');

function sharedTrip(scenario) {
  const plan = structuredClone(
    records.find((r) => r.environment === 'local' && r.scenario === scenario && r.turn === 2)
      .latestPersistedLocalItinerary
  );
  return {
    userId: new mongoose.Types.ObjectId(),
    shareId: `share-${scenario}`,
    shareScope: 'full_conversation',
    title: `${scenario} shared trip`,
    parkName: plan.parkName || scenario,
    parkCode: plan.parkCode || null,
    formData: { homeCity: 'Private City' },
    conversation: [
      { role: 'user', content: `Plan ${scenario} for me` },
      { role: 'assistant', content: `Your ${scenario} trip is ready.` },
    ],
    plan: { ...plan, responseId: 'owner-response', responseVersion: 2 },
  };
}

test.each(['Zion/Bryce', 'Acadia', 'Olympic'])('a guest copy of %s keeps its plan through sign-in and continuation', async (scenario) => {
  const shared = sharedTrip(scenario);
  const publicPlan = buildSharedTripPayload(shared, { scope: shared.shareScope }).plan;
  const anonymousId = mintGuestSessionId();
  const conversationId = `shared-${Math.random().toString(16).slice(2)}`;
  await AnonymousSession.create({
    anonymousId, ipAddress: '127.0.0.1', browserFingerprint: 'test', userAgent: 'test',
    messages: buildSharedTripGuestSeed(shared, { conversationId }),
  });

  const userId = new mongoose.Types.ObjectId();
  const tripId = await migrateGuestConversation({ AnonymousSession, TripPlan, anonymousId, userId, conversationId });
  const saved = await TripPlan.findById(tripId).lean();
  expect(String(saved.userId)).toBe(String(userId));
  expect(saved.plan.days).toEqual(publicPlan.days);
  expect(saved.formData ?? {}).toEqual({}); // mongoose drops an empty object
  expect(saved.conversation.map((m) => m.content)).toEqual(shared.conversation.map((m) => m.content));

  const model = jest.fn(async () => ({ completionStatus: 'completed', outputText: 'You can keep that pace.', toolCalls: [] }));
  const run = createSimpleRuntime({ model, travelTools: { definitions: [], execute: jest.fn() }, store: createSimpleTripStore({ TripPlan }) });
  const continued = await run({ userId: String(userId), tripId: String(tripId), message: 'Does this still leave time to rest?' });
  expect(continued.status).toBe('complete');
  expect((await TripPlan.findById(tripId).lean()).plan.days).toEqual(publicPlan.days);
});

test('a signed-in copy can be continued by Trailie', async () => {
  const shared = sharedTrip('Yellowstone');
  const userId = new mongoose.Types.ObjectId();
  const copy = await TripPlan.create(buildSharedTripCopyForUser(shared, { userId }));
  const model = jest.fn(async () => ({ completionStatus: 'completed', outputText: 'Mornings are quieter at the geysers.', toolCalls: [] }));
  const run = createSimpleRuntime({ model, travelTools: { definitions: [], execute: jest.fn() }, store: createSimpleTripStore({ TripPlan }) });
  const continued = await run({ userId: String(userId), tripId: String(copy._id), message: 'When is it least crowded?' });
  expect(continued.status).toBe('complete');
  expect(model).toHaveBeenCalledTimes(1);
});

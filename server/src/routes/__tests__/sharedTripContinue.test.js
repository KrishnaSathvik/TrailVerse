'use strict';

/**
 * Anonymous shared trips + "Continue this trip" — route level (Dec 2026).
 *   GET  /api/trips/shared/:shareId                    anonymous payload
 *   POST /api/trips/shared/:shareId/copy               signed-in private copy
 *   POST /api/trips/shared/:shareId/continue-as-guest  guest conversation seed
 */

const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');

const TripPlan = require('../../models/TripPlan');
const User = require('../../models/User');
const AnonymousSession = require('../../models/AnonymousSession');
const { mintGuestSessionId } = require('../../utils/anonymousIdGenerator');
const { selectGuestConversation } = require('../../utils/guestConversationScope');
const { MAX_SHARED_COPIES_PER_GUEST_SESSION } = require('../../utils/sharedTripContinuation');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use('/api/trips', require('../trips'));
app.use(require('../../middleware/errorHandler'));

const records = require('../../../../docs/audits/trailie-itinerary-comparison-2026-10-16-plans.json');
const realPlan = () => structuredClone(
  records.find((r) => r.environment === 'local' && r.scenario === 'Acadia' && r.turn === 2)
    .latestPersistedLocalItinerary
);

const LEAK = /LEAK-[A-Za-z]+/g;
const leaksIn = (value) => [...new Set(JSON.stringify(value ?? null).match(LEAK) || [])].sort();

async function makeUser(name) {
  const user = await User.create({
    name,
    email: `${name.toLowerCase().replace(/[^a-z]/g, '')}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`,
    password: 'password123',
    avatar: 'https://example.com/LEAK-Avatar.png',
  });
  const token = jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });
  return { user, token };
}

async function seedShare(owner, { shareScope = 'full_conversation', plan = realPlan(), conversation } = {}) {
  return TripPlan.create({
    userId: owner._id,
    title: 'Acadia long weekend',
    parkName: 'Acadia National Park',
    parkCode: 'acad',
    shareId: `share-${Math.random().toString(16).slice(2, 12)}`,
    shareScope,
    formData: { homeCity: 'LEAK-HomeCity' },
    planningState: { pace: 'LEAK-PlanningState' },
    conversation: conversation || [
      { role: 'user', content: 'Three days in Acadia in June' },
      { role: 'assistant', content: 'Here is a three-day Acadia plan with Cadillac sunrise.' },
    ],
    plan,
  });
}

let owner;
let viewer;

beforeEach(async () => {
  owner = await makeUser('LEAK-OwnerName Smith');
  viewer = await makeUser('Viewer Person');
});

describe('GET shared — anonymous', () => {
  test('never sends the owner name, avatar or email', async () => {
    const trip = await seedShare(owner.user);
    const res = await request(app).get(`/api/trips/shared/${trip.shareId}`);
    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('sharedBy');
    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/LEAK-OwnerName|LEAK-Avatar/);
    expect(body).not.toContain(owner.user.email);
    expect(body).not.toContain(String(owner.user._id));
  });
});

describe('POST copy — signed-in viewer', () => {
  test('requires sign-in', async () => {
    const trip = await seedShare(owner.user);
    const res = await request(app).post(`/api/trips/shared/${trip.shareId}/copy`);
    expect(res.status).toBe(401);
  });

  test('creates a private trip for the viewer and leaves the owner trip and link unchanged', async () => {
    const trip = await seedShare(owner.user);
    const ownerBefore = await TripPlan.findById(trip._id).lean();
    const sharedBefore = (await request(app).get(`/api/trips/shared/${trip.shareId}`)).body;

    const res = await request(app)
      .post(`/api/trips/shared/${trip.shareId}/copy`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(res.status).toBe(201);
    expect(res.body.data.ownTrip).toBe(false);

    const copy = await TripPlan.findById(res.body.data.tripId).lean();
    expect(String(copy.userId)).toBe(String(viewer.user._id));
    expect(copy.shareId).toBeUndefined();
    expect(copy.formData ?? {}).toEqual({}); // mongoose drops an empty object
    expect(copy.planningState).toBeFalsy();
    expect(copy.conversation.map((m) => m.content)).toEqual(sharedBefore.data.conversation.map((m) => m.content));
    expect(copy.plan.days).toEqual(sharedBefore.data.plan.days);
    expect(leaksIn(copy)).toEqual([]);

    // The viewer keeps planning in their copy ...
    await TripPlan.updateOne({ _id: copy._id }, {
      $push: { conversation: { role: 'user', content: 'VIEWER-ONLY follow-up' } },
      $set: { 'plan.days': [] },
    });
    // ... and neither the owner's trip nor the shared link changes.
    const ownerAfter = await TripPlan.findById(trip._id).lean();
    expect(ownerAfter.conversation).toEqual(ownerBefore.conversation);
    expect(ownerAfter.plan).toEqual(ownerBefore.plan);
    expect(ownerAfter.updatedAt.getTime()).toBe(ownerBefore.updatedAt.getTime());
    const sharedAfter = (await request(app).get(`/api/trips/shared/${trip.shareId}`)).body;
    expect(sharedAfter).toEqual(sharedBefore);
    expect(JSON.stringify(sharedAfter)).not.toContain('VIEWER-ONLY');
  });

  test('the owner reopens their own chat instead of a duplicate', async () => {
    const trip = await seedShare(owner.user);
    const count = await TripPlan.countDocuments({ userId: owner.user._id });
    const res = await request(app)
      .post(`/api/trips/shared/${trip.shareId}/copy`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ tripId: String(trip._id), ownTrip: true });
    expect(await TripPlan.countDocuments({ userId: owner.user._id })).toBe(count);
  });

  test('a missing share is 404 and an empty share is 422', async () => {
    const missing = await request(app)
      .post('/api/trips/shared/does-not-exist/copy')
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(missing.status).toBe(404);

    const empty = await seedShare(owner.user, { shareScope: 'plan_only', plan: null });
    const res = await request(app)
      .post(`/api/trips/shared/${empty.shareId}/copy`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(res.status).toBe(422);
  });
});

describe('POST continue-as-guest', () => {
  test('rejects a missing or malformed guest id', async () => {
    const trip = await seedShare(owner.user);
    for (const anonymousId of [undefined, 'anon_1234', 'guest_v2_not-a-uuid']) {
      const res = await request(app)
        .post(`/api/trips/shared/${trip.shareId}/continue-as-guest`)
        .send({ anonymousId });
      expect(res.status).toBe(400);
    }
  });

  test('seeds a new conversation in the guest session without touching quota or the owner', async () => {
    const trip = await seedShare(owner.user);
    const ownerBefore = await TripPlan.findById(trip._id).lean();
    const anonymousId = mintGuestSessionId();

    const res = await request(app)
      .post(`/api/trips/shared/${trip.shareId}/continue-as-guest`)
      .send({ anonymousId });
    expect(res.status).toBe(201);
    const { conversationId } = res.body.data;
    expect(conversationId).toMatch(/^[0-9a-f-]{36}$/);

    const session = await AnonymousSession.findOne({ anonymousId }).lean();
    expect(session.turns).toEqual([]);
    expect(session.completedTurnCount || 0).toBe(0);
    expect(selectGuestConversation(session).messages).toEqual([]); // default chat untouched
    const scoped = selectGuestConversation(session, conversationId).messages;
    expect(scoped.map((m) => m.content)).toEqual(ownerBefore.conversation.map((m) => m.content));
    expect(scoped.every((m) => m.historyOrigin === 'shared_trip')).toBe(true);
    expect(scoped.at(-1).canonicalPlan.days.length).toBeGreaterThan(0);
    expect(leaksIn(session)).toEqual([]);

    const ownerAfter = await TripPlan.findById(trip._id).lean();
    expect(ownerAfter.updatedAt.getTime()).toBe(ownerBefore.updatedAt.getTime());
  });

  test(`caps a guest session at ${MAX_SHARED_COPIES_PER_GUEST_SESSION} shared copies`, async () => {
    const trip = await seedShare(owner.user);
    const anonymousId = mintGuestSessionId();
    for (let i = 0; i < MAX_SHARED_COPIES_PER_GUEST_SESSION; i += 1) {
      const ok = await request(app)
        .post(`/api/trips/shared/${trip.shareId}/continue-as-guest`)
        .send({ anonymousId });
      expect(ok.status).toBe(201);
    }
    const capped = await request(app)
      .post(`/api/trips/shared/${trip.shareId}/continue-as-guest`)
      .send({ anonymousId });
    expect(capped.status).toBe(429);
  });
});

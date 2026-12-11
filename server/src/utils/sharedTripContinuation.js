'use strict';

/**
 * "Continue this trip" on a shared Trailie link (Dec 2026).
 *
 * A viewer of /plan-ai/shared/:shareId can carry the trip on in their own
 * chat. The copy is built ONLY from the public share payload
 * (`buildSharedTripPayload`): the conversation and plan the page already
 * shows. The owner's private inputs (formData, planningState, entryContext),
 * internal plan fields, reviewer metadata and account details never reach the
 * copy, and the owner's TripPlan is only read, never written.
 *
 * Both continue paths share one seed:
 *   - guests get the seed as a new named conversation in THEIR AnonymousSession
 *     (no quota change: quota is the turn ledger, not the message list);
 *   - signed-in viewers get a new private TripPlan built from the same seed by
 *     the existing guest -> account path (`buildGuestTripMigrationPayload`), so
 *     a guest who signs in later ends up with exactly what a signed-in viewer
 *     gets straight away.
 */

const crypto = require('crypto');
const { hashPayload } = require('./canonicalResponse');
const { buildSharedTripPayload } = require('./sharedTripPayload');
const { buildGuestTripMigrationPayload } = require('./guestCanonicalPlanMigration');

const SHARED_TRIP_HISTORY_ORIGIN = 'shared_trip';
const CANONICAL_CONTRACT = 'trailie.itinerary.v2';
/** Bounds AnonymousSession growth: copies a single guest device may hold. */
const MAX_SHARED_COPIES_PER_GUEST_SESSION = 10;

// Document envelope keys. They are not part of the hashed itinerary payload —
// the same keys `selectGuestCanonicalPlanForMigration` strips to re-derive it.
const DOCUMENT_ENVELOPE_KEYS = Object.freeze([
  'type', 'version', 'generatedAt', 'createdFrom',
  'responseId', 'responseVersion', 'contentHash', 'itineraryHash',
]);

const hasDays = (plan) => Boolean(plan && Array.isArray(plan.days) && plan.days.length);

/**
 * The public plan as a canonical plan document with a fresh response identity.
 * The hash covers the itinerary payload only (envelope keys removed), in the
 * exact shape the guest -> account migration recomputes, so the plan survives
 * a later sign-in and the stored-presentation hash check on display.
 */
function buildSeedCanonicalPlan(publicPlan, { responseId, contentHash, generatedAt }) {
  const itineraryData = { ...publicPlan };
  for (const key of DOCUMENT_ENVELOPE_KEYS) delete itineraryData[key];
  if (itineraryData.parkCode == null) delete itineraryData.parkCode;
  if (itineraryData.parkName == null) delete itineraryData.parkName;
  if (Array.isArray(itineraryData.feasibilityIssues) && !itineraryData.feasibilityIssues.length) {
    delete itineraryData.feasibilityIssues;
  }
  itineraryData.canonicalContract = CANONICAL_CONTRACT;
  const itineraryHash = hashPayload(itineraryData);

  return {
    type: 'itinerary',
    version: 1,
    generatedAt,
    createdFrom: typeof publicPlan.createdFrom === 'string' ? publicPlan.createdFrom : 'ai',
    ...itineraryData,
    responseId,
    responseVersion: 1,
    contentHash,
    itineraryHash,
  };
}

function fallbackAssistantText(payload) {
  const intro = typeof payload?.plan?.intro === 'string' ? payload.plan.intro.trim() : '';
  if (intro) return intro;
  const name = payload?.title || payload?.parkName || 'trip';
  return `Here's the ${name} plan that was shared with you.`;
}

/**
 * Guest-message-shaped seed for a copy of a public share payload.
 *
 * Messages are role + content only, except the one assistant reply that owns
 * the plan — the LAST assistant reply, the same reply the shared page renders
 * the itinerary on — which carries the plan with a fresh identity. Each message
 * gets a strictly increasing timestamp so status projection keeps the order.
 *
 * @param {Object} payload  output of buildSharedTripPayload
 * @param {{now?: Date, conversationId?: string|null, randomUUID?: Function}} [options]
 * @returns {Object[]} messages ([] when the share has nothing to continue)
 */
function buildSharedTripSeedMessages(payload, {
  now = new Date(),
  conversationId = null,
  randomUUID = crypto.randomUUID,
} = {}) {
  const plan = hasDays(payload?.plan) ? payload.plan : null;
  const conversation = (Array.isArray(payload?.conversation) ? payload.conversation : [])
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant')
      && typeof m.content === 'string' && m.content.trim() !== '')
    .map((m) => ({ role: m.role, content: m.content }));

  if (plan && !conversation.some((m) => m.role === 'assistant')) {
    conversation.push({ role: 'assistant', content: fallbackAssistantText(payload) });
  }
  if (!conversation.length) return [];

  const planOwnerIndex = plan
    ? conversation.map((m) => m.role).lastIndexOf('assistant')
    : -1;
  const start = now.getTime() - conversation.length;
  const generatedAt = now.toISOString();

  return conversation.map((message, index) => {
    const seeded = {
      ...message,
      timestamp: new Date(start + index),
      historyOrigin: SHARED_TRIP_HISTORY_ORIGIN,
      ...(conversationId ? { conversationId } : {}),
    };
    if (index !== planOwnerIndex) return seeded;

    const responseId = randomUUID();
    const contentHash = hashPayload(message.content);
    const canonicalPlan = buildSeedCanonicalPlan(plan, { responseId, contentHash, generatedAt });
    return {
      ...seeded,
      canonicalPlan,
      responseId,
      responseVersion: 1,
      responseRevision: 2,
      lifecycleStatus: 'prose_ready',
      itineraryHash: canonicalPlan.itineraryHash,
      contentHash,
      ...(payload.parkName ? { parkName: payload.parkName } : {}),
    };
  });
}

/** The public payload of a stored shared trip — the only input a copy reads. */
function sharedTripPublicPayload(trip) {
  return buildSharedTripPayload(trip, { scope: trip.shareScope });
}

function sharedParkCode(trip, payload) {
  return payload?.plan?.parkCode || trip?.parkCode || undefined;
}

/**
 * A new private TripPlan document for a signed-in viewer.
 * @returns {Object|null} null when the share has nothing to continue
 */
function buildSharedTripCopyForUser(trip, { userId, now = new Date(), randomUUID } = {}) {
  const payload = sharedTripPublicPayload(trip);
  const messages = buildSharedTripSeedMessages(payload, { now, randomUUID });
  if (!messages.length) return null;

  const doc = buildGuestTripMigrationPayload({
    session: {
      messages,
      parkName: payload.parkName || undefined,
      parkCode: sharedParkCode(trip, payload),
      formData: {},
      lastActivity: now,
    },
    userId,
  });
  if (payload.title) doc.title = payload.title;
  return doc;
}

/**
 * Seed messages for a new named conversation in a guest's AnonymousSession.
 * @returns {Object[]} [] when the share has nothing to continue
 */
function buildSharedTripGuestSeed(trip, { conversationId, now = new Date(), randomUUID } = {}) {
  return buildSharedTripSeedMessages(sharedTripPublicPayload(trip), { now, conversationId, randomUUID });
}

/** How many shared-trip copies a guest session already holds. */
function countSharedCopies(session) {
  const ids = new Set();
  for (const message of session?.messages || []) {
    if (message?.historyOrigin === SHARED_TRIP_HISTORY_ORIGIN && message.conversationId) {
      ids.add(message.conversationId);
    }
  }
  return ids.size;
}

module.exports = {
  SHARED_TRIP_HISTORY_ORIGIN,
  MAX_SHARED_COPIES_PER_GUEST_SESSION,
  buildSeedCanonicalPlan,
  buildSharedTripSeedMessages,
  buildSharedTripCopyForUser,
  buildSharedTripGuestSeed,
  countSharedCopies,
};

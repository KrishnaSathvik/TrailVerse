'use strict';

/**
 * Stage 8 — public share payload builder (privacy default).
 *
 * F-PERSIST-2: the old share endpoint returned the ENTIRE conversation (every
 * user message: home location, dates, budget, family/health notes). Sharing a
 * trip must not mean publishing the whole AI conversation.
 *
 * The default scope is `plan_only`. Broader exposure is an explicit, per-trip
 * opt-in chosen by the owner when creating the share link.
 */

const {
  PUBLIC_NOTES_STATUS,
  VIEWER_CONTEXT,
  deriveTrailieStoredPresentation,
} = require('./trailieStoredPresentation');

const { projectPublicPlan } = require('./planProjection');
const { latestCanonicalPlanFromMessages } = require('./guestConversationPlan');

const SHARE_SCOPE = {
  PLAN_ONLY: 'plan_only',
  PLAN_PLUS_EXPLANATION: 'plan_plus_explanation',
  FULL_CONVERSATION: 'full_conversation',
};

/**
 * Product decision (Nov 2026): a shared chat shows the WHOLE conversation by
 * default — the traveler's questions and Trailie's answers — as it did before
 * Stage 8. The share UI never offered a scope picker, so the Stage 8
 * `plan_only` default silently hid every shared chat. `plan_only` and
 * `plan_plus_explanation` remain available as explicit owner choices.
 */
const DEFAULT_SHARE_SCOPE = SHARE_SCOPE.FULL_CONVERSATION;

function normalizeShareScope(scope) {
  return Object.values(SHARE_SCOPE).includes(scope) ? scope : DEFAULT_SHARE_SCOPE;
}

/**
 * Stage 14.7F5 §11 + Architecture Lock Step 7 — shared deep allowlist.
 * `projectPublicPlan` is `exportPublicPlan` (null-safe). Nested stop/edge/
 * dayStructure fields are allowlisted; unknown internals are omitted.
 * Recipients get coarse `notesStatus` instead of lifecycle bookkeeping.
 */
function sanitizePlan(plan) {
  if (!plan || typeof plan !== 'object') return plan || null;
  if (Array.isArray(plan)) return [...plan];
  return projectPublicPlan(plan);
}

/**
 * The plan a share should publish.
 *
 * `trip.plan` is the authoritative trip-level plan. Some trips never had it
 * written (older chats, or a turn whose plan was persisted only on the
 * assistant message), so a `plan_only` share rendered an empty page: no days
 * and — by design — no conversation. Fall back to the latest canonical plan a
 * server-persisted ASSISTANT message carries; user content can never supply it.
 */
function resolveSharedPlan(trip) {
  if (trip?.plan?.days?.length) return trip.plan;
  return latestCanonicalPlanFromMessages(trip?.conversation) || trip?.plan || null;
}

/** Public messages carry only role + content — no provider/model/reviewMeta/feedback. */
function sanitizeMessage(message) {
  return { role: message.role, content: message.content };
}

/**
 * Stage 14.5 — decide what a stored assistant turn contributes to a share.
 *
 * A revision-1 turn has `content: ''`. Publishing it as-is would render an empty
 * assistant bubble for the recipient, which is exactly the "valid itinerary looks
 * broken" failure this stage exists to remove. It is dropped instead, and the
 * coarse `notesStatus` carries the fact that notes are not available yet.
 */
function selectSharedAssistantMessages(conversation, plan) {
  const out = [];
  for (const message of conversation) {
    if (message.role !== 'assistant') {
      out.push(message);
      continue;
    }
    const presentation = deriveTrailieStoredPresentation({
      response: message,
      canonicalPlan: plan,
      viewerContext: VIEWER_CONTEXT.SHARED,
      recoveryCapability: false,
    });
    // Only prose the resolver considers safe to display is published.
    if (presentation.showProse) out.push(message);
  }
  return out;
}

function selectConversation(conversation = [], scope, plan = null) {
  if (scope === SHARE_SCOPE.FULL_CONVERSATION) {
    return selectSharedAssistantMessages(conversation, plan).map(sanitizeMessage);
  }
  if (scope === SHARE_SCOPE.PLAN_PLUS_EXPLANATION) {
    return selectSharedAssistantMessages(
      conversation.filter((m) => m.role === 'assistant'),
      plan
    ).map(sanitizeMessage);
  }
  return []; // plan_only
}

/**
 * The coarse public notes state, derived from the LATEST assistant turn. Bounded
 * to `complete` | `not_available` — never the internal lifecycle enum, and it
 * never overrides the share scope.
 */
function deriveNotesStatus(conversation = [], plan = null) {
  const assistants = conversation.filter((m) => m.role === 'assistant');
  const latest = assistants[assistants.length - 1];
  if (!latest) return PUBLIC_NOTES_STATUS.NOT_AVAILABLE;

  return deriveTrailieStoredPresentation({
    response: latest,
    canonicalPlan: plan,
    viewerContext: VIEWER_CONTEXT.SHARED,
    recoveryCapability: false,
  }).publicNotesStatus;
}

/**
 * Shares are anonymous (Dec 2026): the payload never names the owner. There is
 * no `sharedBy` field, and nothing from the owner's account (name, avatar,
 * email) is read or sent, for new and existing links alike.
 *
 * @param {Object} trip - stored TripPlan (or plain object)
 * @param {{scope?: string}} options
 */
function buildSharedTripPayload(trip, { scope } = {}) {
  const resolvedScope = normalizeShareScope(scope);
  const plan = resolveSharedPlan(trip);

  const payload = {
    title: trip.title,
    parkName: trip.parkName,
    plan: sanitizePlan(plan),
    conversation: selectConversation(trip.conversation, resolvedScope, plan),
    // Stage 14.5 — coarse, public-safe. Tells a recipient that an itinerary
    // without notes is intentional, not broken.
    notesStatus: deriveNotesStatus(trip.conversation, plan),
    createdAt: trip.createdAt,
    scope: resolvedScope,
  };

  // Private planning inputs (home city, budget, dates) are only shared when the
  // owner explicitly opts into full-conversation sharing.
  if (resolvedScope === SHARE_SCOPE.FULL_CONVERSATION && trip.formData) {
    payload.formData = trip.formData;
  }

  return payload;
}

module.exports = {
  SHARE_SCOPE,
  DEFAULT_SHARE_SCOPE,
  normalizeShareScope,
  sanitizePlan,
  resolveSharedPlan,
  deriveNotesStatus,
  buildSharedTripPayload,
};

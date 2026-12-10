/**
 * Trailie funnel telemetry decisions — pure, so the semantics are unit-tested
 * without mounting TripPlannerChat. Analytics only: nothing here changes what
 * Trailie says, saves, or shows.
 *
 * Event semantics live in docs/TRAILIE-ANALYTICS-EVENTS.md.
 */
import { TRAILIE_TURN_OUTCOME } from '@/utils/trailieTurnOutcome';

const ENTRY_SOURCES = new Set([
  'direct', 'park_cta', 'quick_fill', 'compare', 'intent_guide', 'personalized', 'saved_trip', 'guest_resume',
]);

// Scopes already counted in this page session. A remount of the same
// conversation (e.g. returning from the itinerary view) is not a new view.
const viewedScopes = new Set();
const visibleScopes = new Set();
const firstMessageScopes = new Set();

/** Where this Trailie session came from, from the app's own entry context. */
export function trailieEntrySource(entryContext) {
  const source = entryContext?.source;
  return ENTRY_SOURCES.has(source) ? source : 'direct';
}

/**
 * Park code from explicit app entry context only (never from the referrer).
 * Shape-checked here; the park list check belongs to the entry flow.
 */
export function trailieEntryParkCode(entryContext) {
  const code = entryContext?.requestedDestinations?.[0]?.parkCode;
  if (typeof code !== 'string') return null;
  const normalized = code.trim().toLowerCase();
  if (!/^[a-z]{4}$/.test(normalized)) return null;
  return normalized;
}

/** Stable key for "this conversation", or null when none exists yet. */
export function trailieScopeKey({ tripId = null, guestConversationId = null } = {}) {
  const id = tripId || guestConversationId;
  if (!id || String(id).startsWith('temp-')) return null;
  return String(id);
}

/**
 * Whether a mount should emit trailie_viewed. Unkeyed scopes (a brand-new
 * signed-in chat) always count; keyed scopes count once per page session.
 */
export function claimTrailieView(scopeKey) {
  if (!scopeKey) return true;
  if (viewedScopes.has(scopeKey)) return false;
  viewedScopes.add(scopeKey);
  return true;
}

/**
 * Whether the composer coming on screen should emit trailie_chat_visible.
 * Same scope rules as trailie_viewed: keyed scopes once per page session.
 */
export function claimChatVisible(scopeKey) {
  if (!scopeKey) return true;
  if (visibleScopes.has(scopeKey)) return false;
  visibleScopes.add(scopeKey);
  return true;
}

/** Traveler turns that actually happened (failed guest turns don't count). */
export function priorTravelerTurns(messages) {
  return (Array.isArray(messages) ? messages : [])
    .filter((m) => m?.role === 'user' && !m.hiddenFromUi && !m.guestTurnFailed).length;
}

/**
 * Whether this send is the conversation's first traveler message. Hidden
 * sends (retries) never are. Keyed scopes are claimed so a remount with an
 * empty message list cannot re-fire it.
 */
export function claimFirstMessage({ scopeKey = null, messages = [], hiddenFromUi = false } = {}) {
  if (hiddenFromUi) return false;
  if (priorTravelerTurns(messages) > 0) return false;
  if (scopeKey) {
    if (firstMessageScopes.has(scopeKey)) return false;
    firstMessageScopes.add(scopeKey);
  }
  return true;
}

/** Map a resolved server response to an analytics outcome. */
export function outcomeFromTurnData(data, outcomeClass) {
  if (data?.isConversionMessage === true) return 'guest_limit';
  if (outcomeClass === TRAILIE_TURN_OUTCOME.RETRYABLE_FAILURE) return 'retryable_failure';
  return 'success';
}

/** Map a thrown request error to an analytics outcome. */
export function outcomeFromTurnError(error, { connectionLost = false } = {}) {
  if (error?.name === 'AbortError') return 'aborted';
  if (connectionLost) return 'connection_lost';
  return 'failed';
}

/** Whether this turn produced or changed an itinerary (both response shapes). */
export function turnHasItinerary(data) {
  return Boolean(data?.hasItinerary || data?.itineraryData);
}

/**
 * One terminal outcome per turn. `finish` is idempotent: the first call
 * reports, later calls (e.g. an abort racing a completion) are ignored.
 */
// Outcomes where the traveler received a reply; a reply that was not streamed
// arrives all at once, so its first response time is its full duration.
const ANSWERED_OUTCOMES = new Set(['success', 'retryable_failure', 'guest_limit']);

export function createTurnTelemetry({ turnId, emit, now = () => Date.now() }) {
  const startedAt = now();
  let finished = false;
  let firstResponseMs = null;
  return {
    turnId,
    get finished() { return finished; },
    /** Milliseconds since the send began (replaces a stale-closure state read). */
    elapsedMs() { return now() - startedAt; },
    /** First streamed text arrived. Only the first call counts. */
    markFirstResponse() {
      if (finished || firstResponseMs != null) return;
      firstResponseMs = now() - startedAt;
    },
    finish(outcome, { hasItinerary = false } = {}) {
      if (finished) return false;
      finished = true;
      const durationMs = now() - startedAt;
      emit({
        turnId,
        outcome,
        durationMs,
        firstResponseMs: firstResponseMs ?? (ANSWERED_OUTCOMES.has(outcome) ? durationMs : null),
        hasItinerary,
      });
      return true;
    },
  };
}

export function resetTrailieTelemetryForTests() {
  viewedScopes.clear();
  visibleScopes.clear();
  firstMessageScopes.clear();
}

/**
 * Playback schema for /trailie-demo.
 *
 * The demo replays approved Trailie answers. It is NOT the /plan-ai starter-chip
 * set (`@/lib/trailieDemoPrompts`) — these are the demo's own scenarios, with
 * their own identity, order and intent, and the two sets must stay independent.
 *
 * WHY A SECOND SCHEMA
 * The legacy fixture (`trailieDemoResponses.json`) was captured against the old
 * non-streaming `/api/ai/chat`: one question, one blob of prose. Current Trailie
 * answers an itinerary request with a plan and prose written around it, and
 * everything else conversationally. A single-blob fixture cannot express that,
 * so the demo needs a shape that carries the plan separately from the prose.
 *
 * TWO SCENARIO KINDS
 *   'itinerary'    → prose in the chat, and the plan as the trip card after it
 *   'conversation' → prose only
 *
 * `kind` is the scenario's declared INTENT. Whether a card actually renders is
 * decided by `turnHasItinerary()` — i.e. by whether a real plan was captured.
 * An itinerary scenario awaiting re-capture therefore plays conversationally
 * rather than showing an invented card. Nothing here fabricates a plan.
 *
 * PUBLIC SURFACE ONLY
 * This file is imported into the browser bundle, so every field in it is public.
 * Response ids, revisions, provider/model names, token counts, costs, hashes,
 * persistence and lifecycle metadata are not part of the schema — see
 * `trailieDemoCapture.js`, which enforces that by allowlist when importing.
 */

export const PLAYBACK_SCHEMA_VERSION = 2;

export const SCENARIO_KIND = Object.freeze({
  ITINERARY: 'itinerary',
  CONVERSATION: 'conversation',
});

export const SCENARIO_KINDS = Object.freeze([SCENARIO_KIND.ITINERARY, SCENARIO_KIND.CONVERSATION]);

/** True when this turn has a real captured plan and may render an itinerary card. */
export function turnHasItinerary(turn) {
  return Array.isArray(turn?.plan?.days) && turn.plan.days.length > 0;
}

/** True when the scenario intends to demonstrate the early-itinerary experience. */
export function isItineraryScenario(scenario) {
  return scenario?.kind === SCENARIO_KIND.ITINERARY;
}

/** Scenarios whose declared intent is not yet backed by a captured plan. */
export function scenarioAwaitsRecapture(scenario) {
  return (scenario?.turns || []).some((turn) => turn.awaitingRecapture === true);
}

/** Normalizes a stored scenario into the shape the player consumes. */
export function normalizePlaybackScenario(raw) {
  const turns = (raw?.turns || []).map((turn) => ({
    question: String(turn.question || ''),
    prose: String(turn.prose || turn.content || ''),
    content: turn.content || turn.prose || '',
    plan: turn.canonicalPlan || turn.plan || null,
    canonicalPlan: turn.canonicalPlan || turn.plan || null,
    travelLogistics: turn.travelLogistics || null,
    responseArtifacts: turn.responseArtifacts || null,
    intent: turn.intent || null,
    presentation: turn.presentation || null,
    source: turn.source || null,
    liveData: {
      nps: turn.liveData?.nps === true,
      web: turn.liveData?.web === true,
    },
    awaitingRecapture: turn.awaitingRecapture === true,
    questionUpdated: turn.questionUpdated === true,
  }));

  return {
    id: String(raw?.id || ''),
    label: String(raw?.label || ''),
    chatTitle: String(raw?.chatTitle || ''),
    kind: SCENARIO_KINDS.includes(raw?.kind) ? raw.kind : SCENARIO_KIND.CONVERSATION,
    turns,
  };
}

/**
 * Structural validation. Returns a list of human-readable problems — empty means
 * valid. Used by tests and by the importer so a malformed fixture is caught
 * before it reaches the page.
 */
export function validatePlaybackScenario(scenario) {
  const problems = [];
  if (!scenario?.id) problems.push('scenario is missing an id');
  if (!scenario?.label) problems.push(`${scenario?.id || 'scenario'}: missing label`);
  if (!SCENARIO_KINDS.includes(scenario?.kind)) {
    problems.push(`${scenario?.id || 'scenario'}: kind must be one of ${SCENARIO_KINDS.join(', ')}`);
  }
  if (!scenario?.turns?.length) problems.push(`${scenario?.id || 'scenario'}: has no turns`);

  (scenario?.turns || []).forEach((turn, index) => {
    const where = `${scenario.id} turn ${index}`;
    if (!turn.question?.trim()) problems.push(`${where}: missing question`);
    if (!turn.awaitingRecapture && !turn.prose?.trim()) problems.push(`${where}: missing prose`);
    if (turn.plan && !Array.isArray(turn.plan.days)) problems.push(`${where}: plan.days must be an array`);
    if (scenario.kind === SCENARIO_KIND.CONVERSATION && turnHasItinerary(turn)) {
      problems.push(`${where}: conversation scenarios must not carry a plan`);
    }
  });

  return problems;
}

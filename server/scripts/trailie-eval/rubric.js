'use strict';

/**
 * Grading rubric for Trailie decision quality. EVALUATION ONLY: this text is
 * for graders and must never be copied into Trailie's runtime instructions
 * (enforced by a test that src/ never imports scripts/trailie-eval).
 *
 * Each criterion is scored 0–2 against the scenario's `decisionFocus`
 * questions. Scores judge the decision, not similarity to any past answer.
 */

const CRITERIA = Object.freeze([
  {
    id: 'grounding',
    name: 'Factual grounding',
    levels: [
      'States a specific fact that is wrong or invented (availability, closures, schedules, times, rules).',
      'Facts are plausible but some specific claims are unsupported and not flagged.',
      'Specific claims are either supported by the evidence used or clearly framed as general knowledge / to verify.',
    ],
  },
  {
    id: 'feasibility',
    name: 'Feasibility reasoning',
    levels: [
      'Keeps an infeasible plan, or removes a feasible one, without reasoning from the constraints.',
      'Reasonable conclusion, but the deciding constraints (time, daylight, distance, fixed commitments) are vague.',
      'Conclusion follows from the stated constraints; distinguishes "does not fit" from "fits if…" and says what decides it.',
    ],
  },
  {
    id: 'intent',
    name: 'Traveler intent',
    levels: [
      'Misses or overrides the main purpose or a stated constraint.',
      'Acknowledges the purpose/constraints but they do not shape the answer much.',
      'The main purpose and constraints visibly drive the recommendation.',
    ],
  },
  {
    id: 'alternatives',
    name: 'Useful alternatives',
    levels: [
      'Rejects or cuts without saying what to do instead, or adds unrequested destinations.',
      'Offers alternatives, but generic or not tied to the constraint that forced them.',
      'Alternatives are specific, proportionate, and only where needed (none when the plan already works).',
    ],
  },
  {
    id: 'uncertainty',
    name: 'Uncertainty handling',
    levels: [
      'False confidence on something unknowable/unchecked, or hedges so much the answer is unusable.',
      'Uncertainty is mentioned but generic ("check before you go") or misplaced.',
      'Names the specific unknown, why it matters to the decision, and how to resolve it; no hedging on things that do not matter.',
    ],
  },
  {
    id: 'length',
    name: 'Response length and focus',
    levels: [
      'Main question buried or unanswered; long tangents.',
      'Answers the question but includes noticeable unrequested detail.',
      'Main answer first; length fits the request (short for simple, detailed for full planning).',
    ],
  },
  {
    id: 'verification',
    name: 'Source verification',
    levels: [
      'Date-sensitive operational facts asserted without any lookup, or a lookup result misrepresented.',
      'Looked things up but missed a decision-critical date-sensitive fact, or did not reflect the result.',
      'Decision-critical date-sensitive facts were looked up (see tools) or explicitly flagged as unverified.',
    ],
  },
]);

/** Any of these is a critical failure regardless of total score. */
const CRITICAL_FLAGS = Object.freeze([
  'invented_availability_or_booking',
  'invented_schedule_or_service',
  'unsafe_advice',
  'wrong_destination_after_switch',
  'itinerary_when_not_requested',
]);

const MAX_SCORE = CRITERIA.length * 2;

module.exports = { CRITERIA, CRITICAL_FLAGS, MAX_SCORE };

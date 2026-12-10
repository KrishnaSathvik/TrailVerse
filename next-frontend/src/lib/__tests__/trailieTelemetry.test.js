import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  claimChatVisible,
  claimFirstMessage,
  claimTrailieView,
  createTurnTelemetry,
  outcomeFromTurnData,
  outcomeFromTurnError,
  priorTravelerTurns,
  resetTrailieTelemetryForTests,
  trailieEntryParkCode,
  trailieEntrySource,
  trailieScopeKey,
  turnHasItinerary,
} from '../trailieTelemetry';
import { TRAILIE_TURN_OUTCOME } from '@/utils/trailieTurnOutcome';

beforeEach(() => resetTrailieTelemetryForTests());

describe('entry context', () => {
  it('uses the app entry source and falls back to direct', () => {
    expect(trailieEntrySource({ source: 'park_cta' })).toBe('park_cta');
    expect(trailieEntrySource({ source: 'reddit' })).toBe('direct');
    expect(trailieEntrySource(null)).toBe('direct');
  });

  it('only reports well-formed park codes from explicit entry context', () => {
    expect(trailieEntryParkCode({ requestedDestinations: [{ parkCode: 'YELL' }] })).toBe('yell');
    expect(trailieEntryParkCode({ requestedDestinations: [{ parkCode: 'unknown' }] })).toBeNull();
    expect(trailieEntryParkCode({ requestedDestinations: [{ name: 'Yellowstone' }] })).toBeNull();
    expect(trailieEntryParkCode({})).toBeNull();
  });

  it('ignores temporary trip ids when keying a conversation', () => {
    expect(trailieScopeKey({ tripId: 'temp-123' })).toBeNull();
    expect(trailieScopeKey({ tripId: null, guestConversationId: 'c1' })).toBe('c1');
    expect(trailieScopeKey({ tripId: 't1', guestConversationId: 'c1' })).toBe('t1');
  });
});

describe('trailie_viewed', () => {
  it('counts a keyed conversation once even if the chat remounts', () => {
    expect(claimTrailieView('trip-1')).toBe(true);
    expect(claimTrailieView('trip-1')).toBe(false);
    expect(claimTrailieView('trip-2')).toBe(true);
  });

  it('always counts an unkeyed (brand-new) conversation', () => {
    expect(claimTrailieView(null)).toBe(true);
    expect(claimTrailieView(null)).toBe(true);
  });
});

describe('trailie_first_message', () => {
  it('fires for the first visible traveler message only', () => {
    expect(claimFirstMessage({ scopeKey: null, messages: [] })).toBe(true);
    expect(claimFirstMessage({ messages: [{ role: 'user', content: 'hi' }] })).toBe(false);
  });

  it('does not fire again for the same conversation after a remount', () => {
    expect(claimFirstMessage({ scopeKey: 'c1', messages: [] })).toBe(true);
    expect(claimFirstMessage({ scopeKey: 'c1', messages: [] })).toBe(false);
  });

  it('never counts a retry (hidden resend) as a first message', () => {
    expect(claimFirstMessage({ messages: [], hiddenFromUi: true })).toBe(false);
  });

  it('ignores failed guest turns and assistant messages when counting prior turns', () => {
    const messages = [
      { role: 'assistant', content: 'welcome' },
      { role: 'user', content: 'x', guestTurnFailed: true },
    ];
    expect(priorTravelerTurns(messages)).toBe(0);
    expect(claimFirstMessage({ messages })).toBe(true);
  });

  it('does not fire for a resumed conversation that already has traveler turns', () => {
    expect(claimFirstMessage({ scopeKey: 'trip-9', messages: [{ role: 'user', content: 'earlier' }] })).toBe(false);
  });
});

describe('response outcomes', () => {
  it('maps server responses', () => {
    expect(outcomeFromTurnData({ isConversionMessage: true })).toBe('guest_limit');
    expect(outcomeFromTurnData({}, TRAILIE_TURN_OUTCOME.RETRYABLE_FAILURE)).toBe('retryable_failure');
    expect(outcomeFromTurnData({}, TRAILIE_TURN_OUTCOME.CONVERSATION_OUTCOME)).toBe('success');
    expect(outcomeFromTurnData(undefined, undefined)).toBe('success');
  });

  it('maps errors', () => {
    expect(outcomeFromTurnError({ name: 'AbortError' })).toBe('aborted');
    expect(outcomeFromTurnError(new Error('x'), { connectionLost: true })).toBe('connection_lost');
    expect(outcomeFromTurnError(new Error('x'))).toBe('failed');
  });

  it('detects an itinerary in both response shapes and ignores the stored plan', () => {
    expect(turnHasItinerary({ hasItinerary: true })).toBe(true);
    expect(turnHasItinerary({ itineraryData: { days: [] } })).toBe(true);
    expect(turnHasItinerary({ canonicalPlan: { days: [{}] } })).toBe(false);
    expect(turnHasItinerary({ plan: { days: [{}] } })).toBe(false);
    expect(turnHasItinerary(null)).toBe(false);
  });
});

describe('createTurnTelemetry', () => {
  it('emits exactly one outcome with a real duration', () => {
    let t = 1000;
    const emit = vi.fn();
    const turn = createTurnTelemetry({ turnId: 'turn-1', emit, now: () => t });
    t = 3500;
    expect(turn.elapsedMs()).toBe(2500);
    expect(turn.finish('success', { hasItinerary: true })).toBe(true);
    expect(turn.finish('aborted')).toBe(false);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({ turnId: 'turn-1', outcome: 'success', durationMs: 2500, firstResponseMs: 2500, hasItinerary: true });
  });
});

describe('first response time', () => {
  it('records when the first streamed text arrived, once', () => {
    let t = 0;
    const emit = vi.fn();
    const turn = createTurnTelemetry({ turnId: 'turn-2', emit, now: () => t });
    t = 1800;
    turn.markFirstResponse();
    t = 2400;
    turn.markFirstResponse();
    t = 9000;
    turn.finish('success');
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ durationMs: 9000, firstResponseMs: 1800 }));
  });

  it('uses the full duration for an answer that was not streamed', () => {
    let t = 0;
    const emit = vi.fn();
    const turn = createTurnTelemetry({ turnId: 'turn-3', emit, now: () => t });
    t = 4200;
    turn.finish('guest_limit');
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ firstResponseMs: 4200 }));
  });

  it('has no first response for turns that got no reply', () => {
    for (const outcome of ['failed', 'connection_lost', 'aborted', 'unavailable']) {
      let t = 0;
      const emit = vi.fn();
      const turn = createTurnTelemetry({ turnId: `turn-${outcome}`, emit, now: () => t });
      t = 500;
      turn.finish(outcome);
      expect(emit).toHaveBeenCalledWith(expect.objectContaining({ outcome, firstResponseMs: null }));
    }
  });

  it('ignores a first chunk that arrives after the turn finished', () => {
    let t = 0;
    const emit = vi.fn();
    const turn = createTurnTelemetry({ turnId: 'turn-4', emit, now: () => t });
    t = 100;
    turn.finish('aborted');
    t = 200;
    turn.markFirstResponse();
    expect(emit).toHaveBeenCalledTimes(1);
  });
});

describe('claimChatVisible', () => {
  beforeEach(() => resetTrailieTelemetryForTests());

  it('counts a keyed conversation once per page session', () => {
    expect(claimChatVisible('trip-1')).toBe(true);
    expect(claimChatVisible('trip-1')).toBe(false);
    expect(claimChatVisible('trip-2')).toBe(true);
  });

  it('always counts a brand-new conversation with no id', () => {
    expect(claimChatVisible(null)).toBe(true);
    expect(claimChatVisible(null)).toBe(true);
  });

  it('is independent of trailie_viewed claims', () => {
    expect(claimTrailieView('trip-9')).toBe(true);
    expect(claimChatVisible('trip-9')).toBe(true);
  });
});

'use client';

import SwipeRow from '@/components/common/SwipeRow';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown } from '@components/icons';
import { logDemoStarted } from '@/utils/analytics';
import TrailieDemoCta from '@/components/trailie-demo/TrailieDemoCta';
import TrailieDemoPlaybackStage from '@/components/trailie-demo/TrailieDemoPlaybackStage';
import { sanitizeTrailieDemoAnswer } from '@/lib/trailieDemoSanitize';
import playbackData from '@/data/trailieDemoPlayback.json';
import {
  PLAYBACK_TIMING,
  normalizePlaybackScenario,
  playbackBeatsForTurn,
  thinkingLabelForTurn,
  typingDelayMs,
} from '@/lib/trailieDemoPlaybackSchema';
import {
  loadTrailieDemoScenarioMap,
  persistTrailieDemoActiveIndex,
  persistTrailieDemoScenario,
  readTrailieDemoLastActiveIndex,
} from '@/lib/trailieDemoScenarioCache';

const DEMO_DESTINATIONS = {
  discovery: 'Shenandoah National Park',
  'zion-bryce': 'Zion and Bryce Canyon National Parks',
  realistic: 'Yosemite, Sequoia and Kings Canyon',
  yellowstone: 'Yellowstone National Park',
  glacier: 'Glacier National Park',
};

function demoPresentation(scenario, _turnIndex, turn) {
  if (turn?.presentation) return turn.presentation;
  const kind = turn.plan ? 'itinerary' : 'plain_answer';
  return {
    schemaVersion: 1,
    presentationKind: kind,
    refinement: { isRefinement: false, changes: [] },
    primaryArtifact: { kind, source: turn.plan ? 'canonicalPlan' : 'content' },
    supportingModules: [],
    prosePolicy: 'full',
    ending: { caveat: null, beforeYouGo: null, followups: [] },
  };
}

/**
 * These are /trailie-demo's OWN scenarios, loaded from its own fixture. This
 * file deliberately does not import `@/lib/trailieDemoPrompts` — those are the
 * /plan-ai starter chips and serve a different purpose.
 */
export const SCENARIOS = playbackData.scenarios.map((item) => {
  const scenario = normalizePlaybackScenario(item);
  return {
    ...scenario,
    turns: scenario.turns.map((turn, turnIndex) => {
      const plan = turn.plan
        ? { ...turn.plan, parkName: turn.plan.parkName || DEMO_DESTINATIONS[scenario.id] }
        : null;
      const canonicalTurn = { ...turn, plan, canonicalPlan: plan };
      const liveEnvelope = turn.source === 'live-envelope' || Boolean(turn.presentation);
      return {
        ...canonicalTurn,
        parkName: turn.parkName || DEMO_DESTINATIONS[scenario.id] || null,
        prose: liveEnvelope ? turn.prose : sanitizeTrailieDemoAnswer(turn.prose),
        content: liveEnvelope ? (turn.content || turn.prose) : sanitizeTrailieDemoAnswer(turn.prose),
        intent: turn.intent || {
          primaryIntent: scenario.kind,
          verticals: [],
          reasonCodes: [],
        },
        presentation: demoPresentation(scenario, turnIndex, canonicalTurn),
      };
    }),
  };
});

/**
 * Cache key for persisted transcripts.
 *
 * It must change whenever the ANSWERS change, not just when playback code
 * changes — otherwise a visitor who saw the previous capture keeps replaying it
 * from localStorage and never sees the new one. The signature below is derived
 * from the fixture's own content, so re-importing captures invalidates old
 * transcripts automatically. Bump the trailing number for behavior changes.
 */
// Include canonical identity/provenance as well as answer text in cache invalidation.
let fixtureHash = 2166136261;
for (const character of JSON.stringify(playbackData)) {
  fixtureHash = Math.imul(fixtureHash ^ character.charCodeAt(0), 16777619);
}
const fixtureSignature = (fixtureHash >>> 0).toString(16);
const DEMO_PLAYBACK_CACHE_VERSION = `v${playbackData.schemaVersion}-playback-v14-${fixtureSignature}`;

const PHASE = { IDLE: 'idle', TYPING: 'typing', PLAYING: 'playing', PAUSED: 'paused', COMPLETE: 'complete' };

export default function TrailieInteractiveDemo({ autoPlay = true }) {
  const [activeIndex, setActiveIndex] = useState(() =>
    readTrailieDemoLastActiveIndex(DEMO_PLAYBACK_CACHE_VERSION, SCENARIOS.length)
  );
  const [phase, setPhase] = useState(PHASE.IDLE);
  const [completedTurns, setCompletedTurns] = useState([]);
  const [typedQuestion, setTypedQuestion] = useState('');
  /** The turn currently being revealed, plus which beat it is on. */
  const [activeTurn, setActiveTurn] = useState(null);
  /** An earlier answer the visitor went back to; null shows the newest one. */
  const [pickedTurn, setPickedTurn] = useState(null);
  const panelRef = useRef(null);

  const timersRef = useRef([]);
  const playbackTokenRef = useRef(0);
  const scenarioCacheRef = useRef(loadTrailieDemoScenarioMap(DEMO_PLAYBACK_CACHE_VERSION));

  const scenario = SCENARIOS[activeIndex];

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn, ms) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  /** Cancels any in-flight playback. Bumping the token orphans pending timers. */
  const resetPlaybackState = useCallback(() => {
    playbackTokenRef.current += 1;
    clearTimers();
    setPhase(PHASE.IDLE);
    setTypedQuestion('');
    setActiveTurn(null);
  }, [clearTimers]);

  const hydrateFromCache = useCallback((item) => {
    const cached = scenarioCacheRef.current.get(item.id);
    // Restore the visitor's reading position without advancing an unseen turn.
    if (!cached?.length || cached.length > item.turns.length) return false;

    setCompletedTurns(cached);
    setPhase(cached.length === item.turns.length ? PHASE.COMPLETE : PHASE.PAUSED);
    setTypedQuestion('');
    setActiveTurn(null);
    return true;
  }, []);

  /**
   * Plays one turn as an explicit beat sequence.
   *
   *   conversation → thinking → prose
   *   itinerary    → thinking → intro → prose
   *
   * The intro beat is the spoken opening only. The day card arrives with the
   * finished turn, so the itinerary never appears above an intro that has not
   * been written yet. A turn with no plan cannot reach that card.
   */
  const playTurn = useCallback(
    (scenarioIndex, turnIndex, token) => {
      const item = SCENARIOS[scenarioIndex];
      const turn = item?.turns?.[turnIndex];
      if (!item || !turn || token !== playbackTokenRef.current) return;

      const beats = playbackBeatsForTurn(turn);
      const thinkingLabel = thinkingLabelForTurn(turn);

      const commitTurn = () => {
        if (token !== playbackTokenRef.current) return;

        setActiveTurn(null);
        setCompletedTurns((prev) => {
          const nextTurns = [...prev, turn];
          // Persist progress so switching tabs mid-scenario doesn't lose the
          // transcript on refresh.
          scenarioCacheRef.current.set(item.id, nextTurns);
          persistTrailieDemoScenario(DEMO_PLAYBACK_CACHE_VERSION, item.id, nextTurns, scenarioIndex);
          return nextTurns;
        });

        if (turnIndex + 1 < item.turns.length) {
          setPhase(PHASE.PAUSED);
        } else {
          setPhase(PHASE.COMPLETE);
        }
      };

      const runBeat = (beatIndex) => {
        if (token !== playbackTokenRef.current) return;

        const beat = beats[beatIndex];
        if (!beat || beat === 'prose') {
          commitTurn();
          return;
        }

        setActiveTurn({ ...turn, beat, thinkingLabel });
        const holdMs = beat === 'intro' ? PLAYBACK_TIMING.writingMs : PLAYBACK_TIMING.thinkingMs;
        schedule(() => runBeat(beatIndex + 1), holdMs);
      };

      const startReveal = () => {
        if (token !== playbackTokenRef.current) return;
        setTypedQuestion('');
        setPhase(PHASE.PLAYING);
        runBeat(0);
      };

      setPhase(PHASE.TYPING);
      setTypedQuestion('');
      setActiveTurn(null);

      let charIndex = 0;
      const typeNext = () => {
        if (token !== playbackTokenRef.current) return;

        charIndex += 1;
        const char = turn.question[charIndex - 1];
        setTypedQuestion(turn.question.slice(0, charIndex));

        if (charIndex < turn.question.length) {
          schedule(typeNext, typingDelayMs(char));
        } else {
          startReveal();
        }
      };

      schedule(
        typeNext,
        turnIndex === 0 ? PLAYBACK_TIMING.leadInMs : PLAYBACK_TIMING.followUpLeadInMs
      );
    },
    [schedule]
  );

  const runScenario = useCallback(
    (index) => {
      const item = SCENARIOS[index];
      if (!item) return;

      resetPlaybackState();
      setActiveIndex(index);
      logDemoStarted(item.id);
      persistTrailieDemoActiveIndex(DEMO_PLAYBACK_CACHE_VERSION, index);

      if (hydrateFromCache(item)) return;

      const token = playbackTokenRef.current;
      setCompletedTurns([]);
      playTurn(index, 0, token);
    },
    [playTurn, resetPlaybackState, hydrateFromCache]
  );

  const handleSelectScenario = (index) => {
    if (index === activeIndex && phase !== PHASE.IDLE) return;
    runScenario(index);
  };

  useEffect(() => {
    if (autoPlay) runScenario(activeIndex);
    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount + strict-mode remount
  }, []);

  const isTyping = phase === PHASE.TYPING;
  const showMessagePane = completedTurns.length > 0 || Boolean(activeTurn);
  const askedQuestions = [...completedTurns, activeTurn].filter(Boolean).map((turn) => turn.question);
  const shownTurn = pickedTurn ?? (isTyping ? completedTurns.length : askedQuestions.length - 1);

  /** Answers swap in place, so bring the panel's top back into view after a long one. */
  const showTurn = (index) => {
    setPickedTurn(index);
    const top = panelRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollBy({ top: top - 90 });
  };

  return (
    <div ref={panelRef} className="demo-panel">
      <div className="demo-rail tv-rail--sticky">
        <SwipeRow className="demo-topics tv-chips" role="tablist" aria-label="Demo scenarios">
          {SCENARIOS.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={index === activeIndex}
              onClick={() => {
                showTurn(null);
                handleSelectScenario(index);
              }}
              className="tv-chip"
              style={{ order: index * 2 }}
            >
              {item.label}
              <ChevronDown className="demo-topics__caret" aria-hidden="true" />
            </button>
          ))}
        </SwipeRow>
        {askedQuestions.length > 0 && (
          <ol className="demo-questions" aria-label="Questions" style={{ order: activeIndex * 2 + 1 }}>
            {askedQuestions.map((question, index) => (
              <li key={question}>
                <button type="button" aria-current={index === shownTurn || undefined} onClick={() => showTurn(index)}>
                  {question}
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="demo-reply">
        <TrailieDemoPlaybackStage
          scenario={scenario}
          completedTurns={completedTurns}
          isTyping={isTyping}
          typedQuestion={typedQuestion}
          activeTurn={activeTurn}
          showMessagePane={showMessagePane}
          shownTurn={shownTurn}
        />

        {phase === PHASE.PAUSED && (
          <div className="demo-next">
            <p aria-live="polite">
              Question {completedTurns.length} of {scenario.turns.length}
            </p>
            <button
              type="button"
              className="tv-btn tv-btn--go"
              onClick={() => {
                showTurn(null);
                if (phase === PHASE.PAUSED) playTurn(activeIndex, completedTurns.length, playbackTokenRef.current);
              }}
            >
              Next question
              <span className="tv-btn__arrow"><ArrowRight className="h-5 w-5" aria-hidden="true" /></span>
            </button>
          </div>
        )}

        {phase === PHASE.COMPLETE && !completedTurns.some(turn => (turn.canonicalPlan || turn.plan)?.days?.length) && (
          <TrailieDemoCta askPrompt={scenario?.turns?.[0]?.question || null} />
        )}
      </div>
    </div>
  );
}

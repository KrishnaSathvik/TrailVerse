'use client';

import { useEffect, useState } from 'react';
import { logDemoStarted } from '@/utils/analytics';
import DemoConversation from '@/components/trailie-demo/DemoConversation';
import { sanitizeTrailieDemoAnswer } from '@/lib/trailieDemoSanitize';
import playbackData from '@/data/trailieDemoPlayback.json';
import { normalizePlaybackScenario } from '@/lib/trailieDemoPlaybackSchema';
import { persistTrailieDemoActiveIndex, readTrailieDemoLastActiveIndex } from '@/lib/trailieDemoLastTopic';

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

// The remembered topic is reset whenever the recorded conversations change.
let fixtureHash = 2166136261;
for (const character of JSON.stringify(playbackData)) {
  fixtureHash = Math.imul(fixtureHash ^ character.charCodeAt(0), 16777619);
}
const fixtureSignature = (fixtureHash >>> 0).toString(16);
const DEMO_CACHE_VERSION = `v${playbackData.schemaVersion}-chat-v15-${fixtureSignature}`;

/** Five recorded conversations: topics on top, the chosen one below as a normal chat. */
export default function TrailieInteractiveDemo() {
  const [activeIndex, setActiveIndex] = useState(() =>
    readTrailieDemoLastActiveIndex(DEMO_CACHE_VERSION, SCENARIOS.length)
  );
  const scenario = SCENARIOS[activeIndex];

  useEffect(() => {
    logDemoStarted(scenario.id);
    persistTrailieDemoActiveIndex(DEMO_CACHE_VERSION, activeIndex);
  }, [scenario.id, activeIndex]);

  return (
    <div className="tv-read">
      <div className="demo-topics" role="tablist" aria-label="Sample conversations">
        {SCENARIOS.map((item, index) => (
          <button key={item.id} type="button" role="tab" id={`demo-topic-${item.id}`} aria-controls="demo-conversation"
            aria-selected={index === activeIndex} onClick={() => setActiveIndex(index)} className="tv-chip">
            {item.label}
          </button>
        ))}
      </div>
      <div id="demo-conversation" role="tabpanel" aria-labelledby={`demo-topic-${scenario.id}`}>
        <DemoConversation key={scenario.id} scenario={scenario} />
      </div>
    </div>
  );
}

'use client';

import { useRef, useState, useEffect } from 'react';
import TripWorkspaceView from '@/components/itinerary/TripWorkspaceView';
import { withTripRefinements } from '@/lib/tripPresentation';
import { X } from '@components/icons';
import DemoChatComposer from '@/components/trailie-demo/DemoChatComposer';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';
import TrailieResponse from '@/components/trailie-response/TrailieResponse';
import { toDemoTrailieResponseModel } from '@/lib/trailieResponseModel';
import DemoTripActions from './DemoTripActions';

function ThinkingStatus({ label }) {
  return (
    <div className="flex items-center gap-2.5 py-1 sm:py-2" role="status" aria-live="polite">
      <TrailieAvatar className="!h-7 !w-7 sm:!h-8 sm:!w-8 shrink-0" />
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex items-center gap-1">
          {[0, 150, 300].map((delay) => (
            <span
              key={delay}
              className="h-1.5 w-1.5 rounded-full animate-bounce motion-reduce:animate-none"
              style={{ backgroundColor: 'var(--accent-green)', animationDelay: `${delay}ms` }}
            />
          ))}
        </div>
        <p className="text-base" style={{ color: 'var(--text-secondary)' }}>
          {label}
        </p>
      </div>
    </div>
  );
}

/**
 * Read-only replay of one /trailie-demo scenario.
 *
 * The in-flight turn is rendered from explicit beats. An itinerary answer shows
 * the spoken intro first, then the finished turn adds the day card underneath.
 * Reusing the product's own `TrailieResponse` keeps the demo aligned with a
 * live, restored, or shared response.
 *
 * Every answer stays in the page; only `shownTurn` is visible (the newest one by
 * default). The questions themselves are listed beside the answer.
 */
export default function TrailieDemoPlaybackStage({
  scenario,
  completedTurns,
  isTyping,
  typedQuestion,
  activeTurn,
  showMessagePane,
  shownTurn = null,
}) {
  const [openPlan, setOpenPlan] = useState(null);
  const [view, setView] = useState('itinerary');
  const dialogRef = useRef(null);
  useEffect(() => { if (openPlan) dialogRef.current?.showModal(); }, [openPlan]);
  const scenarioTitle = scenario?.chatTitle || scenario?.label || 'National park planning';
  const latestTripIndex = completedTurns.findLastIndex(turn => (turn.canonicalPlan || turn.plan)?.days?.length);
  const latestTrip = completedTurns[latestTripIndex];
  const complete = !isTyping && !activeTurn && completedTurns.length >= (scenario?.turns?.length || 1);

  const visibleTurn = shownTurn ?? (isTyping || activeTurn ? completedTurns.length : completedTurns.length - 1);
  const openFollowupInTrailie = (prompt) => {
    window.location.assign(`/plan-ai?entry=new-trip&ask=${encodeURIComponent(prompt)}`);
  };

  return (
    <div className="demo-stage">
      <p className="demo-stage__title">{scenarioTitle}</p>

      {openPlan && <dialog ref={dialogRef} onClose={() => setOpenPlan(null)} aria-label="Sample trip"
        className="m-0 h-[100dvh] max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-[var(--bg-primary)] p-0 text-[var(--text-primary)] backdrop:bg-black/60">
        <TripWorkspaceView plan={openPlan} view={view} onViewChange={setView} embedded sampleReadingMode eyebrow="Sample trip"
          actions={<button autoFocus type="button" aria-label="Close sample trip" className="trailie-icon-btn" onClick={() => dialogRef.current?.close()}><X className="h-5 w-5" aria-hidden="true" /></button>} />
      </dialog>}

      {showMessagePane && withTripRefinements(completedTurns).map((turn, index) => (
        <section key={`playback-turn-${index}`} hidden={index !== visibleTurn}>
          <TrailieResponse
            response={toDemoTrailieResponseModel({ turn })}
            example
            showDemoActions={false}
            hideActions
            artifactAccess="demo"
            onOpenArtifact={() => { setView('itinerary'); setOpenPlan(turn.canonicalPlan || turn.plan); }}
            onFollowup={openFollowupInTrailie}
          />
        </section>
      ))}

      {isTyping && visibleTurn === completedTurns.length && <DemoChatComposer value={typedQuestion} isTyping />}

      {activeTurn && (
        <section hidden={visibleTurn !== completedTurns.length}>
          {activeTurn.beat === 'thinking' ? <ThinkingStatus label={activeTurn.thinkingLabel} /> : null}
          {activeTurn.beat === 'intro' ? (
            <TrailieResponse
              response={toDemoTrailieResponseModel({
                turn: {
                  ...activeTurn,
                  plan: null,
                  canonicalPlan: null,
                  presentation: null,
                  presentationKind: 'plain_answer',
                },
                lifecycle: {
                  showProse: true,
                  showPlan: false,
                },
              })}
              example
              hideActions
              onFollowup={openFollowupInTrailie}
            />
          ) : null}
        </section>
      )}

      {complete && latestTrip && (
        <DemoTripActions plan={latestTrip.canonicalPlan || latestTrip.plan}
          onOpen={() => { setView('itinerary'); setOpenPlan(latestTrip.canonicalPlan || latestTrip.plan); }} />
      )}
    </div>
  );
}

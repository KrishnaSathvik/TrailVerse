'use client';

import { useEffect, useRef, useState } from 'react';
import TripWorkspaceView from '@/components/itinerary/TripWorkspaceView';
import { withTripRefinements } from '@/lib/tripPresentation';
import { X } from '@components/icons';
import DemoAnswer from './DemoAnswer';
import DemoTripActions from './DemoTripActions';
import DemoTripCard from './DemoTripCard';
import TrailieDemoCta from './TrailieDemoCta';

/**
 * One recorded conversation, read like the real Trailie page: question on the
 * right, answer under it, all of them in order. The trip it ends with comes
 * last, then a separate box for the visitor's own version.
 */
export default function DemoConversation({ scenario }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('itinerary');
  const dialogRef = useRef(null);
  useEffect(() => { if (open) dialogRef.current?.showModal(); }, [open]);

  const turns = withTripRefinements(scenario.turns || []);
  const tripTurn = turns.findLast((turn) => (turn.canonicalPlan || turn.plan)?.days?.length);
  const plan = tripTurn && (tripTurn.canonicalPlan || tripTurn.plan);

  return (
    <>
      <div className="demo-chat">
        <header className="demo-chat__head">
          <p>Sample conversation · Recorded answers</p>
          <h2>{scenario.chatTitle || scenario.label}</h2>
        </header>

        {turns.map((turn) => (
          <section key={turn.question} className="demo-turn">
            <p className="demo-turn__ask"><span className="sr-only">Question: </span><span>{turn.question}</span></p>
            <DemoAnswer turn={turn} />
          </section>
        ))}

        {plan && (
          <DemoTripCard plan={plan} refinement={tripTurn.refinement}
            onOpen={() => { setView('itinerary'); setOpen(true); }} />
        )}
      </div>

      {plan ? <DemoTripActions plan={plan} /> : <TrailieDemoCta askPrompt={scenario.turns?.[0]?.question || null} />}

      {open && (
        <dialog ref={dialogRef} onClose={() => setOpen(false)} aria-label="Sample trip"
          className="m-0 h-[100dvh] max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-[var(--bg-primary)] p-0 text-[var(--text-primary)] backdrop:bg-black/60">
          <TripWorkspaceView plan={plan} view={view} onViewChange={setView} embedded sampleReadingMode eyebrow="Sample trip"
            actions={<button autoFocus type="button" aria-label="Close sample trip" className="trailie-icon-btn" onClick={() => dialogRef.current?.close()}><X className="h-5 w-5" aria-hidden="true" /></button>} />
        </dialog>
      )}
    </>
  );
}

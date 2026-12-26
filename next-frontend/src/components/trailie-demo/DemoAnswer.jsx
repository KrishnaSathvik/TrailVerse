'use client';

import { useId, useMemo, useState } from 'react';
import { ChevronDown } from '@components/icons';
import TrailieResponse from '@/components/trailie-response/TrailieResponse';
import TrailieMarkdown from '@/components/trailie-response/TrailieMarkdown';
import { toDemoTrailieResponseModel } from '@/lib/trailieResponseModel';
import { splitDemoAnswer } from '@/lib/trailieDemoFold';

// One shared list, so opening an answer doesn't rebuild its text.
const NO_IMAGES = [];

/** Notes Trailie saved with a new trip. A follow-up that changes a few days doesn't repeat them. */
function tripNotes(turn) {
  if (turn.refinement?.isRefinement) return [];
  const plan = turn.canonicalPlan || turn.plan;
  return (plan?.narrativeSections || []).filter((section) => section?.markdown?.trim());
}

/**
 * One recorded answer, in the same response component as the real chat. A long
 * one shows its main part first; the rest is in the page behind one button. The
 * trip itself is a card at the end of the conversation (DemoTripCard).
 */
export default function DemoAnswer({ turn }) {
  const [open, setOpen] = useState(false);
  const restId = useId();
  const { lead, rest } = useMemo(() => splitDemoAnswer(turn.prose), [turn.prose]);
  const response = useMemo(() => toDemoTrailieResponseModel({
    turn: { ...turn, content: lead, prose: lead, plan: null, canonicalPlan: null, presentation: null, presentationKind: 'plain_answer' },
  }), [turn, lead]);
  const notes = tripNotes(turn);
  const folded = Boolean(rest || notes.length);

  const toggle = (event) => {
    const button = event.currentTarget;
    setOpen(!open);
    // Folding a long answer pulls the page up; keep the button the visitor pressed in view.
    if (open) requestAnimationFrame(() => {
      if (button.getBoundingClientRect().top < 0) button.scrollIntoView({ block: 'center' });
    });
  };

  return (
    <TrailieResponse
      hideActions
      response={response}
      afterContent={folded ? (
        <>
          <div id={restId} hidden={!open} className="space-y-5 sm:space-y-6">
            <TrailieMarkdown text={rest} parkImages={NO_IMAGES} />
            {notes.map((section) => (
              <section key={section.heading || section.markdown}>
                {section.heading && <h3 className="tv-h3 mb-2">{section.heading}</h3>}
                <TrailieMarkdown text={section.markdown} parkImages={NO_IMAGES} />
              </section>
            ))}
          </div>
          <button type="button" className="demo-more" aria-expanded={open} aria-controls={restId} onClick={toggle}>
            {open ? 'Show less' : 'Read full answer'}
            <ChevronDown aria-hidden="true" />
          </button>
        </>
      ) : null}
    />
  );
}

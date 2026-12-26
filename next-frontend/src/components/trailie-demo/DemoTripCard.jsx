'use client';

import { tripBases, tripTitle } from '@/lib/tripPresentation';
import { getSharedDayHeading } from '@/utils/sharedTripFormat';

/** The trip a demo conversation ends with: its days, and which ones a follow-up changed. */
export default function DemoTripCard({ plan, refinement = null, onOpen }) {
  const changed = new Set(refinement?.isRefinement ? refinement.changedDayNumbers : []);
  const bases = tripBases(plan);
  return (
    <section aria-label="The finished trip" className="demo-trip">
      <p className="demo-trip__label">The finished trip</p>
      <h3 className="tv-h3">{tripTitle(plan)}</h3>
      <p className="demo-trip__label">
        {plan.days.length} {plan.days.length === 1 ? 'day' : 'days'}{bases ? ` · ${bases}` : ''}
      </p>
      <ol>
        {plan.days.map((day, index) => {
          const { badge, title } = getSharedDayHeading(day, index);
          const isChanged = changed.has(day.dayNumber || index + 1);
          return (
            <li key={badge} data-changed={isChanged || undefined}>
              <span className="demo-trip__day">{badge}</span>
              <span className="demo-trip__name">{title || 'Planned day'}</span>
              {isChanged && <span className="demo-trip__changed">Changed</span>}
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={onOpen} className="tv-btn tv-btn--go">
        Open the full trip <span aria-hidden="true">→</span>
      </button>
    </section>
  );
}

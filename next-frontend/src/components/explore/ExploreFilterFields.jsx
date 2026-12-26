import Link from 'next/link';
import { BROWSE_HUB_CTA_LABEL, BROWSE_HUB_PATH } from '@/lib/browseHub';
import STATE_NAMES from '@/utils/stateNames';

export function StateChecks({ states, selected, onToggle }) {
  return states.map((state) => (
    <label key={state} className="browse-check">
      <input type="checkbox" checked={selected.includes(state)} onChange={() => onToggle(state)} />
      {STATE_NAMES[state] || state}
    </label>
  ));
}

/** Explore filters: the left rail on desktop and the filter window on phones. */
export default function ExploreFilterFields({
  filters,
  nationalParksCount,
  onNationalParksOnlyChange,
  states,
  statesCount,
  onToggleState,
  hint,
}) {
  return (
    <div className="browse-fields">
      <div>
        <label className="browse-check">
          <input
            type="checkbox"
            checked={filters.nationalParksOnly}
            onChange={(event) => onNationalParksOnlyChange(event.target.checked)}
          />
          National Parks Only ({nationalParksCount})
        </label>
        {hint && <p className="browse-note mt-1">{hint}</p>}
        <Link href={BROWSE_HUB_PATH} className="tv-more mt-1 text-[0.9375rem]">
          {BROWSE_HUB_CTA_LABEL}
        </Link>
      </div>
      <fieldset>
        <legend>States{statesCount === null ? '' : ` (${statesCount})`}</legend>
        <StateChecks states={states} selected={filters.states} onToggle={onToggleState} />
      </fieldset>
    </div>
  );
}

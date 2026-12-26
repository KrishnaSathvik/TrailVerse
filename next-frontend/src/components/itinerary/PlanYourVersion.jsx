'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';

export const VERSION_CHOICES = Object.freeze([
  { key: 'season', label: 'When', options: [['Summer', 'summer'], ['Fall', 'fall'], ['Spring', 'spring'], ['Winter', 'winter']] },
  { key: 'party', label: 'Who’s going', options: [['Solo', 'solo'], ['Couple', 'couple'], ['Friends', 'friends'], ['Family', 'family']] },
  { key: 'style', label: 'Style', options: [['Scenic + relaxed', 'relaxed'], ['Balanced', 'balanced'], ['Big hiking days', 'hiking']] },
]);
const PARTY = { solo: ' for one person', couple: ' for two people', friends: ' for a group of friends', family: ' for a family with kids' };
const STYLE = { relaxed: ', with a scenic and relaxed pace', balanced: ', balancing hikes with downtime', hiking: ', built around big hiking days' };
const SAMPLE = ' The sample I’m looking at: ';

/**
 * The visitor's own version of a frozen sample. A version exists only after at
 * least one change; until then the only action is exploring the sample itself.
 * Nothing here writes to the sample or starts a live call.
 */
export function versionPrompt({ title, days, outline }, selection = {}) {
  if (!selection.season && !selection.party && !selection.style) return null;
  const ask = `Plan a ${selection.season ? `${selection.season} ` : ''}${days}-day ${title} trip${PARTY[selection.party] || ''}, similar to this sample${STYLE[selection.style] || ''}.`;
  return outline ? `${ask}${SAMPLE}${outline}.` : ask;
}

export function tripOutline(plan, headingFor) {
  return (plan?.days || []).map((day, i) => `Day ${day.dayNumber || i + 1}: ${headingFor(day, i)}`).join('; ');
}

export default function PlanYourVersion({ title, days, outline = '', onExplore = null, exploreLabel = 'Explore this sample', className = '' }) {
  const [selection, setSelection] = useState({});
  const groupId = useId();
  const prompt = versionPrompt({ title, days, outline }, selection);
  return (
    <section aria-label="Make this trip yours" data-version-state={prompt ? 'customized' : 'empty'}
      className={`tv-panel version-panel w-full ${className}`}>
      <div className="flex items-start gap-4">
        <TrailieAvatar className="!h-11 !w-11 sm:!h-12 sm:!w-12 shrink-0" />
        <div>
          <p className="mb-0.5 text-[0.9375rem] text-[var(--text-tertiary)]">Trailie</p>
          <h3 className="tv-h3">Make this trip yours</h3>
        </div>
      </div>
      <p className="mt-5 text-base leading-relaxed text-[var(--text-secondary)]">Pick your season, who’s going, and your travel style to start planning with Trailie.</p>
      <div className="mt-5 space-y-4">
        {VERSION_CHOICES.map(choice => (
          <fieldset key={choice.key} className="grid min-w-0 gap-2 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:items-center">
            <legend className="sr-only">{choice.label}</legend>
            <span aria-hidden="true" className="text-sm font-medium text-[var(--text-secondary)]">{choice.label}</span>
            <div className="version-choices">
              {choice.options.map(([label, value]) => {
                const checked = selection[choice.key] === value;
                return <label key={value} className={`tv-chip relative cursor-pointer focus-within:ring-2 focus-within:ring-[var(--link)] ${checked ? '!bg-[var(--pill)] !text-[var(--pill-text)]' : ''}`}>
                  {/* Optional overrides: choosing the selected option again clears it. */}
                  <input type="checkbox" name={`${groupId}-${choice.key}`} checked={checked} className="sr-only"
                    onChange={() => setSelection(previous => {
                      const next = { ...previous };
                      if (checked) delete next[choice.key]; else next[choice.key] = value;
                      return next;
                    })} />
                  {checked && <span aria-hidden="true">✓</span>}{label}
                </label>;
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <div aria-live="polite" className="mt-6">
        {prompt
          ? <figure className="border-l-2 border-[var(--border-hover)] pl-4">
            <figcaption className="text-sm text-[var(--text-tertiary)]">I’ll ask Trailie</figcaption>
            <blockquote className="mt-1 text-base leading-relaxed text-[var(--text-primary)]">“{prompt.split(SAMPLE)[0]}”</blockquote>
          </figure>
          : <p className="text-sm text-[var(--text-tertiary)]">Choose at least one preference to start your version.</p>}
      </div>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {prompt
          ? <Link href={`/plan-ai?entry=new-trip&ask=${encodeURIComponent(prompt)}`}
            className="tv-btn tv-btn--go">
            Plan my version <span aria-hidden="true">→</span>
          </Link>
          : <button type="button" disabled
            className="tv-btn tv-btn--go !min-h-[52px] cursor-not-allowed opacity-40">
            Plan my version <span aria-hidden="true">→</span>
          </button>}
        {onExplore && <button type="button" onClick={onExplore} className="tv-btn !min-h-[52px] !bg-[var(--bg-tertiary)]">
          {exploreLabel}
        </button>}
      </div>
    </section>
  );
}

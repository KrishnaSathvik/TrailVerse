'use client';

import SwipeRow from '@/components/common/SwipeRow';
import { useState } from 'react';
import Link from 'next/link';
import { planSimilarHref } from '@/data/publicItineraries';
import { captureNavigation, logSampleItineraryOpened } from '@/utils/analytics';

const filters = ['All', 'Weekend', '3–5 days', '7+ days', 'Fall', 'Road trips'];
export function matchesFilter(item, filter) {
  const days = item.plan.days.length;
  if (filter === 'All') return true;
  if (filter === '3–5 days') return days >= 3 && days <= 5;
  if (filter === '7+ days') return days >= 7;
  return item.tags.includes(filter);
}

export default function ItineraryCatalog({ samples }) {
  const [filter, setFilter] = useState('All');
  const visible = samples.filter(item => matchesFilter(item, filter));
  return (
    <>
      {samples.length > 0 && (
        <SwipeRow className="tv-chips mb-10" role="group" aria-label="Filter itineraries">
          {filters.map((label) => (
            <button key={label} type="button" aria-pressed={filter === label} onClick={() => setFilter(label)} className="tv-chip">
              {label}
            </button>
          ))}
        </SwipeRow>
      )}
      <div className="tv-grid tv-grid--3">
        {visible.map((sample) => (
          <article key={sample.slug} className="group flex min-w-0 flex-col">
            {sample.images?.[0] && (
              <Link href={`/itineraries/${sample.slug}`} tabIndex={-1} aria-hidden="true" className="mb-4 block">
                <div className="tv-pic aspect-[4/3]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={sample.images[0].url} alt="" loading="lazy" />
                </div>
              </Link>
            )}
            <h2 className="tv-h3">
              <Link href={`/itineraries/${sample.slug}`}>{sample.title}</Link>
            </h2>
            <p className="mt-1 text-[0.9375rem] text-[var(--text-tertiary)]">
              {[`${sample.plan.days.length} days`, ...sample.tags.slice(0, 3)].join(' · ')}
            </p>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-[var(--text-secondary)]">{sample.description}</p>
            <div className="mt-auto flex flex-wrap items-center gap-x-6 pt-2">
              <Link className="tv-more" href={`/itineraries/${sample.slug}`} onClick={() => logSampleItineraryOpened(sample.slug)}>View itinerary →</Link>
              <Link className="inline-flex min-h-11 items-center text-[0.9375rem] text-[var(--text-secondary)] hover:text-[var(--text-primary)]" href={planSimilarHref(sample)} onClick={() => captureNavigation('itineraries', '/plan-ai')}>Plan a similar trip</Link>
            </div>
          </article>
        ))}
      </div>
      {!visible.length && (
        <div className="my-6 max-w-2xl">
          <p className="tv-h3">{samples.length ? 'No samples match this filter yet.' : 'Our sample itinerary library is being prepared.'}</p>
          <p className="mt-2 text-[var(--text-secondary)]">{samples.length ? 'Choose another trip length or season.' : 'Each trip will be reviewed before it appears here. You can plan your own trip with Trailie now.'}</p>
          {!samples.length && <Link href="/plan-ai?entry=new-trip" className="tv-more mt-3">Plan with Trailie →</Link>}
        </div>
      )}
    </>
  );
}

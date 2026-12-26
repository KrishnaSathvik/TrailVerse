'use client';

import Link from 'next/link';
import { ArrowRight } from '@components/icons';

/**
 * `askPrompt` hands the scenario the visitor just watched to live Trailie via
 * `?ask=`, so "try it yourself" replays that exact question through the real
 * send path instead of leaving the captured playback as its own dead end.
 */
export default function TrailieDemoCta({ className = '', askPrompt = null }) {
  const planHref = askPrompt ? `/plan-ai?entry=new-trip&ask=${encodeURIComponent(askPrompt)}` : '/plan-ai';

  return (
    <div className={`mt-8 space-y-4 border-t border-[var(--border)] pt-8 text-base leading-relaxed text-[var(--text-secondary)] ${className}`}>
      <p>
        Want to try your own trip? Ask Trailie where to go outdoors, which destination wins in a compare, or
        how to map a full itinerary — same kinds of questions as the samples above.
      </p>
      <p>
        Name a park or outdoor spot and Trailie weaves in live alerts, weather, and permit notes when available.
        Sign in free for state-park web search, saved trips, and share links. Guests get five messages to start.
      </p>
      <Link href={planHref} className="tv-btn tv-btn--go">
        Plan your trip
        <span className="tv-btn__arrow"><ArrowRight className="h-5 w-5" /></span>
      </Link>
    </div>
  );
}

'use client';

import Link from 'next/link';
import { Compare, MapPin } from '@components/icons';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';
import Button from '@/components/common/Button';
import { buildIntentPlanAiHref } from '@/lib/intentPlanAi';

const DEFAULT_BODY =
  'Browse 470+ parks, compare destinations, or ask Trailie to build your itinerary — free to explore, no account required.';

/**
 * Trailie-branded planning CTA — matches park detail ParkPlanOverviewSection header + actions.
 */
export default function TrailiePlanningCta({
  title = 'Start planning',
  body = DEFAULT_BODY,
  planHref = '/plan-ai',
  intentPath = null,
  planLabel = 'Plan with Trailie',
  compareHref = '/compare',
  compareLabel = 'Compare parks',
  exploreHref = '/explore',
  showExplore = true,
  className = '',
}) {
  const resolvedPlanHref = intentPath ? buildIntentPlanAiHref(intentPath) : planHref;

  return (
    <section
      className={`tv-panel ${className}`.trim()}
      aria-labelledby="trailie-planning-cta-heading"
    >
        <div className="flex items-start gap-3 min-w-0">
          <TrailieAvatar className="!h-11 !w-11 sm:!h-12 sm:!w-12 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[0.9375rem] text-[var(--text-tertiary)]">Trailie</p>
            <h2
              id="trailie-planning-cta-heading"
              className="tv-h3 mt-0.5"
            >
              {title}
            </h2>
            <p
              className="mt-1.5 max-w-[44rem] text-base leading-relaxed text-[var(--text-secondary)]"
            >
              {body}
            </p>
          </div>
        </div>

        <div
          className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:flex-wrap sm:gap-3"
        >
          <Button href={resolvedPlanHref} variant="success" size="lg" className="w-full sm:w-auto">
            <span className="max-[400px]:hidden">{planLabel}</span>
            <span className="min-[401px]:hidden">Plan with Trailie</span>
          </Button>
          <Link
            href={compareHref}
            className="tv-btn"
          >
            <Compare className="h-4 w-4 shrink-0" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
            <span className="max-[400px]:hidden">{compareLabel}</span>
            <span className="min-[401px]:hidden">Compare parks</span>
          </Link>
          {showExplore ? (
            <Link
              href={exploreHref}
              className="tv-btn"
            >
              <MapPin className="h-4 w-4 shrink-0" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
              Explore parks
            </Link>
          ) : null}
        </div>
    </section>
  );
}

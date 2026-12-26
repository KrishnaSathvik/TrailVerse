'use client';

import Link from 'next/link';
import { ArrowRight, Compare } from '@components/icons';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';
import { shortParkName } from '@/lib/parkPlanningContent';
import { logCtaClick } from '@/utils/analytics';

export default function ParkPlanOverviewSection({
  parkName,
  parkCode,
  snapshot,
  planCta,
  planHref,
  onPlan,
  compareHref,
}) {
  const short = shortParkName(parkName);

  const facts = [
    { label: 'Best time', value: snapshot.bestTime },
    { label: 'Trip length', value: snapshot.tripLength },
    { label: 'Don\'t miss', value: snapshot.dontMiss },
    ...(snapshot.baseTown ? [{ label: 'Nearby city', value: snapshot.baseTown }] : []),
  ];

  const handleCompare = () => {
    logCtaClick({
      ctaId: 'park_overview_compare',
      label: 'Compare with other parks',
      surface: 'park_plan_overview',
      destination: compareHref,
      parkCode,
    });
  };

  return (
    <section className="tv-panel park-plan" aria-labelledby="park-plan-overview-heading">
      <div className="park-plan__head">
        <TrailieAvatar className="!h-[3.25rem] !w-[3.25rem] !ring-0 sm:!h-16 sm:!w-16" />
        <div className="min-w-0 flex-1">
          <h2 id="park-plan-overview-heading">{planCta.title}</h2>
          <p className="park-text mt-2">{planCta.body}</p>
        </div>
      </div>

      <div className="my-6 border-t pt-5" style={{ borderColor: 'var(--border)' }}>
        <h3 className="mb-4 font-medium" style={{ color: 'var(--text-primary)' }}>
          {short} at a glance
        </h3>
        <dl className="park-plan__facts">
          {facts.map((item) => (
            <div key={item.label} className="min-w-0">
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="park-plan__actions">
        <a href={planHref} onClick={onPlan} className="tv-btn tv-btn--go">
          <span className="max-sm:hidden">{planCta.button}</span>
          {/* Park names of any length stay on one line */}
          <span className="sm:hidden">Plan with Trailie</span>
          <span className="tv-btn__arrow"><ArrowRight className="h-5 w-5" /></span>
        </a>
        <Link href={compareHref} onClick={handleCompare} className="tv-btn">
          <Compare className="h-5 w-5" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
          Compare parks
        </Link>
      </div>
    </section>
  );
}

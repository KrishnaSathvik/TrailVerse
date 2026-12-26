'use client';

import Link from 'next/link';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';
import Button from '@/components/common/Button';

export default function TrailiePlanCtaCard({
  title,
  body,
  buttonLabel,
  href = '/plan-ai',
  secondaryHref,
  secondaryLabel,
  secondaryIcon: SecondaryIcon,
  // Optional action rendered right after the primary button (e.g. the shared
  // trip page's "Continue this trip").
  extraAction = null,
  className = '',
}) {
  return (
    <section
      className={`tv-panel ${className}`}
    >
        <div className="flex items-start gap-3 min-w-0">
          <TrailieAvatar className="!h-11 !w-11 sm:!h-12 sm:!w-12 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[0.9375rem] text-[var(--text-tertiary)]">Trailie</p>
            <h2
              className="tv-h3 mt-0.5"
            >
              {title}
            </h2>
            <p className="mt-1.5 max-w-[44rem] text-base leading-relaxed text-[var(--text-secondary)]">
              {body}
            </p>
          </div>
        </div>

        <div
          className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3"
        >
          <Button href={href} variant="success" size="lg" className="w-full sm:w-auto">
            {buttonLabel}
          </Button>
          {extraAction}
          {secondaryHref && secondaryLabel ? (
            <Link
              href={secondaryHref}
              className="tv-btn"
            >
              {SecondaryIcon ? <SecondaryIcon className="h-4 w-4 shrink-0" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" /> : null}
              {secondaryLabel}
            </Link>
          ) : null}
        </div>
    </section>
  );
}

import { LANDING_SECTION } from '@/lib/landingLayout';

export default function TestimonialsSectionSkeleton({ showTitle = true }) {
  return (
    <div className={LANDING_SECTION} aria-hidden="true">
      {showTitle ? (
        <div className="tv-head">
          <h2 className="tv-h2">
            What travelers{' '}<br />
            <span className="tv-soft">are saying.</span>
          </h2>
        </div>
      ) : null}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <div className="tv-panel animate-pulse">
          <div className="mb-4 h-4 w-24 rounded bg-[var(--skeleton)]" />
          <div className="mb-4 h-4 rounded bg-[var(--skeleton)]" />
          <div className="mb-4 h-4 rounded bg-[var(--skeleton)]" />
          <div className="h-4 w-3/4 rounded bg-[var(--skeleton)]" />
        </div>
      </div>
    </div>
  );
}

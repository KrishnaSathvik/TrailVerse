import LoadingSpinner from '@/components/common/LoadingSpinner';

/** Park cards loading state for the topic pages. */
export default function IntentTopMatchesSkeleton({ showSpinner = true }) {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading park matches">
      {showSpinner ? (
        <div className="flex justify-center py-8">
          <LoadingSpinner size="lg" text="Loading park matches…" />
        </div>
      ) : null}
      <div className="tv-grid">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="topic-loading aspect-[4/3] animate-pulse" aria-hidden="true" />
        ))}
      </div>
    </div>
  );
}

'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import ParkCard from '@/components/explore/ParkCard';
import DiscoverHubHeader from '@/components/discover/DiscoverHubHeader';
import DiscoverNpsGuideSection from '@/components/discover/DiscoverNpsGuideSection';
import { buildReturnPath } from '@/lib/returnNavigation';
import { DISCOVER_INDEX_BY_DIMENSION } from '@/lib/browseHub';
import StateSearchParamsBridge from './StateSearchParamsBridge';

export default function StateParkPageClient({ stateName, parks, intro, npsGuide, loadError = false }) {
  // `useSearchParams()` here would bail the prerendered page out to client
  // rendering. Server HTML uses the bare pathname; the query string arrives
  // through StateSearchParamsBridge once hydrated.
  const pathname = usePathname();
  const [query, setQuery] = useState('');
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const returnPath = useMemo(() => buildReturnPath(pathname, query), [pathname, query]);

  return (
    <div className="browse-page browse-page--read">
      {hydrated ? <StateSearchParamsBridge onChange={setQuery} /> : null}
      <DiscoverHubHeader
        backHref={DISCOVER_INDEX_BY_DIMENSION.state.href}
        backLabel={DISCOVER_INDEX_BY_DIMENSION.state.label}
        title={stateName}
        intro={intro}
        parkCount={parks.length}
      />
      <div className="public-shell">
        <DiscoverNpsGuideSection guide={npsGuide} />

        <section id="state-all-parks" className="tv-section">
          <div className="tv-head">
            <h2 className="tv-h2">All parks ({parks.length})</h2>
          </div>
          {loadError && parks.length === 0 ? (
            <p className="tv-lead">
              We could not load parks for {stateName} right now. Refresh the page to try again.
            </p>
          ) : parks.length === 0 ? (
            <p className="tv-lead">
              No National Park Service sites are listed for {stateName} right now.
            </p>
          ) : (
            <div className="tv-grid tv-grid--3">
              {parks.map((park) => (
                <ParkCard key={park.parkCode} park={park} showReviews={false} fromPath={returnPath} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

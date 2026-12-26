'use client';

import { useEffect, useState } from 'react';
import ParkCard from '@/components/explore/ParkCard';
import IntentTopMatchesSkeleton from '@/components/intent/IntentTopMatchesSkeleton';
import { getApiBaseUrl } from '@/lib/apiBase';
import {
  INTENT_SEARCH_LITE_FIELDS,
  mergeFeaturedParks,
} from '@/lib/intentLandingApi';

/**
 * Top matches grid — hydrates from SSR when present; otherwise loads from the API directly.
 */
export default function IntentTopMatches({ landing, initialParks = [], fromPath = null }) {
  const [parks, setParks] = useState(initialParks);
  const [status, setStatus] = useState(initialParks.length > 0 ? 'ready' : 'loading');

  useEffect(() => {
    if (initialParks.length > 0) {
      setParks(initialParks);
      setStatus('ready');
      return;
    }

    let cancelled = false;
    const params = new URLSearchParams({
      q: landing.searchQuery,
      limit: '48',
    });
    if (landing.featuredParkCodes?.length) {
      params.set('pinned', landing.featuredParkCodes.join(','));
    }
    params.set('fields', INTENT_SEARCH_LITE_FIELDS);

    async function load() {
      setStatus('loading');
      try {
        const res = await fetch(`${getApiBaseUrl()}/parks/search?${params.toString()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`search ${res.status}`);
        const json = await res.json();
        const raw = json.data ?? json.parks ?? [];
        if (cancelled) return;
        setParks(mergeFeaturedParks(raw, landing.featuredParkCodes, landing.parkLimit ?? 24));
        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('error');
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [landing.searchQuery, landing.featuredParkCodes, landing.parkLimit, initialParks]);

  if (status === 'loading') {
    return <IntentTopMatchesSkeleton />;
  }

  if (status === 'error' || parks.length === 0) {
    return (
      <div className="tv-panel">
        <p className="tv-h3">Park matches could not be loaded right now.</p>
        <p className="info-small mt-1">Browse all parks or try again in a moment.</p>
        <a href="/explore" className="tv-btn mt-5">Explore all parks</a>
      </div>
    );
  }

  return (
    <div className="tv-grid">
      {parks.map((park, index) => (
        <ParkCard
          key={park.parkCode}
          park={park}
          viewMode="grid"
          index={index}
          showReviews={false}
          analyticsSurface="intent_landing"
          intentSlug={landing.path}
          fromPath={fromPath}
        />
      ))}
    </div>
  );
}

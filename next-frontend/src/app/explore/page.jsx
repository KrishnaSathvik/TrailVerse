import { Suspense } from 'react';
import Header from '@/components/common/Header';
import Link from 'next/link';
import { parkToSlug } from '@/utils/parkSlug';
import { stateListLabel } from '@/utils/stateNames';
import PhotoCard from '@/components/common/PhotoCard';
import { PARK_CARD_SIZES } from '@/components/explore/parkCardSizes';
import SeoBrowseLinks from '@/components/seo/SeoBrowseLinks';
import ExploreSeoShell, { ExploreBrowseIndex } from '@/components/seo/ExploreSeoShell';
import ExplorePageClient from './ExplorePageClient';
import { getApiBaseUrl } from '@/lib/apiBase';
import { canonicalPageMetadata } from '@/lib/seo';

export const revalidate = 86400;
export const metadata = canonicalPageMetadata('/explore');

async function getInitialParks() {
  try {
    const response = await fetch(`${getApiBaseUrl()}/parks?page=1&limit=12&nationalParksOnly=true`, {
      next: { revalidate: 86400 }
    });

    if (!response.ok) {
      throw new Error(`Park directory upstream failed: ${response.status}`);
    }

    const json = await response.json();
    if (json?.success === false || !Array.isArray(json?.data)) throw new Error('Invalid park directory');
    return json;
  } catch (error) {
    throw error;
  }
}

async function getTotalSitesCount() {
  try {
    const response = await fetch(
      `${getApiBaseUrl()}/parks?page=1&limit=1&nationalParksOnly=false`,
      { next: { revalidate: 86400 } }
    );

    if (!response.ok) {
      throw new Error(`Park directory upstream failed: ${response.status}`);
    }

    const json = await response.json();
    if (json?.success === false || !Number.isFinite(json?.total)) throw new Error('Invalid park count');
    return json.total;
  } catch (error) {
    throw error;
  }
}

export default async function ExplorePage() {
  const [initialPaginatedData, totalSitesCount] = await Promise.all([
    getInitialParks(),
    getTotalSitesCount(),
  ]);
  const initialAllParksData = undefined;

  const nationalParksCount = initialPaginatedData?.nationalParkCount ?? initialPaginatedData?.total ?? 64;

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />
      <main className="browse-page">
        <ExploreSeoShell
          nationalParksCount={nationalParksCount}
          totalSitesCount={totalSitesCount}
        />
        {/* In the first HTML: same frame as the client page, with every park linked */}
        <Suspense
          fallback={
            <section className="public-shell" aria-label="Park directory">
              <div className="browse-search" aria-hidden="true" />
              <div className="browse-layout">
                <div className="browse-rail--desktop" />
                <div>
                  <h2 className="sr-only">Browse park details</h2>
                  <ul className="browse-cards">
                    {initialPaginatedData.data.map((park, index) => (
                      <li key={park.parkCode}>
                        <Link href={`/parks/${parkToSlug(park.fullName)}`} className="block">
                          <PhotoCard
                            src={park.images?.[0]?.url}
                            alt={park.fullName}
                            title={park.fullName}
                            soft={stateListLabel(park.states)}
                            sizes={PARK_CARD_SIZES}
                            priority={index < 3}
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          }
        >
          <ExplorePageClient
            initialPaginatedData={initialPaginatedData}
            initialAllParksData={initialAllParksData}
            initialTotalSitesCount={totalSitesCount}
            browseLinks={<SeoBrowseLinks fromPath="/explore" />}
          />
        </Suspense>
        <ExploreBrowseIndex />
      </main>
    </div>
  );
}

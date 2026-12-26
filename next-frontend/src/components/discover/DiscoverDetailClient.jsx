'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calendar, ExternalLink } from '@components/icons';
import DotSpinner from '@/components/common/DotSpinner';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import ParkCard from '@/components/explore/ParkCard';
import OptimizedImage from '@/components/common/OptimizedImage';
import PhotoCard from '@/components/common/PhotoCard';
import BrowsePager from '@/components/explore/BrowsePager';
import DiscoverMediaCard from './DiscoverMediaCard';
import { recordDiscoverVisit } from './RecentChips';
import { useDiscoverDetail, useDiscoverParksPage } from '@/hooks/useDiscoverCatalog';
import { parkToSlug } from '@/utils/parkSlug';
import { stateListLabel } from '@/utils/stateNames';
import { parkDetailHref, rememberReturnPath } from '@/lib/returnNavigation';
import { useReturnPath } from '@/hooks/useReturnPath';
import { htmlToPlainText } from '@/utils/htmlUtils';
import EventCard from '@/components/events/EventCard';
import { DISCOVER_EVENT_CATEGORIES } from '@/lib/discoverEvents';
import ExpandableDescription from './ExpandableDescription';
import DiscoverHubHeader from './DiscoverHubHeader';
import DiscoverNpsGuideSection from './DiscoverNpsGuideSection';
import DiscoverAboutSection from './DiscoverAboutSection';
import { DISCOVER_INDEX_BY_DIMENSION } from '@/lib/browseHub';
import { useSavedEvents } from '@/hooks/useSavedEvents';
import { useAuth } from '@/context/AuthContext';

const PARKS_PER_PAGE = 12;

function eventsSectionSubtitle(dimension, parkCount) {
  if (dimension === 'type') {
    return `Upcoming ranger programs and events at ${parkCount} parks in this designation (from the NPS Events API).`;
  }
  return 'Upcoming programs and events at parks in this collection (from the NPS Events API).';
}

export default function DiscoverDetailClient({ detail: initialDetail, dimension }) {
  const returnPath = useReturnPath();
  const { isAuthenticated } = useAuth();
  const { saveEvent, unsaveEvent, isEventSaved } = useSavedEvents();
  const { data: liveDetail, isFetching: detailFetching, isFetched } = useDiscoverDetail(
    dimension,
    initialDetail?.slug,
    { initialData: initialDetail }
  );
  const detail = liveDetail || initialDetail;
  const [nationalParksOnly, setNationalParksOnly] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (detail?.slug && dimension) {
      recordDiscoverVisit({
        dimension,
        slug: detail.slug,
        label: detail.title
      });
    }
  }, [detail?.slug, detail?.title, dimension]);

  useEffect(() => {
    setPage(1);
  }, [nationalParksOnly, detail?.slug, dimension]);

  const { data: parksPage, isLoading: parksLoading, isFetching } = useDiscoverParksPage(
    dimension,
    detail?.slug,
    page,
    PARKS_PER_PAGE,
    nationalParksOnly
  );

  const parks = parksPage?.data || detail?.parks || [];
  const pagination = useMemo(() => {
    const total = parksPage?.total ?? detail?.parksPagination?.total ?? parks.length;
    const pages = parksPage?.pages ?? detail?.parksPagination?.pages ?? 1;
    const limit = parksPage?.limit ?? PARKS_PER_PAGE;
    const currentPage = parksPage?.page ?? page;
    const startIndex = total === 0 ? 0 : (currentPage - 1) * limit + 1;
    const endIndex = Math.min(currentPage * limit, total);
    return { total, pages, currentPage, startIndex, endIndex };
  }, [parksPage, detail, parks.length, page]);

  if (!detail) return null;

  const programParkSlug = (parkCode) =>
    detail.featured?.parks?.find((p) => p.parkCode?.toLowerCase() === parkCode?.toLowerCase());

  const handlePageChange = (nextPage) => {
    setPage(nextPage);
    const el = document.getElementById('discover-all-parks');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="browse-page browse-page--read">
      <DiscoverHubHeader
        backHref={DISCOVER_INDEX_BY_DIMENSION[dimension]?.href}
        backLabel={DISCOVER_INDEX_BY_DIMENSION[dimension]?.label}
        title={detail.title}
        intro={detail.intro}
        parkCount={detail.nps?.parkCount ?? pagination.total}
      />
      <div className="public-shell">
        <DiscoverNpsGuideSection guide={detail.npsGuide} />

        <DiscoverAboutSection about={detail.about} />

        {detailFetching && !isFetched && !detail?.about && (
          <p className="browse-note flex items-center gap-2">
            <DotSpinner size={16} label="Loading NPS details" />
            Loading NPS details…
          </p>
        )}

        {detail.featured?.parks?.length > 0 && (
          <section className="tv-section">
            <div className="tv-head">
              <h2 className="tv-h2">{detail.featured.title}</h2>
            </div>
            <div className="browse-five">
              {detail.featured.parks.map((park) => (
                <Link
                  key={park.parkCode}
                  href={parkDetailHref(parkToSlug(park.fullName))}
                  onClick={() => rememberReturnPath(parkDetailHref(parkToSlug(park.fullName)), returnPath)}
                  className="block min-w-0"
                >
                  <PhotoCard
                    media={<OptimizedImage src={park.images?.[0]?.url} alt={park.fullName} className="h-full w-full" />}
                    title={park.fullName}
                    soft={stateListLabel(park.states)}
                  />
                </Link>
              ))}
            </div>
          </section>
        )}

        {dimension !== 'type' && detail.programs?.length > 0 && (
          <section className="tv-section">
            <div className="tv-head">
              <h2 className="tv-h2">Programs & experiences</h2>
            </div>
            <div className="tv-grid tv-grid--3">
              {detail.programs.map((program) => {
                const park = programParkSlug(program.parkCode);
                const parkHref = park
                  ? parkDetailHref(parkToSlug(park.fullName), null, { tab: 'activities' })
                  : program.url;
                const rememberParkReturn = park
                  ? () => rememberReturnPath(parkHref, returnPath)
                  : undefined;
                const programText =
                  program.description ||
                  (program.shortDescription ? htmlToPlainText(program.shortDescription) : null);
                const external = Boolean(program.url && !park);

                return (
                  <DiscoverMediaCard
                    key={program.id || program.title}
                    href={parkHref || '#'}
                    onClick={rememberParkReturn}
                    external={external}
                    image={program.image || park?.images?.[0]?.url}
                    imageAlt={program.imageAlt}
                    title={program.title}
                    meta={program.parkName}
                  >
                    {programText && (
                      <div className="mt-2">
                        <ExpandableDescription
                          text={programText}
                          collapsedLines={4}
                          className="text-[0.9375rem] leading-relaxed whitespace-pre-line"
                        />
                      </div>
                    )}
                    <Link
                      href={parkHref || program.url || '#'}
                      onClick={rememberParkReturn}
                      target={external ? '_blank' : undefined}
                      rel={external ? 'noopener noreferrer' : undefined}
                      className="tv-more text-[0.9375rem]"
                    >
                      View
                      {external
                        ? <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    </Link>
                  </DiscoverMediaCard>
                );
              })}
            </div>
          </section>
        )}

        {detail.relatedContent?.blogPosts?.length > 0 && (
          <section className="tv-section">
            <div className="tv-head">
              <h2 className="tv-h2">Guides from TrailVerse</h2>
            </div>
            <div className="tv-grid tv-grid--3">
              {detail.relatedContent.blogPosts.map((post) => (
                <DiscoverMediaCard key={post.slug} href={`/blog/${post.slug}`} image={post.image} title={post.title}>
                  {post.excerpt && (
                    <div className="mt-2">
                      <ExpandableDescription
                        text={post.excerpt}
                        collapsedChars={280}
                        className="text-[0.9375rem] leading-relaxed whitespace-pre-line"
                      />
                      <Link href={`/blog/${post.slug}`} className="tv-more text-[0.9375rem]">
                        Read full guide
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </DiscoverMediaCard>
              ))}
            </div>
          </section>
        )}

        {detail.events?.length > 0 && (
          <section className="tv-section">
            <div className="tv-head">
              <div>
                <h2 className="tv-h2">Upcoming events</h2>
                <p className="tv-lead mt-3">
                  {eventsSectionSubtitle(dimension, detail.nps?.parkCount ?? pagination.total)}
                </p>
              </div>
              <Link href="/events" className="tv-more">
                <Calendar className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />
                Browse all events
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="event-grid event-grid--3">
              {detail.events.map((event) => (
                <EventCard
                  key={event.id || `${event.title}-${event.parkCode}`}
                  event={event}
                  categories={DISCOVER_EVENT_CATEGORIES}
                  onSaveEvent={isAuthenticated ? saveEvent : undefined}
                  onUnsaveEvent={isAuthenticated ? unsaveEvent : undefined}
                  isSaved={isAuthenticated ? isEventSaved(event.id) : false}
                />
              ))}
            </div>
          </section>
        )}

        <section id="discover-all-parks" className="tv-section scroll-mt-20">
          <div className="tv-head">
            <h2 className="tv-h2">All parks ({pagination.total})</h2>
            <label className="browse-check">
              <input
                type="checkbox"
                checked={nationalParksOnly}
                onChange={(e) => setNationalParksOnly(e.target.checked)}
              />
              National parks only
            </label>
          </div>

          {(parksLoading && page === 1 && !parks.length) || (isFetching && !parks.length) ? (
            <div className="flex justify-center py-16">
              <LoadingSpinner size="md" />
            </div>
          ) : parks.length === 0 ? (
            <p className="tv-lead">No parks match this filter.</p>
          ) : (
            <>
              <div className={`tv-grid tv-grid--3 transition-opacity ${isFetching ? 'opacity-60' : ''}`}>
                {parks.map((park) => (
                  <ParkCard key={park.parkCode} park={park} showReviews={false} fromPath={returnPath} />
                ))}
              </div>
              <BrowsePager
                page={pagination.currentPage}
                totalPages={pagination.pages}
                onPageChange={handlePageChange}
                disabled={isFetching}
                summary={`Showing ${pagination.startIndex}–${pagination.endIndex} of ${pagination.total} parks`}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}

import React, { memo, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Star } from '@components/icons';
import OptimizedImage from '../common/OptimizedImage';
import PhotoCard from '../common/PhotoCard';
import { PARK_CARD_SIZES } from './parkCardSizes';
import { useParkRatings } from '../../hooks/useParkRatings';
import { htmlToPlainText } from '../../utils/htmlUtils';
import { parkToSlug } from '../../utils/parkSlug';
import { stateListLabel } from '../../utils/stateNames';
import { getParkSearchSession, saveParkSearchSession } from '../../lib/parkSearchSession';
import { logParkCardClick } from '../../utils/analytics';
import { parkDetailHref, rememberReturnPath } from '@/lib/returnNavigation';

const DEFAULT_PARK_IMAGE = '/og-image-trailverse.jpg';

/**
 * NPS returns an empty `designation` for ~35 sites (Alcatraz Island, Lincoln
 * Memorial, Presidio of San Francisco, ...). Fall back to a generic label so the
 * badge never renders as an empty pill.
 */
export function getParkDesignationLabel(park) {
  return String(park?.designation || '').trim() || 'NPS Site';
}

function getParkCardSubtitle(park) {
  if (park.matchReason) return park.matchReason;
  const description = htmlToPlainText(park.description || '').trim();
  if (description) return description.slice(0, 160);
  return park.designation || '';
}

/** An average of one or two reviews says little, so it waits for a third. */
const enoughReviews = (rating) => rating?.totalReviews >= 3;

function Rating({ rating }) {
  if (!enoughReviews(rating)) return null;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Star className="h-4 w-4" weight="fill" style={{ color: 'var(--icon-warning)' }} aria-hidden="true" />
      {rating.averageRating.toFixed(1)} ({rating.totalReviews})
    </span>
  );
}

const ExploreListCard = ({ park, rating, detailHref, onNavigate }) => (
  <Link href={detailHref} onClick={onNavigate} className="browse-row group">
    <div className="tv-pic">
      <Image src={park.images?.[0]?.url || DEFAULT_PARK_IMAGE} alt={park.fullName} fill sizes="240px" />
    </div>
    <div className="min-w-0">
      <h3 className="tv-h3">
        {park.fullName} <span className="tv-soft">{stateListLabel(park.states)}</span>
      </h3>
      <p className="mt-1.5 line-clamp-2 text-[0.9375rem] leading-normal" style={{ color: 'var(--text-tertiary)' }}>
        {getParkCardSubtitle(park)}
      </p>
      <p className="mt-2 text-sm" style={{ color: 'var(--text-tertiary)' }}>
        <Rating rating={rating} />
      </p>
    </div>
  </Link>
);

const ParkCard = memo(({
  park,
  showReviews = true,
  viewMode,
  rating: ratingProp,
  index = 0,
  analyticsSurface = null,
  intentSlug = null,
  fromPath = null,
}) => {
  const { data: parkRatings } = useParkRatings();
  const parkRating = ratingProp ?? parkRatings?.[park.parkCode];
  // Clean URL in the HTML (one address per park for crawlers); the caller page
  // is remembered on click for the park page's back link.
  const detailHref = parkDetailHref(parkToSlug(park.fullName));
  const rememberReturn = useCallback(() => {
    rememberReturnPath(detailHref, fromPath);
  }, [detailHref, fromPath]);

  const handleNavigate = useCallback(() => {
    rememberReturn();
    if (analyticsSurface) {
      logParkCardClick({
        parkCode: park.parkCode,
        parkName: park.fullName,
        surface: analyticsSurface,
        position: index + 1,
        intentSlug,
      });
      return;
    }
    const session = getParkSearchSession();
    if (!session?.searchTerm) return;
    saveParkSearchSession({
      ...session,
      clickedParkCode: park.parkCode,
    });
    logParkCardClick({
      searchTerm: session.searchTerm,
      searchId: session.searchId,
      parkCode: park.parkCode,
      parkName: park.fullName,
      surface: session.surface || 'explore',
      position: index + 1,
    });
  }, [park, index, analyticsSurface, intentSlug, rememberReturn]);

  if (viewMode === 'list') {
    return (
      <ExploreListCard
        park={park}
        rating={parkRating}
        detailHref={detailHref}
        onNavigate={handleNavigate}
      />
    );
  }

  const isGrid = viewMode === 'grid';

  return (
    <Link href={detailHref} onClick={isGrid ? handleNavigate : rememberReturn} className="block min-w-0">
      <PhotoCard
        title={park.fullName}
        soft={stateListLabel(park.states)}
        text={isGrid ? getParkCardSubtitle(park) : htmlToPlainText(park.description)}
        meta={isGrid || showReviews ? enoughReviews(parkRating) && <Rating rating={parkRating} /> : null}
        {...(isGrid
          ? {
              src: park.images?.[0]?.url || DEFAULT_PARK_IMAGE,
              alt: park.fullName,
              sizes: PARK_CARD_SIZES,
              priority: index < 6,
            }
          : {
              // Long lists on state and topic pages use the original NPS file, not the image optimizer.
              media: <OptimizedImage src={park.images?.[0]?.url} alt={park.fullName} className="h-full w-full" />,
              tag: getParkDesignationLabel(park),
            })}
      />
    </Link>
  );
});

ParkCard.displayName = 'ParkCard';

export default ParkCard;

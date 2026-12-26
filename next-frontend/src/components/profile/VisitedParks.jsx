import React, { useMemo } from 'react';
import Link from 'next/link';
import PhotoCard from '../common/PhotoCard';
import { Calendar, CheckCircle, Star, Trash2 } from '@components/icons';
import { ProfileEmpty } from './ProfilePanel';
import { useAllParksLite } from '../../hooks/useParks';
import { parkToSlug } from '../../utils/parkSlug';
import { useParkRatings } from '../../hooks/useParkRatings';

const VisitedParks = ({ visitedParks, onRemove }) => {
  const { data: allParksData } = useAllParksLite(false);
  const parksData = allParksData?.data;
  const { data: parkRatings } = useParkRatings();

  // Map parkCode → NPS park data for enrichment
  const parkDataMap = useMemo(() => {
    if (!parksData) return {};
    return parksData.reduce((map, park) => {
      map[park.parkCode] = park;
      return map;
    }, {});
  }, [parksData]);

  const handleRemove = async (parkCode) => {
    if (window.confirm('Remove this park from your visited list?')) {
      try {
        await onRemove(parkCode);
      } catch (err) {
        console.error('Failed to remove visited park:', err);
      }
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'Unknown date';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  if (!visitedParks || visitedParks.length === 0) {
    return <ProfileEmpty icon={CheckCircle} iconColor="var(--icon-success)" title="No visited parks yet">Mark parks as visited from the park details page to see them here</ProfileEmpty>;
  }

  return (
    <div className="profile-cards">
      {visitedParks.map(park => {
        const npsData = parkDataMap[park.parkCode];
        const rating = parkRatings?.[park.parkCode];

        return (
          <article key={park.parkCode} className="relative min-w-0">
            <Link href={`/parks/${parkToSlug(npsData?.fullName) || park.parkCode}`} className="block">
              <PhotoCard
                as="h4"
                src={park.imageUrl}
                alt={park.parkName}
                title={npsData?.fullName || park.parkName}
                text={park.notes}
                meta={(
                  <>
                    <span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />Visited {formatDate(park.visitDate)}</span>
                    {rating?.totalReviews >= 3 ? (
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-4 w-4" weight="fill" style={{ color: 'var(--icon-travel)' }} />
                        {rating.averageRating.toFixed(1)} ({rating.totalReviews})
                      </span>
                    ) : (
                      <span>No reviews</span>
                    )}
                  </>
                )}
              />
            </Link>
            <button type="button" onClick={() => handleRemove(park.parkCode)} aria-label="Remove from visited parks" className="profile-card__remove">
              <Trash2 className="h-5 w-5" />
            </button>
          </article>
        );
      })}
    </div>
  );
};

export default VisitedParks;

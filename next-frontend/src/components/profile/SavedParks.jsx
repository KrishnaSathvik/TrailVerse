import React, { useMemo } from 'react';
import Link from 'next/link';
import PhotoCard from '../common/PhotoCard';
import { Heart } from '@components/icons';
import { ProfileEmpty } from './ProfilePanel';
import { useAllParksLite } from '../../hooks/useParks';
import { parkToSlug } from '../../utils/parkSlug';
import { htmlToPlainText } from '../../utils/htmlUtils';

const SavedParks = ({ savedParks, onRemove }) => {
  const { data: allParksData } = useAllParksLite(false);
  const parksData = allParksData?.data;

  // Map parkCode → NPS park data for enrichment
  const parkDataMap = useMemo(() => {
    if (!parksData) return {};
    return parksData.reduce((map, park) => {
      map[park.parkCode] = park;
      return map;
    }, {});
  }, [parksData]);

  const handleRemove = async (parkCode) => {
    if (window.confirm('Remove this park from your saved list?')) {
      try {
        await onRemove(parkCode);
      } catch (err) {
        console.error('Failed to remove park:', err);
      }
    }
  };

  if (!savedParks || savedParks.length === 0) {
    return <ProfileEmpty title="No saved parks yet">Save parks from the Explore page to see them here</ProfileEmpty>;
  }

  return (
    <div className="profile-cards">
      {savedParks.map(park => {
        const npsData = parkDataMap[park.parkCode];

        return (
          <article key={park.parkCode} className="relative min-w-0">
            <Link href={`/parks/${parkToSlug(npsData?.fullName) || park.parkCode}`} className="block">
              <PhotoCard
                as="h4"
                src={park.imageUrl}
                alt={park.parkName}
                title={npsData?.fullName || park.parkName}
                soft={npsData?.states?.replace(/,\s*/g, ', ')}
                text={npsData?.description ? htmlToPlainText(npsData.description) : null}
                meta={<span>Saved {new Date(park.createdAt).toLocaleDateString()}</span>}
              />
            </Link>
            <button type="button" onClick={() => handleRemove(park.parkCode)} aria-label="Remove from favorites" className="profile-card__remove">
              <Heart className="h-5 w-5" weight="fill" />
            </button>
          </article>
        );
      })}
    </div>
  );
};

export default SavedParks;

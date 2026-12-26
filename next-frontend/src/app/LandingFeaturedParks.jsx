'use client';

import Link from 'next/link';
import PhotoCard from '@/components/common/PhotoCard';
import { logCtaClick } from '@/utils/analytics';
import { parkToSlug } from '@/utils/parkSlug';
import { stateListLabel } from '@/utils/stateNames';
import { LANDING_RETURN_PATH, parkDetailHref } from '@/lib/returnNavigation';

export default function LandingFeaturedParks({ parks }) {
  return (
    <div className="tv-grid tv-grid--3 landing-parks">
      {parks.map((park, index) => {
        const parkSlug = parkToSlug(park.fullName);
        // Clean URL in the HTML; ?from=/ only matched the park page's default
        // back link. Analytics keeps the old destination string.
        const parkUrl = parkDetailHref(parkSlug);
        const analyticsDestination = parkDetailHref(parkSlug, LANDING_RETURN_PATH);

        return (
          <Link
            key={park.parkCode}
            href={parkUrl}
            className="block"
            onClick={() => logCtaClick({
              ctaId: 'landing_featured_park',
              label: park.fullName,
              surface: 'landing_featured',
              destination: analyticsDestination,
              parkCode: park.parkCode,
            })}
          >
            <PhotoCard
              src={park.image || park.images?.[0]?.url}
              alt={park.imageAlt || ''}
              title={park.fullName}
              soft={stateListLabel(park.states)}
              tag={park.badge}
              tagIcon="Sparkles"
              sizes="(max-width: 1000px) 50vw, 33vw"
              priority={index < 2}
            />
          </Link>
        );
      })}
    </div>
  );
}

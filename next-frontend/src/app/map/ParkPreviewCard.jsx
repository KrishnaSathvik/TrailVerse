'use client';

import { MapPin, Star } from '@components/icons';
import { htmlToPlainText } from '@/utils/htmlUtils';
import MapPreviewCard from './MapPreviewCard';

export default function ParkPreviewCard({ park, rating, onClose, onViewDetails, onCompare, compact = false, className }) {
  if (!park) return null;

  const description = park.description ? htmlToPlainText(park.description).slice(0, 220) : '';

  return (
    <MapPreviewCard
      compact={compact}
      className={className}
      image={park.images?.[0]}
      title={park.fullName}
      icon={MapPin}
      iconColor="var(--icon-nature)"
      subtitle={[park.states, park.designation].filter(Boolean).join(' · ')}
      facts={[
        rating?.totalReviews > 0 && (
          <>
            <Star className="h-4 w-4" weight="fill" style={{ color: 'var(--icon-travel)' }} />
            {rating.averageRating.toFixed(1)} ({rating.totalReviews} {rating.totalReviews === 1 ? 'review' : 'reviews'})
          </>
        ),
      ]}
      text={description || 'Explore this park to learn more about trails, experiences, and planning details.'}
      action={{ label: compact ? 'View Details' : 'View Park Details', onClick: () => onViewDetails(park.parkCode) }}
      secondary={onCompare && { label: compact ? 'Compare' : 'Compare Park', onClick: () => onCompare(park.parkCode) }}
      onClose={onClose}
      closeLabel="Close park card"
    />
  );
}

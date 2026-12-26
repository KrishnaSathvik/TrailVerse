'use client';

import { htmlToPlainText } from '@/utils/htmlUtils';
import { MapPinCheck } from '@components/icons';
import MapPreviewCard from './MapPreviewCard';

function mergePlace(mapPin, details) {
  if (!details) return mapPin;
  return {
    ...details,
    parkName: mapPin?.parkName || details.parkName,
    tags: mapPin?.tags?.length ? mapPin.tags : details.tags,
  };
}

export default function PlacePreviewCard({
  place,
  placeDetails = null,
  onClose,
  onViewPark,
  compact = false,
  className,
}) {
  if (!place) return null;

  const p = mergePlace(place, placeDetails);
  const description = htmlToPlainText(p.listingDescription || p.bodyText || '')?.trim();

  return (
    <MapPreviewCard
      compact={compact}
      className={className}
      image={p.images?.[0]}
      title={p.title}
      icon={MapPinCheck}
      iconColor="var(--map-pin-place)"
      subtitle={compact ? p.parkName : `What to See · ${p.parkName}`}
      text={description || 'Scenic stops, overlooks, and landmarks from the park What to See guide.'}
      tags={Array.isArray(p.tags) ? p.tags.slice(0, 4) : []}
      action={{ label: compact ? 'What to See' : 'View on Park Page', onClick: () => onViewPark(place) }}
      onClose={onClose}
      closeLabel="Close place card"
    />
  );
}

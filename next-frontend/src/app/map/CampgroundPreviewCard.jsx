'use client';

import { htmlToPlainText } from '@/utils/htmlUtils';
import { DollarSign, Tent } from '@components/icons';
import MapPreviewCard from './MapPreviewCard';

function mergeCampground(mapPin, details) {
  if (!details) return mapPin;
  return {
    ...details,
    parkName: mapPin?.parkName || details.parkName,
    reservationUrl: mapPin?.reservationUrl || details.reservationUrl,
  };
}

export default function CampgroundPreviewCard({
  campground,
  campgroundDetails = null,
  onClose,
  onViewPark,
  compact = false,
  className,
}) {
  if (!campground) return null;

  const cg = mergeCampground(campground, campgroundDetails);
  const description = cg.description ? htmlToPlainText(cg.description) : '';
  const nightlyFee = cg.fees?.[0]?.cost;
  const totalSites = cg.campsites?.totalSites;

  return (
    <MapPreviewCard
      compact={compact}
      className={className}
      image={cg.images?.[0]}
      title={cg.name}
      icon={Tent}
      iconColor="var(--icon-stop-camp)"
      subtitle={compact ? cg.parkName : `Campground · ${cg.parkName}`}
      facts={compact ? [] : [
        totalSites && <><Tent className="h-4 w-4" style={{ color: 'var(--icon-stop-camp)' }} aria-hidden="true" /><strong>{totalSites}</strong> sites</>,
        nightlyFee && <><DollarSign className="h-4 w-4" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" /><strong>${nightlyFee}</strong>/night</>,
      ]}
      text={description || 'View campsite details, fees, and reservation info on the park camping tab.'}
      action={{ label: compact ? 'Park Camping Info' : 'View Camping on Park Page', onClick: () => onViewPark(campground) }}
      secondary={cg.reservationUrl && { label: compact ? 'Reserve' : 'Reserve on Recreation.gov', href: cg.reservationUrl }}
      onClose={onClose}
      closeLabel="Close campground card"
    />
  );
}

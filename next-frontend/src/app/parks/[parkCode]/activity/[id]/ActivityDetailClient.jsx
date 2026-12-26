'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Accessibility, ArrowLeft, Calendar, Clock, Dog, ExternalLink, MapPin, Mountain, Tag
} from '@components/icons';
import Header from '@/components/common/Header';
import OptimizedImage from '@/components/common/OptimizedImage';
import ShareButtons from '@/components/common/ShareButtons';
import { processHtmlContent } from '@/utils/htmlUtils';
import { logEvent } from '@/utils/analytics';

const FACT_LABELS = [
  'duration:', 'difficulty:', 'length:', 'distance:', 'trail type:', 'terrain:', 'trailhead location:', 'another trailhead',
];

/** NPS long text → paragraphs, with the "Length: 2 miles" style lines collected into a list. */
function splitDescription(html) {
  const lines = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const isFact = (line) => FACT_LABELS.some((label) => line.toLowerCase().includes(label));
  return { paragraphs: lines.filter((line) => !isFact(line)), facts: lines.filter(isFact) };
}

const ActivityDetailClient = ({ activity, parkCode, activityId }) => {
  const router = useRouter();
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
      return;
    }

    router.replace(`/parks/${parkCode}?tab=activities`);
  };

  useEffect(() => {
    logEvent('Activity', 'view', activity.title || activityId);
  }, [activity.title, activityId]);

  const activityImages = activity.images || [];
  const hasImages = activityImages.length > 0;
  const shareUrl = typeof window !== 'undefined' ? window.location.href : `https://www.nationalparksexplorerusa.com/parks/${parkCode}/activity/${activityId}`;

  // processHtmlContent sanitizes NPS API HTML content
  const renderSanitizedHtml = (html) => ({
    __html: processHtmlContent(html)
  });

  const petsText = activity.petsDescription
    || (activity.arePetsPermitted === 'true' ? 'Permitted'
      : activity.arePetsPermittedWithRestrictions === 'true' ? 'Permitted with Restrictions'
        : 'Not Permitted');
  const details = [
    activity.duration && ['Duration', activity.duration, Clock, '--icon-travel'],
    activity.activities?.length > 0 
      && ['Activity Type', activity.activities.map((item) => item.name).join(', '), Mountain, '--icon-nature'],
    (activity.arePetsPermitted || activity.arePetsPermittedWithRestrictions || activity.petsDescription)
      && ['Pets', petsText, Dog, '--icon-discovery'],
    activity.isReservationRequired
      && ['Reservation', activity.isReservationRequired === 'true' ? 'Required' : 'Not Required', Calendar, '--icon-event'],
    activity.doFeesApply
      && ['Fees', activity.doFeesApply === 'true' ? 'Fees Apply' : 'No Fees', Tag, '--icon-stop-camp'],
    activity.seasonDescription && ['Best Season', activity.seasonDescription, Calendar, '--icon-event'],
  ].filter(Boolean);
  const description = activity.longDescription ? splitDescription(activity.longDescription) : null;

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />

      <div className="public-shell pb-12">
        <button type="button" onClick={handleBack} className="park-back">
          <ArrowLeft className="h-[18px] w-[18px]" />
          Go Back
        </button>

        <div className="park-title">
          <div className="min-w-0">
            <h1 className="tv-h1 tv-h1--text">{activity.title}</h1>
            {(activity.location || activity.parkCode) && (
              <p className="tv-lead mt-3 flex items-start gap-2">
                <MapPin className="mt-1 h-5 w-5" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
                <span className="min-w-0">{[activity.location, activity.parkCode].filter(Boolean).join(' · ')}</span>
              </p>
            )}
          </div>
          <div className="park-actions">
            <ShareButtons
              url={shareUrl}
              title={activity.title}
              description={activity.shortDescription || activity.description}
              image={activity.images?.[0]?.url}
              type="park"
              showPrint={false}
            />
          </div>
        </div>

        <div className="tv-pic park-photo">
          <OptimizedImage
            src={hasImages ? activityImages[selectedImageIndex]?.url : '/background1.png'}
            alt={activity.title}
            className="h-full w-full object-cover"
          />
        </div>

        <div className="tv-duo pt-10 lg:pt-14">
          <div className="tv-rail tv-rail--sticky mb-12 lg:mb-0">
            <h2 className="park-sub">Activity Details</h2>
            <dl className="park-rows park-rows--tight">
              {details.map(([label, value, Icon, color]) => (
                <div key={label}>
                  <dt className="park-small park-icontext">
                    <Icon className="h-4 w-4" style={{ color: `var(${color})` }} aria-hidden="true" />
                    {label}
                  </dt>
                  <dd className="font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="min-w-0 space-y-12">
            {activity.shortDescription && (
              <section>
                <h2 className="park-sub">About This Activity</h2>
                <div
                  className="park-text"
                  dangerouslySetInnerHTML={renderSanitizedHtml(activity.shortDescription)}
                />
              </section>
            )}

            {description && (
              <section>
                <h2 className="park-sub">Detailed Description</h2>
                {description.paragraphs.map((paragraph, index) => (
                  <p key={index} className="park-text">{paragraph}</p>
                ))}
                {description.facts.length > 0 && (
                  <ul className="park-text list-disc space-y-2 pl-5">
                    {description.facts.map((fact, index) => <li key={index}>{fact}</li>)}
                  </ul>
                )}
              </section>
            )}

            {activity.accessibilityInformation && (
              <section>
                <h2 className="park-sub">Accessibility Information</h2>
                <div className="flex items-start gap-3">
                  <Accessibility
                    className="mt-1 h-5 w-5"
                    style={{ color: 'var(--icon-stop-visitor)' }}
                    aria-hidden="true"
                  />
                  <div
                    className="park-text min-w-0"
                    dangerouslySetInnerHTML={renderSanitizedHtml(activity.accessibilityInformation)}
                  />
                </div>
              </section>
            )}

            {activity.latitude && activity.longitude && (
              <section>
                <h2 className="park-sub">Location</h2>
                <p className="park-text flex items-start gap-2">
                  <MapPin className="mt-1 h-5 w-5" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
                  <span className="min-w-0">{activity.latitude}°N, {activity.longitude}°W</span>
                </p>
                <a
                  href={`https://www.google.com/maps?q=${activity.latitude},${activity.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tv-btn tv-btn--sm mt-4"
                >
                  Get Directions
                  <ExternalLink className="h-4 w-4" />
                </a>
              </section>
            )}

            {activity.tags?.length > 0 && (
              <section>
                <h2 className="park-sub">Tags</h2>
                <div className="park-facts mt-0">
                  {activity.tags.map((tag, index) => (
                    <span key={index} className="park-icontext">
                      <Tag className="h-4 w-4" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
                      {tag}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {activity.url && (
              <section>
                <h2 className="park-sub">Official Information</h2>
                <a href={activity.url} target="_blank" rel="noopener noreferrer" className="tv-more">
                  View on Official NPS Website
                  <ExternalLink className="h-4 w-4" />
                </a>
              </section>
            )}

            {hasImages && (
              <section>
                <h2 className="park-sub">Gallery</h2>
                <div className="park-gallery">
                  {activityImages.map((image, index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => setSelectedImageIndex(index)}
                      aria-pressed={selectedImageIndex === index}
                      className="tv-pic"
                    >
                      <OptimizedImage
                        src={image.url}
                        alt={image.altText || `${activity.title} - Image ${index + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ActivityDetailClient;

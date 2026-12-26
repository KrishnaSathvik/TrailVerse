import React, { memo, useCallback, useMemo } from 'react';
import { Clock, ExternalLink, Landmark, MapPinCheck } from '@components/icons';
import { captureEventLink } from '@/utils/analytics';
import { htmlToPlainText } from '../../utils/htmlUtils';
import ExpandableDescription from '../discover/ExpandableDescription';
import EventSaveButton from './EventSaveButton';

const EventCard = memo(({ event, categories, onSaveEvent, onUnsaveEvent, isSaved = false }) => {
  const category = useMemo(() => categories?.find(c => c.id === event.category), [categories, event.category]);
  const canSave = Boolean(onSaveEvent || onUnsaveEvent);
  const eventDate = useMemo(() => {
    const match = (event.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const [, year, month, day] = match;
      return new Date(Number(year), Number(month) - 1, Number(day));
    }
    return new Date(event.date);
  }, [event.date]);

  const handleSaveToggle = useCallback(() => {
    if (isSaved) {
      onUnsaveEvent?.(event.id);
    } else {
      onSaveEvent?.(event);
    }
  }, [isSaved, event, onSaveEvent, onUnsaveEvent]);

  return (
    <article className="event-card tv-panel">
      <div className="mb-4 flex min-h-11 items-center justify-between gap-4">
        <p className="event-date">
          {eventDate.toLocaleDateString('en-US', { month: 'short' })} {eventDate.getDate()}
        </p>
        {canSave && <EventSaveButton isSaved={isSaved} onToggle={handleSaveToggle} />}
      </div>

      <h3 className="tv-h3">{event.title}</h3>
      <p className="event-fact mt-1.5 text-[0.9375rem]" style={{ color: 'var(--text-secondary)' }}>
        <Landmark size={18} weight="fill" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
        {event.parkName}
      </p>
      <p className="browse-note mt-1">
        {[category?.label, event.dateLabel].filter(Boolean).join(' · ')}
      </p>

      <div className="mt-4">
        <ExpandableDescription
          text={htmlToPlainText(event.description)}
          collapsedLines={3}
          className="text-[0.9375rem] leading-relaxed whitespace-pre-line"
        />
      </div>

      <div className="mt-auto pt-5">
        {event.time && (
          <p className="browse-note event-fact">
            <Clock size={18} weight="fill" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />
            {event.time}
          </p>
        )}
        {event.location && (
          <p className="browse-note event-fact mt-1.5">
            <MapPinCheck size={18} weight="fill" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
            {event.location}
          </p>
        )}
        <a
          href={event.detailsUrl || `https://www.nps.gov/planyourvisit/event-details.htm?id=${event.id}`}
          onClick={() => captureEventLink(event.detailsUrl, event.id)}
          target="_blank"
          rel="noopener noreferrer"
          className="tv-btn tv-btn--sm mt-4"
        >
          View Event Details
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
    </article>
  );
});

EventCard.displayName = 'EventCard';

export default EventCard;

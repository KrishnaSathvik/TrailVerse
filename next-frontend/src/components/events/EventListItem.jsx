import React, { memo, useCallback, useMemo } from 'react';
import { ArrowRight, Clock, Landmark, MapPinCheck } from '@components/icons';
import { captureEventLink } from '@/utils/analytics';
import EventSaveButton from './EventSaveButton';

const EventListItem = memo(({ event, categories, onSaveEvent, onUnsaveEvent, isSaved = false }) => {
  const category = useMemo(() => categories.find(c => c.id === event.category), [categories, event.category]);
  const eventDate = useMemo(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(event.date || '');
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
    <article className="event-row">
      <p className="event-date">
        {eventDate.toLocaleDateString('en-US', { month: 'short' })} {eventDate.getDate()}
      </p>

      <div className="min-w-0">
        <h3 className="tv-h3">{event.title}</h3>
        <p className="event-fact mt-1.5 text-[0.9375rem]" style={{ color: 'var(--text-secondary)' }}>
          <Landmark size={18} weight="fill" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
          {event.parkName}
        </p>
        <p className="browse-note mt-1">
          {[category?.label, event.dateLabel].filter(Boolean).join(' · ')}
        </p>
        <p className="browse-note event-fact mt-3">
          <Clock size={18} weight="fill" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />
          {typeof event.time === 'string' ? event.time : 'Time not listed'}
        </p>
        {event.location && (
          <p className="browse-note event-fact mt-1.5">
            <MapPinCheck size={18} weight="fill" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
            {event.location}
          </p>
        )}
      </div>

      <div className="event-row__actions">
        <a
          onClick={() => captureEventLink(event.detailsUrl, event.id)}
          href={event.detailsUrl || (event.id ?
            `https://www.nps.gov/planyourvisit/event-details.htm?id=${event.id}` :
            `https://www.nps.gov/${event.parkCode}/planyourvisit/events.htm`
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="tv-more whitespace-nowrap"
          title={event.id ? `View ${event.title}` : `View events at ${event.parkName}`}
        >
          View Event
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </a>
        <EventSaveButton isSaved={isSaved} onToggle={handleSaveToggle} />
      </div>
    </article>
  );
});

EventListItem.displayName = 'EventListItem';

export default EventListItem;

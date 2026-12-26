import React, { useMemo, useState } from 'react';
import { Calendar, CalendarDays, Clock, Heart, MapPin } from '@components/icons';
import Spinner from '../common/Spinner';
import { ProfileEmpty } from './ProfilePanel';

const SavedEvents = ({ savedEvents, loading, onRemove, onClearAll }) => {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredEvents = useMemo(() => {
    if (!searchTerm.trim()) {
      return savedEvents;
    }

    return savedEvents.filter(event =>
        event.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        event.parkName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        event.description.toLowerCase().includes(searchTerm.toLowerCase())
      );
  }, [savedEvents, searchTerm]);

  const handleRemoveEvent = (eventId) => {
    onRemove(eventId);
  };

  const handleClearAll = () => {
    if (window.confirm('Are you sure you want to remove all saved events?')) {
      onClearAll();
    }
  };

  const getEventCategory = (event) => {
    const title = (event.title || '').toLowerCase();
    const description = (event.description || '').toLowerCase();
    const text = `${title} ${description}`;
    
    if (text.includes('ranger') || text.includes('ranger program') || text.includes('ranger talk')) return 'Ranger Programs';
    if (text.includes('workshop') || text.includes('class') || text.includes('photography') || text.includes('field class')) return 'Workshops';
    if (text.includes('festival') || text.includes('celebration') || text.includes('special event')) return 'Festivals';
    if (text.includes('tour') || text.includes('guided') || text.includes('walk') || text.includes('hike')) return 'Guided Tours';
    if (text.includes('volunteer') || text.includes('cleanup') || text.includes('stewardship')) return 'Volunteer';
    if (text.includes('lecture') || text.includes('talk') || text.includes('presentation') || text.includes('program')) return 'Lectures';
    if (text.includes('cultural') || text.includes('heritage') || text.includes('history') || text.includes('historic')) return 'Cultural';
    if (text.includes('family') || text.includes('kids') || text.includes('children')) return 'Family Programs';
    return 'Special Events';
  };

  if (loading) {
    return <p className="profile-wait"><Spinner size={24} />Loading saved events...</p>;
  }

  if (savedEvents.length === 0) {
    return <ProfileEmpty icon={CalendarDays} iconColor="var(--icon-event)" title="No saved events yet">Save events from the Events page to see them here</ProfileEmpty>;
  }

  return (
    <div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search saved events..."
          aria-label="Search saved events"
          className="acct-field sm:max-w-md"
        />
        <button type="button" onClick={handleClearAll} className="tv-btn">Clear all</button>
      </div>

      <div className="profile-rows profile-rows--wide">
        {filteredEvents.map(event => {
          const eventDate = new Date(event.date);

          return (
            <article key={event.id} className="profile-event">
              <p className="profile-event__date">
                {eventDate.toLocaleDateString('en-US', { month: 'short' })}
                <strong>{eventDate.getDate()}</strong>
              </p>
              <div className="min-w-0">
                <h3 className="tv-h3">{event.title}</h3>
                <p className="profile-meta">
                  <span><MapPin className="h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />{event.parkName}</span>
                  <span><Clock className="h-4 w-4" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />{typeof event.time === 'string' ? event.time : 'Time not listed'}</span>
                  {event.price && <span>{event.price}</span>}
                  <span>{getEventCategory(event)}</span>
                </p>
                <a
                  href={event.id ?
                    `https://www.nps.gov/planyourvisit/event-details.htm?id=${event.id}` :
                    `https://www.nps.gov/${event.parkCode}/planyourvisit/events.htm`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tv-more"
                  title={event.id ? `View ${event.title}` : `View events at ${event.parkName}`}
                >
                  View Event
                </a>
              </div>
              <button
                type="button"
                onClick={() => handleRemoveEvent(event.id)}
                className="profile-icon" style={{ color: 'var(--error)' }}
                title="Remove from saved events"
                aria-label="Remove from saved events"
              >
                <Heart className="h-5 w-5" weight="fill" />
              </button>
            </article>
          );
        })}
      </div>

      {filteredEvents.length === 0 && searchTerm && (
        <p className="profile-wait"><Calendar className="h-5 w-5" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />No events found matching &quot;{searchTerm}&quot;</p>
      )}
    </div>
  );
};

export default SavedEvents;

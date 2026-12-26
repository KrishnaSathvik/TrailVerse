'use client';

import React, { useState, useMemo, useRef } from 'react';
import { AlertCircle, ChevronDown, Filter, X, CalendarDays, Grid } from '@components/icons';
import PageTop from '@/components/common/PageTop';
import BrowsePager from '@/components/explore/BrowsePager';
import BrowseSearch from '@/components/explore/BrowseSearch';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import { useAuth } from '@/context/AuthContext';
import { useEvents, useEventSummary } from '@/hooks/useEvents';
import { useAllParksLite } from '@/hooks/useParks';
import { useSavedEvents } from '@/hooks/useSavedEvents';
import EventCard from '@/components/events/EventCard';
import EventListItem from '@/components/events/EventListItem';
import { logEvent } from '@/utils/analytics';
import STATE_NAMES from '@/utils/stateNames';

const EventsPage = ({ initialData }) => {
  const formatLocalDate = (date) => (
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  );

  const parseLocalDate = (dateString) => {
    if (!dateString) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
    if (match) {
      const [, year, month, day] = match;
      return new Date(Number(year), Number(month) - 1, Number(day));
    }

    const parsed = new Date(dateString);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }

    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  };

  const { isAuthenticated } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState('grid');
  const [showFilters, setShowFilters] = useState(false);
  const categoryButtonRef = useRef(null);
  const [selectedMonthOffset, setSelectedMonthOffset] = useState(0);

  const [filters, setFilters] = useState({
    categories: [],
  });
  const monthOptions = useMemo(() => (
    Array.from({ length: 12 }, (_, offset) => {
      const baseDate = new Date();
      const monthDate = new Date(baseDate.getFullYear(), baseDate.getMonth() + offset, 1);
      const monthStart = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
      const monthEnd = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);

      return {
        offset,
        label: monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        dateStart: formatLocalDate(monthStart),
        dateEnd: formatLocalDate(monthEnd),
      };
    })
  ), []);
  const selectedMonth = monthOptions[selectedMonthOffset] || monthOptions[0];
  const matchesInitialMonth = Boolean(
    initialData
    && selectedMonth?.dateStart === initialData.dateStart
    && selectedMonth?.dateEnd === initialData.dateEnd
  );
  const eventQueryOptions = useMemo(() => {
    return {
      upcoming: 'true',
      dateStart: selectedMonth?.dateStart || null,
      dateEnd: selectedMonth?.dateEnd || null,
      limit: 150,
      ...(matchesInitialMonth
        ? {
            initialEvents: initialData.events,
            skipInitialFetch: true,
          }
        : {}),
    };
  }, [selectedMonth, matchesInitialMonth, initialData]);
  const { data: eventsData, isLoading, error } = useEvents(eventQueryOptions);
  const { data: futureSummary } = useEventSummary({
    upcoming: 'true',
    ...(matchesInitialMonth
      ? {
          initialSummary: initialData.summary,
          skipInitialFetch: true,
        }
      : {}),
  });
  const { data: allParksData } = useAllParksLite(false);
  const allParks = allParksData?.data || [];
  const { saveEvent: rawSaveEvent, unsaveEvent: rawUnsaveEvent, isEventSaved } = useSavedEvents();
  const saveEvent = (event) => { logEvent('Event', 'save', event.title || event.id); rawSaveEvent(event); };
  const unsaveEvent = (eventId) => { logEvent('Event', 'unsave', eventId); rawUnsaveEvent(eventId); };

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [eventsPerPage] = useState(12);

  // Event categories based on NPS event types
  const categories = [
    { id: 'ranger-programs', label: 'Ranger Programs' },
    { id: 'workshops', label: 'Workshops' },
    { id: 'festivals', label: 'Festivals' },
    { id: 'guided-tours', label: 'Guided Tours' },
    { id: 'volunteer', label: 'Volunteer' },
    { id: 'family-programs', label: 'Family Programs' },
    { id: 'special-events', label: 'Special Events' },
    { id: 'lectures', label: 'Lectures' },
    { id: 'cultural', label: 'Cultural Events' }
  ];

  // Process and enhance NPS events data
  const events = useMemo(() => {
    if (!eventsData || eventsData.length === 0) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return eventsData.map((event, index) => {
      const getEventCategory = (event) => {
        const typesText = Array.isArray(event.types)
          ? event.types.map(type => String(type).toLowerCase()).join(' ')
          : '';
        const categoryText = String(event.category || '').toLowerCase();
        const title = (event.title || '').toLowerCase();
        const description = (event.description || '').toLowerCase();
        const text = `${categoryText} ${typesText} ${title} ${description}`;

        if (text.includes('ranger') || text.includes('ranger program') || text.includes('ranger talk')) return 'ranger-programs';
        if (text.includes('workshop') || text.includes('class') || text.includes('photography') || text.includes('field class')) return 'workshops';
        if (text.includes('festival') || text.includes('celebration') || text.includes('special event')) return 'festivals';
        if (text.includes('tour') || text.includes('guided') || text.includes('walk') || text.includes('hike')) return 'guided-tours';
        if (text.includes('volunteer') || text.includes('cleanup') || text.includes('stewardship')) return 'volunteer';
        if (text.includes('lecture') || text.includes('talk') || text.includes('presentation') || text.includes('program')) return 'lectures';
        if (text.includes('cultural') || text.includes('heritage') || text.includes('history') || text.includes('historic')) return 'cultural';
        if (text.includes('family') || text.includes('kids') || text.includes('children')) return 'family-programs';
        return 'special-events';
      };

      const parseEventDate = (dateString) => {
        return parseLocalDate(dateString);
      };
      const resolveDisplayDate = (rawEvent) => {
        const recurringDates = Array.isArray(rawEvent.dates)
          ? rawEvent.dates
              .map(parseEventDate)
              .filter(Boolean)
              .sort((a, b) => a - b)
          : [];
        const nextRecurringDate = recurringDates.find((date) => date >= today);

        if (nextRecurringDate) {
          return nextRecurringDate;
        }

        const directDate = parseEventDate(rawEvent.date);
        if (directDate && directDate >= today) {
          return directDate;
        }

        const startDate = parseEventDate(rawEvent.datestart);
        if (startDate && startDate >= today) {
          return startDate;
        }

        return directDate || startDate || parseEventDate(rawEvent.dateend);
      };

      const resolvedParkCode = event.parkCode || event.sitecode || '';
      const matchedPark = resolvedParkCode && allParks
        ? allParks.find(p => p.parkCode === resolvedParkCode)
        : null;
      const parkName = event.parkfullname || matchedPark?.fullName || (resolvedParkCode ? `${resolvedParkCode.toUpperCase()} National Park` : 'National Park');
      const eventDate = resolveDisplayDate(event);

      if (!eventDate) {
        return null;
      }

      // Helper function to strip HTML tags and clean up text
      const stripHtml = (html) => {
        if (!html) return 'No description available.';
        return html
          .replace(/<[^>]*>/g, '') // Remove HTML tags
          .replace(/&nbsp;/g, ' ') // Replace &nbsp; with spaces
          .replace(/&amp;/g, '&') // Replace &amp; with &
          .replace(/&lt;/g, '<') // Replace &lt; with <
          .replace(/&gt;/g, '>') // Replace &gt; with >
          .replace(/&quot;/g, '"') // Replace &quot; with "
          .replace(/\s+/g, ' ') // Replace multiple spaces with single space
          .trim(); // Remove leading/trailing whitespace
      };

      const baseId = event.id || `${resolvedParkCode}-${event.title?.replace(/\s+/g, '-').toLowerCase()}`;
      const eventDateKey = eventDate ? eventDate.toISOString().split('T')[0] : 'unknown-date';

      return {
        id: baseId,
        renderKey: `${baseId}-${resolvedParkCode || 'unknown-park'}-${eventDateKey}-${index}`,
        title: event.title || 'Untitled Event',
        description: stripHtml(event.description),
        parkCode: resolvedParkCode,
        parkName,
        states: matchedPark?.states ? matchedPark.states.split(',').map(s => s.trim()) : [],
        category: getEventCategory(event),
        date: eventDate
          ? `${eventDate.getFullYear()}-${String(eventDate.getMonth() + 1).padStart(2, '0')}-${String(eventDate.getDate()).padStart(2, '0')}`
          : null,
        eventid: event.id,
        time: (() => {
          if (typeof event.times === 'string') return event.times;
          if (Array.isArray(event.times) && event.times.length > 0) {
            // Handle array of time objects from NPS API
            const timeObj = event.times[0];
            if (timeObj.timestart && timeObj.timeend) {
              return `${timeObj.timestart} - ${timeObj.timeend}`;
            }
            if (timeObj.timestart) return timeObj.timestart;
          }
          if (typeof event.times === 'object' && event.times && !Array.isArray(event.times)) {
            // Handle single time object from NPS API
            if (event.times.timestart && event.times.timeend) {
              return `${event.times.timestart} - ${event.times.timeend}`;
            }
            if (event.times.timestart) return event.times.timestart;
          }
          return 'Time not listed';
        })(),
        location: event.location || '',
        difficulty: 'easy',
        price: event.feeinfo && event.feeinfo.trim() !== '' ? event.feeinfo : 'Free',
        isFree: Boolean(event.isfree) || !event.feeinfo || event.feeinfo.toLowerCase().includes('free'),
        contactInfo: event.contactname || event.contactemailaddress || event.contacttelephonenumber,
        ageRange: event.ageRange,
        accessibility: event.accessibility,
        detailsUrl: event.regresurl || (event.id ? `https://www.nps.gov/planyourvisit/event-details.htm?id=${event.id}` : null),
        dateLabel: event.isrecurring && event.dateend
          ? `${eventDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} • Recurring`
          : null,
      };
    }).filter(event => event && event.date).filter((event, index, list) => (
      list.findIndex((candidate) => (
        candidate.id === event.id &&
        candidate.date === event.date &&
        candidate.time === event.time &&
        candidate.parkCode === event.parkCode
      )) === index
    ));
  }, [eventsData, allParks]);

  // Filter and sort events by date
  const filteredEvents = useMemo(() => {
    const selectedMonthStart = selectedMonth?.dateStart ? parseLocalDate(selectedMonth.dateStart) : null;
    const selectedMonthEnd = selectedMonth?.dateEnd ? parseLocalDate(selectedMonth.dateEnd) : null;

    const filtered = events.filter(event => {
      const eventDate = parseLocalDate(event.date);

      if (!eventDate) {
        return false;
      }

      if (selectedMonthStart && selectedMonthEnd) {
        if (eventDate < selectedMonthStart || eventDate > selectedMonthEnd) {
          return false;
        }
      }

      if (searchTerm) {
        const search = searchTerm.toLowerCase();
        const searchableStates = event.states.join(' ').toLowerCase();
        const searchableStateNames = event.states
          .map(stateCode => STATE_NAMES[stateCode] || stateCode)
          .join(' ')
          .toLowerCase();
        if (!event.title.toLowerCase().includes(search) &&
            !event.description.toLowerCase().includes(search) &&
            !event.parkName.toLowerCase().includes(search) &&
            !searchableStates.includes(search) &&
            !searchableStateNames.includes(search)) {
          return false;
        }
      }

      if (filters.categories.length > 0 && !filters.categories.includes(event.category)) {
        return false;
      }

      return true;
    });

    // Sort events: ongoing events (start in past) sort as today, then ascending
    const now = new Date();
    return filtered.sort((a, b) => {
      const rawA = new Date(a.date);
      const rawB = new Date(b.date);
      const dateA = rawA < now ? now : rawA;
      const dateB = rawB < now ? now : rawB;

      if (dateA.getTime() !== dateB.getTime()) {
        return dateA - dateB;
      }

      return a.title.localeCompare(b.title);
    });
  }, [events, searchTerm, filters, selectedMonth]);

  // Pagination logic
  const totalPages = Math.ceil(filteredEvents.length / eventsPerPage);
  const startIndex = (currentPage - 1) * eventsPerPage;
  const endIndex = startIndex + eventsPerPage;
  const paginatedEvents = filteredEvents.slice(startIndex, endIndex);

  // Reset to first page when filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filters, selectedMonthOffset]);

  // Group events by month for calendar view
  const eventsByMonth = useMemo(() => {
    const grouped = {};
    filteredEvents.forEach(event => {
      const date = new Date(event.date);
      const key = `${date.getFullYear()}-${String(date.getMonth()).padStart(2, '0')}`;
      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push(event);
    });
    return grouped;
  }, [filteredEvents]);

  const toggleCategoryFilter = (categoryId) => {
    setFilters(prev => ({
      ...prev,
      categories: prev.categories.includes(categoryId)
        ? prev.categories.filter(c => c !== categoryId)
        : [...prev.categories, categoryId]
    }));
  };

  const clearAllFilters = () => {
    setFilters({
      categories: [],
    });
    setSearchTerm('');
    setSelectedMonthOffset(0);
    setCurrentPage(1); // Reset to first page
  };

  const activeFiltersCount =
    filters.categories.length;

  return (
    <div className="browse-page">
      <PageTop
        title="Live National Parks Events"
        soft="Events"
        description="Join ranger programs, workshops, festivals, and special events at national parks. Connect with nature and fellow adventurers."
      >
        <p className="browse-note mt-3 flex items-center gap-2">
          <CalendarDays className="h-4 w-4 shrink-0" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />
          <span>
            {(futureSummary.count || 0).toLocaleString()} upcoming events<span className="max-[420px]:hidden"> across the national parks</span>
          </span>
        </p>
      </PageTop>

      <div className="public-shell">
        <div role="search" aria-label="Find park events">
          <BrowseSearch
            type="search"
            label="Search events"
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Search events or parks"
          />
        </div>

        <div className="browse-layout event-layout">
          <aside className="browse-rail browse-fields event-filters tv-rail tv-rail--sticky" aria-label="Event filters">
            <div className="event-filters__select">
              <select
                aria-label="Event month"
                value={selectedMonthOffset}
                onChange={(event) => setSelectedMonthOffset(Number(event.target.value))}
              >
                {monthOptions.map(month => <option key={month.offset} value={month.offset}>{month.label}</option>)}
              </select>
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </div>

            {/* Below desktop width the categories open from this button; on desktop they stay in the rail */}
            <button
              ref={categoryButtonRef}
              type="button"
              aria-expanded={showFilters}
              aria-controls="event-category-filters"
              onClick={() => setShowFilters(value => !value)}
              className="tv-btn event-filters__toggle"
            >
              <Filter className="h-4 w-4 shrink-0" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />
              <span>Categories{activeFiltersCount > 0 && ` (${activeFiltersCount})`}</span>
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>

            <fieldset
              id="event-category-filters"
              data-open={showFilters}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setShowFilters(false);
                  categoryButtonRef.current?.focus();
                }
              }}
            >
              <legend>Event categories</legend>
              <p className="browse-note mb-2">Choose any that interest you. Results update automatically.</p>
              <div className="event-filters__options">
                {categories.map(category => (
                  <label key={category.id} className="browse-check">
                    <input
                      type="checkbox"
                      checked={filters.categories.includes(category.id)}
                      onChange={() => toggleCategoryFilter(category.id)}
                    />
                    {category.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </aside>

          <div className="event-results min-w-0">
            <div className="browse-toolbar">
              <div role="group" aria-label="Event view" className="browse-seg event-view">
                {[
                  { key: 'grid', label: 'Grid', Icon: Grid },
                  { key: 'calendar', label: 'Calendar', Icon: CalendarDays },
                ].map(({ key, label, Icon }) => (
                  <button key={key} type="button" aria-pressed={viewMode === key} onClick={() => setViewMode(key)}>
                    <Icon
                      className="h-4 w-4"
                      style={key === 'calendar' && viewMode !== key ? { color: 'var(--icon-event)' } : undefined}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {(activeFiltersCount > 0 || searchTerm || selectedMonthOffset !== 0) && (
                <div className="event-active flex flex-wrap items-center gap-2" role="group" aria-label="Active event filters">
                  {categories.filter(category => filters.categories.includes(category.id)).map(category => (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => toggleCategoryFilter(category.id)}
                      aria-label={`Remove ${category.label} filter`}
                      className="tv-chip"
                    >
                      {category.label}<X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ))}
                  {/* With no results, the message below has its own Clear Filters button */}
                  {(isLoading || filteredEvents.length > 0) && (
                    <button type="button" onClick={clearAllFilters} className="tv-more px-2 text-[0.9375rem]">
                      Reset filters
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="browse-status">
              <p className="browse-status__count">
                Showing {filteredEvents.length ? startIndex + 1 : 0}-{Math.min(endIndex, filteredEvents.length)} of {filteredEvents.length} {filteredEvents.length === 1 ? 'event' : 'events'} in {selectedMonth?.label}
                {searchTerm && ` for "${searchTerm}"`}
              </p>
              {totalPages > 1 && (
                <p className="browse-note">
                  Page {currentPage} of {totalPages}
                </p>
              )}
            </div>

            {isLoading && (
              <div className="py-24">
                <LoadingSpinner size="lg" text="Loading events…" />
              </div>
            )}

            {error && (
              <div className="py-12">
                <AlertCircle className="mb-3 h-7 w-7" style={{ color: 'var(--error)' }} aria-hidden="true" />
                <p className="tv-h3">Unable to load events</p>
                <p className="tv-lead mb-6 mt-2">{error}</p>
                <button type="button" onClick={() => window.location.reload()} className="tv-btn">
                  Retry
                </button>
              </div>
            )}

            {!isLoading && !error && filteredEvents.length === 0 && (
              <div className="py-12">
                <CalendarDays className="mb-3 h-7 w-7" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />
                <p className="tv-h3">No events found</p>
                <p className="tv-lead mb-6 mt-2">Try adjusting your filters or search terms</p>
                <button type="button" onClick={clearAllFilters} className="tv-btn">
                  Clear Filters
                </button>
              </div>
            )}

            {!isLoading && !error && filteredEvents.length > 0 && viewMode === 'grid' && (
              <>
                <div className="event-grid">
                  {paginatedEvents.map(event => (
                    <EventCard
                      key={event.renderKey}
                      event={event}
                      categories={categories}
                      onSaveEvent={saveEvent}
                      onUnsaveEvent={unsaveEvent}
                      isSaved={isEventSaved(event.id)}
                    />
                  ))}
                </div>
                <BrowsePager
                  page={currentPage}
                  totalPages={totalPages}
                  onPageChange={(page) => {
                    setCurrentPage(page);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </>
            )}

            {!isLoading && !error && filteredEvents.length > 0 && viewMode === 'calendar' && (
              <div className="space-y-12">
                {Object.keys(eventsByMonth)
                  .sort()
                  .map(monthKey => {
                    const [year, month] = monthKey.split('-').map(Number);
                    const monthName = new Date(year, month).toLocaleDateString('en-US', {
                      month: 'long',
                      year: 'numeric'
                    });

                    return (
                      <div key={monthKey}>
                        <h3 className="tv-h2 mb-6">{monthName}</h3>
                        {eventsByMonth[monthKey].map(event => (
                          <EventListItem
                            key={event.renderKey}
                            event={event}
                            categories={categories}
                            onSaveEvent={saveEvent}
                            onUnsaveEvent={unsaveEvent}
                            isSaved={isEventSaved(event.id)}
                          />
                        ))}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default function EventsPageClient(props) {
  return <EventsPage {...props} />;
}

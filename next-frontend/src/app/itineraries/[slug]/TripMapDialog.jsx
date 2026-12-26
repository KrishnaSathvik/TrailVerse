'use client';

import SwipeRow from '@/components/common/SwipeRow';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@components/icons';
import ItineraryMapView from '@/components/itinerary/ItineraryMapView';
import { isDrawableTransferEdge } from '@/lib/itineraryMapStops';
import { groundedPlaceType } from '@/lib/tripPresentation';

/**
 * The trip map for the whole trip or one day. Mounted only while open, so the
 * billable map loads when someone asks for it.
 */
export default function TripMapDialog({ map, title, initialDayId, initialStop, onClose, onSeeDay }) {
  const closeRef = useRef(null);
  const [dayId, setDayId] = useState(initialDayId);
  const [selected, setSelected] = useState(initialStop);

  useEffect(() => {
    const opener = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const pickDay = (id) => {
    setDayId(id);
    setSelected(null);
  };
  const visibleDays = map.days.filter((day) => dayId === 'all' || day.id === dayId);
  const day = map.days.find((item) => item.id === selected?.dayId);
  const stop = day?.stops.find((item) => item.id === selected?.id);
  const transfer = day?.transferEdges.find((edge) => edge.targetStopId === stop?.id
    && !(day.activityGroups || []).some((group) => group.stopIds.includes(edge.sourceStopId) && group.stopIds.includes(edge.targetStopId)));
  const missing = dayId === 'all' ? [] : visibleDays.flatMap((item) => item.stops.filter((s) => s.mappable && !s.mapped));
  const hasConnectors = visibleDays.some((item) => item.transferEdges.some((edge) =>
    isDrawableTransferEdge(edge, item.activityGroups || [])));

  return createPortal(
    <>
      <div className="trip-map__backdrop" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={`Trip map · ${title}`} className="trip-map">
        <div className="trip-map__head">
          <h2 className="tv-h3 min-w-0 truncate">
            Trip map <span className="tv-soft">{title}</span>
          </h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close trip map" className="tv-chip shrink-0">
            <X className="h-5 w-5" />
          </button>
        </div>

        <SwipeRow className="tv-chips trip-map__days" role="group" aria-label="Map days">
          <button type="button" className="tv-chip" aria-pressed={dayId === 'all'} onClick={() => pickDay('all')}>All days</button>
          {map.days.map((item) => (
            <button key={item.id} type="button" className="tv-chip" aria-pressed={dayId === item.id} onClick={() => pickDay(item.id)}>
              Day {item.dayNumber}
            </button>
          ))}
        </SwipeRow>

        <div className="trip-map__canvas">
          {visibleDays.some((item) => item.mappedCount > 0) ? (
            <ItineraryMapView
              days={map.days}
              activeDayId={dayId}
              pathMode="abstract-edges"
              selectedStopId={stop?.id}
              selectedDayId={day?.id}
              onMarkerClick={(id, markerDayId) => setSelected({ id, dayId: markerDayId })}
            />
          ) : (
            <p className="p-6">No places from this day are on the map.</p>
          )}
        </div>

        {(stop || missing.length > 0 || hasConnectors) && (
          <div className="trip-map__foot">
            {stop ? (
              <div aria-label="Selected stop" role="group">
                <p style={{ color: 'var(--text-tertiary)' }}>
                  Day {stop.dayNumber} · Stop {stop.pinNumber}
                  {groundedPlaceType(stop) ? ` · ${groundedPlaceType(stop)}` : ''}
                </p>
                <h3 className="tv-h3 mt-1">{stop.name}</h3>
                {stop.note && <p className="mt-1.5">{stop.note}</p>}
                {transfer?.displayLabel && <p className="mt-1.5" aria-label="Transfer to this stop">{transfer.displayLabel}</p>}
                <button type="button" className="tv-more" onClick={() => onSeeDay(stop.dayId)}>
                  See this day’s itinerary →
                </button>
              </div>
            ) : (
              <>
                {hasConnectors && <p>Dashed lines connect itinerary stops.</p>}
                {missing.length > 0 && (
                  <p>
                    {missing.length} {missing.length === 1 ? 'place' : 'places'} not shown on map: {missing.map((item) => item.name).join(', ')}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </>,
    document.body
  );
}

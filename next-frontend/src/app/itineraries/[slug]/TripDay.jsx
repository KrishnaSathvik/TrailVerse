import { Bed, Map as MapIcon, MapPin, Route } from '@components/icons';
import { DAY_TYPE_LABEL, ItineraryRequirements } from '@/components/itinerary/ItineraryPresentationPrimitives';
import { presentDay } from '@/lib/dayPresentation';
import { STOP_TYPE_COLOR } from '@/lib/iconSemantics';
import { formatTravelMinutes, groundedPlaceType } from '@/lib/tripPresentation';
import { getSharedDayHeading } from '@/utils/sharedTripFormat';

function DayItem({ item, mapDay, onOpenMap }) {
  const isTravel = item.type === 'travel';
  const stop = item.stops[0];
  const stopIndex = item.stopIndexes?.[0] ?? -1;
  const mapStop = stopIndex >= 0 ? mapDay.stops[stopIndex] : null;
  const meta = [
    item.stops.length === 1 ? groundedPlaceType(stop) : null,
    item.duration > 0 ? formatTravelMinutes(item.duration) : null,
    item.difficulty,
    item.exposure ? `${item.exposure} exposure` : null,
  ].filter(Boolean);
  const practical = item.practical || item.text?.[0];
  const why = item.why || item.text?.[1];

  return (
    <li data-day-item={item.type} className={`trip-item ${isTravel ? 'trip-item--travel' : ''} ${isTravel || item.type === 'supporting' ? 'trip-item--quiet' : ''}`}>
      {isTravel ? (
        <Route className="mt-0.5 h-5 w-5" style={{ color: 'var(--icon-stop-transport)' }} aria-hidden="true" />
      ) : (
        <p className="trip-item__time">{item.showDaypart ? item.daypart : ''}</p>
      )}
      <div className="min-w-0">
        <h3>
          {item.title || item.travelTime}
          {item.title && item.travelTime ? ` · ${item.travelTime}` : ''}
          {mapStop?.mapped && (
            <button
              type="button"
              className="trip-pin"
              aria-label={`Show ${mapStop.name} on the trip map`}
              onClick={() => onOpenMap(mapStop.dayId, { id: mapStop.id, dayId: mapStop.dayId })}
            >
              <MapPin className="h-5 w-5" style={{ color: STOP_TYPE_COLOR[stop?.type] || 'var(--icon-stop-park)' }} />
            </button>
          )}
        </h3>
        {item.clock && <p className="trip-item__meta">{item.clock}{item.timingReason ? ` · ${item.timingReason}` : ''}</p>}
        {meta.length > 0 && <p className="trip-item__meta">{meta.join(' · ')}</p>}
        {item.stops.length > 1 && (
          <ul>
            {item.stops.map((place) => (
              <li key={place.id}>{place.name}{place.duration ? ` · ${formatTravelMinutes(place.duration)}` : ''}</li>
            ))}
          </ul>
        )}
        {practical && <p>{practical}</p>}
        {why && <p className="trip-item__why">{why}</p>}
        <ItineraryRequirements requirements={item.requirements} compact />
        {item.alternatives?.length > 0 && (
          <p>
            <span className="font-medium text-[var(--text-primary)]">If this doesn’t work: </span>
            {item.alternatives.map((option) => (typeof option === 'string' ? option : [option?.name, option?.note].filter(Boolean).join(' — '))).filter(Boolean).join('; ')}
          </p>
        )}
      </div>
    </li>
  );
}

/** One day of a sample itinerary, written out in full. */
export default function TripDay({ day, index, mapDay, photo, onOpenMap }) {
  const { badge, title } = getSharedDayHeading(day, index);
  const type = day.dayStructure?.type;

  return (
    <section id={mapDay.id} className="trip-section trip-day">
      <h2>
        {badge} {title && <span className="tv-soft">{title}</span>}
      </h2>
      {day.dayStructure?.summary && <p className="trip-day__summary">{day.dayStructure.summary}</p>}
      <div className="trip-day__facts">
        {type && <span>{DAY_TYPE_LABEL[type] || type}</span>}
        {day.overnightLocation && (
          <span><Bed className="h-5 w-5 shrink-0" style={{ color: 'var(--icon-stop-lodging)' }} aria-hidden="true" />Stay: {day.overnightLocation}</span>
        )}
        {mapDay.mappedCount > 0 && (
          <button type="button" onClick={() => onOpenMap(mapDay.id)}>
            <MapIcon className="h-5 w-5 shrink-0" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />See {badge} on the map
          </button>
        )}
      </div>
      {photo && (
        <figure className="trip-photo">
          <div className="tv-pic">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt={photo.alt} loading="lazy" />
          </div>
          {photo.credit && <figcaption>{photo.credit}</figcaption>}
        </figure>
      )}
      <ItineraryRequirements requirements={day.requirements} />
      <ol className="trip-items">
        {presentDay(day).map((item) => (
          <DayItem key={item.key} item={item} mapDay={mapDay} onOpenMap={onOpenMap} />
        ))}
      </ol>
    </section>
  );
}

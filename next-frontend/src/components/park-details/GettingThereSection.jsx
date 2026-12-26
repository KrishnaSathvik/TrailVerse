import React, { useMemo } from 'react';
import { ExternalLink, AlertTriangle, MapPin } from '@components/icons';
import {
  buildEntranceMapsUrl,
  buildNpsDirectionsUrl,
  getParkDirectionsText,
  parseDirectionsContent,
} from '@/utils/directionsUtils';

const GettingThereSection = ({ park, showMapLinks = true, className = '' }) => {
  const directionsText = getParkDirectionsText(park);

  const { overview, entrances, accessNotes } = useMemo(
    () => parseDirectionsContent(directionsText),
    [directionsText]
  );

  const parkName = park?.fullName || 'the park';
  const hasEntrances = (entrances?.length || 0) > 0;
  const hasAccessNotes = (accessNotes?.length || 0) > 0;
  const hasOverview = Boolean(overview?.trim());
  const hasBody =
    hasOverview || hasEntrances || hasAccessNotes || Boolean(directionsText?.trim());

  if (!hasBody) {
    return null;
  }

  const npsDirectionsUrl = buildNpsDirectionsUrl(park);

  const intro = hasEntrances
    ? hasOverview
      ? overview
      : `There ${entrances.length === 1 ? 'is' : 'are'} ${entrances.length} entrance${entrances.length === 1 ? '' : 's'} to ${parkName}. Use the addresses below for GPS navigation.`
    : overview || directionsText;

  return (
    <section className={className || 'mt-0'} id="getting-around">
      <h3 className="park-sub">Getting here</h3>

      {intro && <p className="park-text">{intro}</p>}

      {hasAccessNotes && (
        <div className="park-alert mt-6" data-tone="caution">
          <AlertTriangle aria-hidden />
          <div className="min-w-0">
            <h4 className="font-medium" style={{ color: 'var(--text-primary)' }}>Access notes</h4>
            <ul className="mt-1 space-y-2">
              {accessNotes.map((note, index) => (
                <li key={index} className="park-text">{note}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {hasEntrances && (
        <div className="mt-6">
          <h4 className="mb-4 font-medium" style={{ color: 'var(--text-primary)' }}>
            Entrances &amp; addresses
          </h4>
          <div className="park-rows park-rows--tight">
            {entrances.map((entrance) => {
              const mapsUrl = showMapLinks ? buildEntranceMapsUrl(entrance.address) : null;
              return (
                <div
                  key={`${entrance.label}|${entrance.address}`}
                  className="flex flex-wrap items-center justify-between gap-x-8"
                >
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="font-medium" style={{ color: 'var(--text-primary)' }}>{entrance.label}</p>
                    <p className="park-small">{entrance.address}</p>
                  </div>
                  {mapsUrl && (
                    <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="tv-more">
                      <MapPin className="h-4 w-4" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
                      Open in Maps
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showMapLinks && npsDirectionsUrl && (
        <a
          href={npsDirectionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="tv-btn tv-btn--sm mt-5"
        >
          Official NPS directions
          <ExternalLink className="h-4 w-4" />
        </a>
      )}
    </section>
  );
};

export default GettingThereSection;

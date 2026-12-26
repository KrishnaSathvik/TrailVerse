import React, { useState } from 'react';
import { ExternalLink } from '@components/icons';
import { ListToggle, TabSection } from './ParkTabParts';
import {
  getTransitOperatingStyles,
  shouldHideRouteSchedules,
  shouldShowCatalogNotes,
  shouldShowNpsScheduleLines,
  shouldShowOperatingDaysLabel,
  shouldShowTodayTransitDetails,
} from '@/utils/transitOperatingUtils';

const ROUTE_LIMIT = 6;

function OfficialLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="tv-more">
      {children}
      <ExternalLink className="h-4 w-4" />
    </a>
  );
}

/** Whether the system runs today, and what NPS says about it. */
function ServiceStatus({ operating, systemUrl }) {
  const styles = getTransitOperatingStyles(operating.serviceStatus);
  const showToday = shouldShowTodayTransitDetails(operating.serviceStatus);
  const officialUrl = operating.pageUrl || systemUrl;

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span
          className="rounded-full px-3 py-1 text-[0.9375rem] font-medium"
          style={{ backgroundColor: styles.badgeBg, color: styles.badgeColor === 'var(--accent-green)' ? 'var(--link)' : styles.badgeColor }}
        >
          {operating.headline}
        </span>
        {showToday
        && shouldShowOperatingDaysLabel(operating.operatingDaysLabel, operating.detail, operating.scheduleLines) ? (
          <span className="park-small">{operating.operatingDaysLabel}</span>
        ) : null}
        {showToday && operating.frequencyLabel ? (
          <span className="park-small">{operating.frequencyLabel}</span>
        ) : null}
      </div>
      {showToday && operating.scheduleDateLabel ? (
        <p className="park-item__note">Schedule for {operating.scheduleDateLabel}</p>
      ) : null}
      {operating.detail ? <p className="park-item__text">{operating.detail}</p> : null}
      {operating.seasonEndLabel && operating.serviceStatus === 'season_ended' ? (
        <p className="park-item__note">Season ended {operating.seasonEndLabel}</p>
      ) : null}
      {showToday && operating.seasonStartLabel && operating.seasonEndLabel ? (
        <p className="park-item__note">
          Season: {operating.seasonStartLabel} – {operating.seasonEndLabel}
        </p>
      ) : null}
      {operating.source === 'nps'
      && shouldShowNpsScheduleLines(operating.serviceStatus)
      && Array.isArray(operating.scheduleLines)
      && operating.scheduleLines.length > 0 ? (
        <ul className="park-item__note list-disc space-y-1 pl-5">
          {operating.scheduleLines.map((line) => <li key={line}>{line}</li>)}
        </ul>
      ) : null}
      <div className="park-item__actions">
        {officialUrl && <OfficialLink href={officialUrl}>Official NPS transit page</OfficialLink>}
        {operating.operatorLink?.url && (
          <OfficialLink href={operating.operatorLink.url}>
            {operating.operatorLink.label || 'Ferry operator'}
          </OfficialLink>
        )}
      </div>
    </div>
  );
}

function RouteStops({ route, hideSchedule }) {
  const stops = Array.isArray(route.stopPoints) ? route.stopPoints : [];
  if (stops.length < 2) return null;
  const next = route.nextDeparture?.departureTime;
  const today = route.todaySchedule;

  return (
    <ol className="park-stops">
      {stops.map((stop, index) => (
        <li key={`${stop.stopId || stop.stopName}-${index}`}>
          <span className="min-w-0 break-words">{stop.stopName}</span>
          {!hideSchedule && index === 0 && next && (
            <span className="shrink-0 font-medium" style={{ color: 'var(--text-primary)' }}>{next}</span>
          )}
          {!hideSchedule && index === 0 && !next && today?.lastDeparture && (
            <span
              className="max-w-[9rem] shrink-0 text-right"
              style={{ color: 'var(--text-tertiary)' }}
              title="No more departures scheduled for the rest of today"
            >
              {today.firstDeparture === today.lastDeparture
                ? `Runs ${today.lastDeparture}`
                : `Done today · last ${today.lastDeparture}`}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function TransitRoutes({ routes, serviceStatus }) {
  const [expanded, setExpanded] = useState(false);
  const hideSchedule = shouldHideRouteSchedules(serviceStatus);

  return (
    <div className="mt-6">
      <h4 className="font-medium" style={{ color: 'var(--text-primary)' }}>Routes</h4>
      {hideSchedule ? (
        <p className="park-item__note">
          Route stops shown for reference. Shuttles are not running for the current season.
        </p>
      ) : null}
      <ListToggle
        total={routes.length}
        limit={ROUTE_LIMIT}
        noun="routes"
        expanded={expanded}
        onToggle={() => setExpanded((open) => !open)}
      />
      <div className="tv-grid mt-4">
        {(expanded ? routes : routes.slice(0, ROUTE_LIMIT)).map((route) => (
          <div key={route.routeId} className="min-w-0">
            <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {route.longName || route.shortName || 'Route'}
            </p>
            {!hideSchedule && route.frequencyLabel ? <p className="park-small">{route.frequencyLabel}</p> : null}
            <RouteStops route={route} hideSchedule={hideSchedule} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ParkTransitTab({ state, feeds }) {
  return (
    <TabSection title="Shuttles & Ferries" state={state}>
      <div className="park-rows">
        {state.ready && feeds.map((feed, index) => {
          const operating = feed.parsed?.operating;
          const routes = feed.parsed?.summary?.routes;
          return (
            <div key={`${feed.gtfsUrl || 'gtfs'}-${index}`}>
              <h3 className="tv-h3 break-words">{feed.systemName || 'Transit system'}</h3>
              {shouldShowCatalogNotes(feed.notes, operating?.serviceStatus) ? (
                <p className="park-item__text">{feed.notes}</p>
              ) : null}
              {operating && <ServiceStatus operating={operating} systemUrl={feed.systemUrl} />}
              {feed.parsedError && (
                <p className="park-item__note">Couldn’t parse GTFS feed right now.</p>
              )}
              {Array.isArray(routes) && routes.length > 0 && (
                <TransitRoutes routes={routes} serviceStatus={operating?.serviceStatus} />
              )}
            </div>
          );
        })}
      </div>
    </TabSection>
  );
}

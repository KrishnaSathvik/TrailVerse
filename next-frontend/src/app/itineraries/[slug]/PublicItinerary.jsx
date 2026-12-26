'use client';

import SwipeRow from '@/components/common/SwipeRow';
import { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Map as MapIcon } from '@components/icons';
import { useActiveSection, useKeepActiveInView } from '@/components/blog/useActiveSection';
import { TripGuidance } from '@/components/itinerary/TripWorkspaceView';
import TrailieMarkdown from '@/components/trailie-response/TrailieMarkdown';
import { planSimilarHref } from '@/data/publicItineraries';
import { buildTripMapModel } from '@/lib/itineraryMapStops';
import { tripBases } from '@/lib/tripPresentation';
import { captureNavigation } from '@/utils/analytics';
import { getSharedDayHeading } from '@/utils/sharedTripFormat';
import TripDay from './TripDay';
import TripMapDialog from './TripMapDialog';

/**
 * Trips over several parks carry one photo per park. This says which day is in
 * that park: day number -> photo index. The first photo is always the page's hero.
 */
const DAY_PHOTOS = {
  'utah-mighty-5-7-day': { 3: 1, 5: 2, 6: 3, 7: 4 },
  'alaska-10-day': { 7: 1 },
  'washington-parks-7-day': { 2: 1, 6: 2 },
};

/** Paragraph breaks only: Trailie's wording stays as recorded. */
function overviewParagraphs(intro) {
  if (!intro) return [];
  const sentences = Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(intro), (item) => item.segment);
  return [sentences.slice(0, 2).join('').trim(), sentences.slice(2).join('').trim()].filter(Boolean);
}

export default function PublicItinerary({ sample }) {
  const { plan, title, images } = sample;
  const hero = images[0];
  const map = useMemo(() => buildTripMapModel(plan), [plan]);
  const overview = overviewParagraphs(plan.intro);
  const bases = tripBases(plan);
  const capturedAt = Date.parse(plan.generatedAt);
  const capturedDate = Number.isFinite(capturedAt) ? new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(capturedAt) : null;

  const [mapView, setMapView] = useState(null);
  const openMap = useCallback((dayId = 'all', stop = null) => setMapView({ dayId, stop }), []);
  const closeMap = useCallback(() => setMapView(null), []);
  const seeDay = useCallback((dayId) => {
    setMapView(null);
    requestAnimationFrame(() => document.getElementById(dayId)?.scrollIntoView());
  }, []);

  const chipsRef = useRef(null);
  const sections = [
    ...(overview.length ? [{ id: 'overview', label: 'Overview' }] : []),
    ...plan.days.map((day, index) => {
      return { id: map.days[index].id, label: getSharedDayHeading(day, index).badge };
    }),
    { id: 'before-you-go', label: 'Before you go' },
  ];
  const active = useActiveSection(sections.map((section) => section.id));
  useKeepActiveInView(chipsRef, active);
  const current = (id) => (active === id ? 'location' : undefined);

  return (
    <div className="public-shell pb-16">
      <header className="article-top tv-read">
        <nav aria-label="Breadcrumb" className="article-crumbs">
          <Link href="/itineraries">Sample itineraries</Link>
          <span aria-hidden="true">/</span>
          <span style={{ color: 'var(--text-primary)' }}>{title}</span>
        </nav>

        <h1 className="tv-h1" style={{ marginBottom: 0 }}>{title}</h1>
        <p className="tv-h1 tv-soft" style={{ marginTop: 0 }}>Planned by Trailie</p>

        <figure className="trip-ask">
          <figcaption>What we asked Trailie</figcaption>
          <blockquote>“{sample.prompt}”</blockquote>
          <Link
            href={planSimilarHref(sample)}
            prefetch={false}
            rel="nofollow"
            onClick={() => captureNavigation('itinerary_intro', '/plan-ai')}
            className="tv-btn tv-btn--go"
          >
            <span className="hidden sm:inline">Ask Trailie to plan your own version of this trip&nbsp;→</span>
            <span className="sm:hidden">Plan your own version&nbsp;→</span>
          </Link>
        </figure>

        <dl className="trip-facts">
          <div>
            <dt>Length</dt>
            <dd>{plan.days.length} {plan.days.length === 1 ? 'day' : 'days'}</dd>
          </div>
          {bases && (
            <div className="trip-facts__stays">
              <dt>Stays</dt>
              <dd>{bases}</dd>
            </div>
          )}
          {sample.tags.length > 0 && (
            <div>
              <dt>Trip style</dt>
              <dd>{sample.tags.join(', ')}</dd>
            </div>
          )}
        </dl>
      </header>

      {hero && (
        <figure className="trip-photo trip-hero tv-read tv-read--wide">
          <div className="tv-pic article-cover">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={hero.url} alt={hero.alt} />
          </div>
          {hero.credit && <figcaption>{hero.credit}</figcaption>}
        </figure>
      )}

      <div className="trip-bar">
        <SwipeRow as="nav" ref={chipsRef} aria-label="Trip days" className="trip-bar__days">
          {sections.map(({ id, label }) => (
            <a key={id} href={`#${id}`} aria-current={current(id)} className="tv-chip">{label}</a>
          ))}
        </SwipeRow>
        {map.hasAnyMappedStop && (
          <button type="button" onClick={() => openMap()} className="tv-chip shrink-0" aria-label="View map">
            <MapIcon className="h-5 w-5" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
            <span><span className="hidden sm:inline">View </span><span className="max-sm:capitalize">map</span></span>
          </button>
        )}
      </div>

      <div className="tv-read">
          {overview.length > 0 && (
            <section id="overview" aria-label="Overview" className="trip-section trip-overview">
              <h2>Overview</h2>
              {overview.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </section>
          )}

          {plan.days.map((day, index) => (
            <TripDay
              key={map.days[index].id}
              day={day}
              index={index}
              mapDay={map.days[index]}
              photo={images[DAY_PHOTOS[sample.slug]?.[day.dayNumber]]}
              onOpenMap={openMap}
            />
          ))}

          <section id="before-you-go" aria-label="Before you go" className="trip-section">
            <h2>Before you go</h2>
            <div className="trip-notes">
              <TripGuidance plan={plan} headingLevel="h3" showDateReminder />
            </div>
            {sample.response && (
              <details className="trip-answer">
                <summary>
                  Trailie’s original answer
                  <ChevronDown className="h-5 w-5 shrink-0" aria-hidden="true" />
                </summary>
                <div>
                  {capturedDate && <p className="mb-3 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>Recorded {capturedDate}. Conditions and availability may have changed.</p>}
                  <TrailieMarkdown text={sample.response} />
                </div>
              </details>
            )}
            <Link href="/itineraries" className="tv-more mt-7">Browse more sample itineraries →</Link>
          </section>
      </div>

      {mapView && (
        <TripMapDialog
          map={map}
          title={title}
          initialDayId={mapView.dayId}
          initialStop={mapView.stop}
          onClose={closeMap}
          onSeeDay={seeDay}
        />
      )}
    </div>
  );
}

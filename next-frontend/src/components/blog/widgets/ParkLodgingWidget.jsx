'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import enhancedApi from '@/services/enhancedApi';
import { Bed, ExternalLink, Tent } from '@components/icons';
import { widgetLinkStyle, WidgetFrame } from './WidgetFrame';

/** Same wording as the MCP get_booking_links tool, minus "trip details filled in" (a post has none). */
export const LODGING_SEARCH_NOTE =
  'These are plain searches. They show no prices or availability, and nothing is booked.';

const DAY_MS = 24 * 60 * 60 * 1000;

function httpsUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function hostIs(url, domain) {
  return Boolean(url) && (url.hostname === domain || url.hostname.endsWith(`.${domain}`));
}

function count(value) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * NPS campgrounds for the widget. Campgrounds with an official reservation
 * link come first (most sites first, as in the MCP tool). The rest are still
 * listed: "First come, first served" only when NPS says so, by counting
 * first-come sites and no reservable ones or in its reservation text.
 */
export function campgroundRows(campgrounds = []) {
  const list = Array.isArray(campgrounds) ? campgrounds : [];
  const rows = list
    .filter((cg) => cg && typeof cg.name === 'string' && cg.name.trim())
    .map((cg) => {
      const reservation = httpsUrl(cg.reservationUrl);
      const npsPage = httpsUrl(cg.url);
      const firstCome = count(cg.numberOfSitesFirstComeFirstServe);
      const reservable = count(cg.numberOfSitesReservable);
      return {
        id: cg.id || cg.name,
        name: cg.name.trim(),
        sites: count(cg.campsites?.totalSites),
        reservationUrl: reservation ? reservation.href : null,
        reservationOnRecGov: hostIs(reservation, 'recreation.gov'),
        npsUrl: hostIs(npsPage, 'nps.gov') ? npsPage.href : null,
        firstComeOnly: !reservation && (
          (firstCome > 0 && reservable === 0)
          || /first[-\s]come,?\s*first[-\s]serve/i.test(String(cg.reservationInfo || ''))
        ),
      };
    });
  const bySites = (a, b) => b.sites - a.sites || a.name.localeCompare(b.name);
  return [
    ...rows.filter((r) => r.reservationUrl).sort(bySites),
    ...rows.filter((r) => !r.reservationUrl).sort(bySites),
  ];
}

/** "Twentynine Palms, California" -> { town: "Twentynine Palms", region: "California" } */
export function townParts(place = '') {
  const [town, ...rest] = String(place).split(',').map((s) => s.trim()).filter(Boolean);
  return { town: town || String(place), region: rest.filter((p) => p !== 'United States').join(', ') };
}

/** "West side, by the park's ..." -> "West side". */
export function sideLabel(note = '') {
  const match = String(note || '').match(/^\s*([A-Za-z-]+ side)\b/);
  return match ? match[1] : null;
}

function useLodgingData(parkCode) {
  const links = useQuery({
    queryKey: ['blog-widget-booking-links', parkCode, 'lodging'],
    queryFn: async () => {
      const result = await enhancedApi.get(`/parks/${parkCode}/booking-links`, { categories: 'lodging' }, {
        cacheType: 'parkDetails',
        ttl: DAY_MS,
      });
      return result.data?.data || null;
    },
    enabled: Boolean(parkCode),
    staleTime: DAY_MS,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const campgrounds = useQuery({
    queryKey: ['park-campgrounds', parkCode],
    queryFn: async () => {
      const result = await enhancedApi.get(`/parks/${parkCode}/campgrounds`, {}, {
        cacheType: 'parkDetails',
        ttl: 7 * DAY_MS,
      });
      return result.data?.data || [];
    },
    enabled: Boolean(parkCode),
    staleTime: 7 * DAY_MS,
    gcTime: 7 * DAY_MS,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  return { links, campgrounds };
}

const buttonStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.3rem',
  padding: '0.35rem 0.8rem',
  borderRadius: '999px',
  border: '1px solid var(--border)',
  backgroundColor: 'var(--surface-hover)',
  color: 'var(--text-primary)',
  fontSize: '0.85rem',
  fontWeight: 600,
  textDecoration: 'none',
  whiteSpace: 'nowrap',
};

function CampgroundList({ rows }) {
  return (
    <div className="mb-5">
      <div className="flex items-center gap-2 mb-2 font-semibold" style={{ color: 'var(--text-primary)' }}>
        <Tent className="h-4 w-4" style={{ color: 'var(--accent-green)' }} />
        Official campgrounds
      </div>
      <div className="divide-y rounded-xl" style={{ border: '1px solid var(--border)', borderColor: 'var(--border)' }}>
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3"
            style={{ borderColor: 'var(--border)' }}
          >
            <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              {row.name}
              {row.sites ? (
                <span className="ml-2 text-xs font-normal" style={{ color: 'var(--text-tertiary)' }}>
                  {row.sites} sites
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              {row.reservationUrl ? (
                <a href={row.reservationUrl} target="_blank" rel="noopener noreferrer" style={buttonStyle}>
                  {row.reservationOnRecGov ? 'Reserve on Recreation.gov' : 'Official reservations'}
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {row.firstComeOnly ? 'First come, first served' : 'No online reservation listed by NPS'}
                  </span>
                  {row.npsUrl ? (
                    <a href={row.npsUrl} target="_blank" rel="noopener noreferrer" style={widgetLinkStyle}>
                      NPS page
                    </a>
                  ) : null}
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TownList({ lodging }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-2 font-semibold" style={{ color: 'var(--text-primary)' }}>
        <Bed className="h-4 w-4" style={{ color: 'var(--accent-green)' }} />
        Hotels and rentals near the park
      </div>
      <div className="rounded-xl" style={{ border: '1px solid var(--border)' }}>
        {lodging.map((stay, index) => {
          const { town, region } = townParts(stay.place);
          const side = sideLabel(stay.side);
          const booking = httpsUrl(stay.searchUrl);
          const airbnb = httpsUrl(stay.airbnbSearchUrl);
          return (
            <div
              key={stay.place}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
              style={{ borderTop: index ? '1px solid var(--border)' : 'none' }}
            >
              <div>
                <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{town}</div>
                <div className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                  {[region, side].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {booking && hostIs(booking, 'booking.com') ? (
                  <a href={booking.href} target="_blank" rel="noopener noreferrer" style={buttonStyle}>
                    Search Booking.com <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
                {airbnb && hostIs(airbnb, 'airbnb.com') ? (
                  <a href={airbnb.href} target="_blank" rel="noopener noreferrer" style={buttonStyle}>
                    Search Airbnb <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-xs" style={{ color: 'var(--text-tertiary)' }}>{LODGING_SEARCH_NOTE}</div>
    </div>
  );
}

/**
 * {{tv:lodging CODE}}: official campgrounds (NPS) first, then plain
 * Booking.com and Airbnb searches for the park's curated gateway towns, from
 * the same backend route the MCP get_booking_links tool and Trailie use.
 * No dates, prices or departure city. Renders nothing until data arrives.
 */
export default function ParkLodgingWidget({ parkCode }) {
  const { links, campgrounds } = useLodgingData(parkCode);
  const rows = campgrounds.isSuccess ? campgroundRows(campgrounds.data) : [];
  const lodging = links.isSuccess && Array.isArray(links.data?.lodging)
    ? links.data.lodging.filter((stay) => stay?.place && (stay.searchUrl || stay.airbnbSearchUrl))
    : [];

  if (!parkCode || (!rows.length && !lodging.length)) return null;

  return (
    <WidgetFrame label="Where to stay" title="Campgrounds and places to stay">
      {rows.length ? <CampgroundList rows={rows} /> : null}
      {lodging.length ? <TownList lodging={lodging} /> : null}
    </WidgetFrame>
  );
}

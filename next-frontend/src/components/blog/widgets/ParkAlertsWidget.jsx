'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import npsApi from '@/services/npsApi';
import { AlertTriangle, ExternalLink, Info, Shield } from '@components/icons';
import { widgetLinkStyle, WidgetFrame } from './WidgetFrame';

const ALERT_DATE_KEYS = ['lastIndexedDate', 'lastUpdated', 'updatedAt', 'datePosted', 'createdAt'];

/** The date NPS last posted or updated the alert (YYYY-MM-DD prefix), or null. */
export function alertPostedDate(alert = {}) {
  for (const key of ALERT_DATE_KEYS) {
    const value = alert?.[key];
    if (typeof value !== 'string') continue;
    const match = value.match(/^\s*(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  }
  return null;
}

export function formatAlertDate(isoDay, today = new Date()) {
  if (!isoDay) return null;
  const [y, m, d] = isoDay.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const label = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return y === today.getFullYear() ? label : `${label}, ${y}`;
}

/** Newest first; alerts without a date keep NPS order after the dated ones. */
export function sortAlertsNewestFirst(alerts = []) {
  const list = Array.isArray(alerts) ? alerts.filter((a) => a && a.title) : [];
  const dated = list.filter((a) => alertPostedDate(a));
  const undated = list.filter((a) => !alertPostedDate(a));
  dated.sort((a, b) => (alertPostedDate(b) > alertPostedDate(a) ? 1 : alertPostedDate(b) < alertPostedDate(a) ? -1 : 0));
  return [...dated, ...undated];
}

function plainText(value = '') {
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function severity(category) {
  switch (String(category || '').toLowerCase()) {
    case 'danger':
      return { accent: '#ef4444', icon: AlertTriangle, label: 'Danger', badgeBg: 'rgba(239, 68, 68, 0.12)' };
    case 'caution':
      return { accent: '#f97316', icon: AlertTriangle, label: 'Caution', badgeBg: 'rgba(251, 146, 60, 0.12)' };
    case 'park closure':
      return { accent: '#dc2626', icon: Shield, label: 'Park Closure', badgeBg: 'rgba(239, 68, 68, 0.1)' };
    case 'information':
      return { accent: '#3b82f6', icon: Info, label: 'Information', badgeBg: 'rgba(59, 130, 246, 0.1)' };
    default:
      return { accent: 'var(--text-secondary)', icon: Info, label: category || 'Notice', badgeBg: 'var(--surface-elevated)' };
  }
}

export function npsConditionsUrl(parkCode) {
  return `https://www.nps.gov/${String(parkCode).toLowerCase()}/planyourvisit/conditions.htm`;
}

function useParkAlerts(parkCode) {
  return useQuery({
    queryKey: ['blog-widget-park-alerts', parkCode],
    queryFn: () => npsApi.getParkAlerts(parkCode),
    enabled: Boolean(parkCode),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

function CompactAlerts({ parkCode, alerts, linkToFull }) {
  const count = alerts.length;
  return (
    <WidgetFrame variant="compact" label="Live NPS alerts">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
        <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: count ? '#f97316' : 'var(--text-tertiary)' }} />
        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
          {count === 0
            ? 'No active NPS alerts for this park right now.'
            : `${count} active NPS ${count === 1 ? 'alert' : 'alerts'} for this park right now.`}
        </span>
        {count > 0 && linkToFull ? (
          <a href="#tv-park-alerts" style={widgetLinkStyle}>See the alerts below</a>
        ) : null}
        <a href={npsConditionsUrl(parkCode)} target="_blank" rel="noopener noreferrer" style={widgetLinkStyle}>
          NPS alerts &amp; conditions
        </a>
      </div>
    </WidgetFrame>
  );
}

function FullAlerts({ parkCode, alerts, anchorId }) {
  const today = new Date();
  return (
    <WidgetFrame id={anchorId} label="Live NPS alerts" title="Current park alerts">
      {alerts.length === 0 ? (
        <div className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          NPS lists no active alerts for this park right now.
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map((alert, index) => {
            const config = severity(alert.category);
            const Icon = config.icon;
            const posted = formatAlertDate(alertPostedDate(alert), today);
            const description = plainText(alert.description);
            return (
              <div
                key={alert.id || `${alert.title}-${index}`}
                className="rounded-xl p-4"
                style={{
                  backgroundColor: 'var(--surface-hover)',
                  border: '1px solid var(--border)',
                  borderLeft: `4px solid ${config.accent}`,
                }}
              >
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-medium"
                    style={{ backgroundColor: config.badgeBg, color: config.accent }}
                  >
                    <Icon className="h-3 w-3" />
                    {config.label}
                  </span>
                  {posted ? (
                    <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                      Posted by NPS {posted}
                    </span>
                  ) : null}
                </div>
                <div className="tv-alert-title font-semibold leading-snug mb-1" style={{ color: 'var(--text-primary)', fontSize: '1rem' }}>
                  {plainText(alert.title)}
                </div>
                {description ? (
                  <div className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {description}
                  </div>
                ) : null}
                {alert.url ? (
                  <a
                    href={alert.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 mt-2 text-xs"
                    style={widgetLinkStyle}
                  >
                    Full alert on NPS.gov <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      <div className="mt-4 text-xs" style={{ color: 'var(--text-tertiary)' }}>
        Live from the National Park Service, refreshed every few minutes. Always check the official{' '}
        <a href={npsConditionsUrl(parkCode)} target="_blank" rel="noopener noreferrer" style={widgetLinkStyle}>
          NPS alerts &amp; conditions page
        </a>{' '}
        before you go.
      </div>
    </WidgetFrame>
  );
}

/**
 * {{tv:alerts CODE}} and {{tv:alerts CODE compact}}.
 * Renders nothing while loading or when the request fails, so the post reads
 * as it would without the widget.
 */
export default function ParkAlertsWidget({ parkCode, compact = false, anchorId, linkToFull = false }) {
  const { data, isSuccess } = useParkAlerts(parkCode);
  if (!parkCode || !isSuccess || !Array.isArray(data)) return null;
  const alerts = sortAlertsNewestFirst(data);
  return compact
    ? <CompactAlerts parkCode={parkCode} alerts={alerts} linkToFull={linkToFull} />
    : <FullAlerts parkCode={parkCode} alerts={alerts} anchorId={anchorId} />;
}

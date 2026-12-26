import { AlertTriangle, ArrowRight, Info } from '@components/icons';
import { alertTone } from '@/components/park-details/alertTone';

const MAX_LISTED_ALERTS = 3;

/**
 * Alert summary beside the park's text, plus NPS source attribution. Rendered in the
 * initial HTML from the park page's server data; `asOfLabel` is formatted on
 * the server so the client renders the identical string during hydration.
 */
export default function ParkAlertsSummary({
  parkName,
  alerts = [],
  asOfLabel = null,
  isLive = false,
  npsUrl = null,
  onViewAll,
}) {
  const list = Array.isArray(alerts) ? alerts : [];
  const listed = list.slice(0, MAX_LISTED_ALERTS);
  const remaining = list.length - listed.length;
  const freshness = isLive
    ? 'updated live from the NPS'
    : (asOfLabel ? `as of ${asOfLabel}` : null);

  return (
    <section className="park-box" aria-labelledby="park-alerts-summary-heading">
      <h3 id="park-alerts-summary-heading">
        {list.length > 0
          ? `${list.length} current NPS alert${list.length === 1 ? '' : 's'}`
          : 'No current NPS alerts'}
      </h3>

      {listed.length > 0 ? (
        <ul className="park-alerts-short mt-1">
          {listed.map((alert, index) => {
            const tone = alertTone(alert.category);
            const ToneIcon = tone === 'info' ? Info : AlertTriangle;
            return (
              <li key={alert.id || `${alert.title}-${index}`} className="park-alert" data-tone={tone}>
                <ToneIcon aria-hidden="true" />
                <div className="min-w-0">
                  {alert.title}
                  {alert.category ? <span className="park-alert__kind">{alert.category}</span> : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="park-small park-icontext mt-2">
          <AlertTriangle className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />
          <span className="min-w-0">
            The National Park Service has no active alerts listed for {parkName}. Conditions change
            quickly — check again before you go.
          </span>
        </p>
      )}

      {remaining > 0 ? <p className="park-small">+{remaining} more in the Alerts tab</p> : null}
      {list.length > 0 && onViewAll ? (
        <button type="button" onClick={onViewAll} className="tv-more">
          See all alerts
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}

      <p className="park-small mt-2">
        Source: National Park Service
        {freshness ? ` (${freshness})` : ''}.{' '}
        {npsUrl ? (
          <a
            href={npsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium hover:underline"
            style={{ color: 'var(--link)' }}
          >
            Official {parkName} page on nps.gov
          </a>
        ) : null}
      </p>
    </section>
  );
}

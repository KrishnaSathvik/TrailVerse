import { AlertTriangle, ChevronDown } from '@components/icons';
import { splitLabel } from './homeFeed';

/** Section name on the left, content on the right. */
export function HomeSection({ id, title, soft, subtitle, children }) {
  return (
    <section className="home-section" aria-labelledby={id}>
      <div className="tv-duo">
        <div className="home-section__name">
          <h2 id={id} className="tv-h2">
            {title}
            {soft && <><br /><span className="tv-soft">{soft}</span></>}
          </h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  );
}

export function ConditionsPanel({ conditions }) {
  const { temperature, summary, facts } = conditions;
  if (!temperature && !facts.length) return null;
  return (
    <div className="tv-panel home-now">
      {(temperature || summary) && (
        <div>
          {temperature && <p className="home-now__temp">{temperature}</p>}
          {summary && <p className="home-now__sky">{summary}</p>}
        </div>
      )}
      {facts.length > 0 && (
        <dl>
          {facts.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      )}
    </div>
  );
}

const ALERT_LABELS = { danger: 'Danger', 'park closure': 'Closure', caution: 'Caution', information: 'Info' };

export function AlertRows({ alerts }) {
  return alerts.map((alert, index) => {
    const category = alert.category?.toLowerCase();
    return (
      <details key={alert.id || `${alert.title}-${index}`} className="acct-fold" open={index === 0}>
        <summary>
          <AlertTriangle className="home-alert__icon" data-tone={category === 'danger' || category === 'park closure' ? 'danger' : undefined} aria-hidden="true" />
          <h3>{alert.title}</h3>
          <span className="home-alert__kind">{ALERT_LABELS[category] || alert.category || 'Notice'}</span>
          <ChevronDown aria-hidden="true" />
        </summary>
        <div className="acct-fold__body">
          {alert.description && <p>{alert.description}</p>}
          {alert.url && (
            <a href={alert.url} target="_blank" rel="noopener noreferrer" className="tv-more">NPS details</a>
          )}
        </div>
      </details>
    );
  });
}

export function DetailRow({ title, lines }) {
  if (!lines.length) return null;
  return (
    <details className="acct-fold acct-fold--lg">
      <summary>
        <h3>{title}</h3>
        <ChevronDown aria-hidden="true" />
      </summary>
      <ul className="acct-fold__body space-y-3">
        {lines.map((line) => {
          const { label, body } = splitLabel(line);
          return <li key={line}>{label && <strong>{label}: </strong>}{body}</li>;
        })}
      </ul>
    </details>
  );
}

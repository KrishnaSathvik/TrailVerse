import { Binoculars, MapPinArea, MoonStars, ShootingStar, SunDim } from '@phosphor-icons/react';
import { AlertTriangle, ChevronDown, Clock, Droplets, Eye, Info, Moon, Navigation, Shield, Sparkles, Star, Sunrise, Sunset, Thermometer, Wind } from '@components/icons';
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

const FACT_ICONS = {
  Sunrise: [Sunrise, 'var(--icon-event)'],
  Sunset: [Sunset, 'var(--icon-travel)'],
  'Best stargazing': [Star, 'var(--icon-discovery)'],
  Moon: [Moon, 'var(--icon-discovery)'],
  Wind: [Wind, 'var(--icon-water)'],
  Humidity: [Droplets, 'var(--icon-water)'],
  Visibility: [Eye, 'var(--icon-nature)'],
  Timezone: [Clock, 'var(--icon-nature)'],
};

function FactIcon({ label }) {
  const [Icon, color] = FACT_ICONS[label] || [];
  return Icon ? <Icon className="h-4 w-4" style={{ color }} aria-hidden="true" /> : null;
}

export function ConditionsPanel({ conditions }) {
  const { temperature, summary, facts } = conditions;
  if (!temperature && !facts.length) return null;
  return (
    <div className="tv-panel home-now">
      {(temperature || summary) && (
        <div>
          {temperature && <p className="home-now__temp">{temperature}</p>}
          {summary && (
            <p className="home-now__sky">
              <Thermometer className="h-5 w-5" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />{summary}
            </p>
          )}
        </div>
      )}
      {facts.length > 0 && (
        <dl>
          {facts.map(([label, value]) => (
            <div key={label}><dt><FactIcon label={label} />{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      )}
    </div>
  );
}

const ALERT_LABELS = { danger: 'Danger', 'park closure': 'Closure', caution: 'Caution', information: 'Info' };
const ALERT_ICONS = {
  danger: [Shield, 'var(--error)'],
  'park closure': [Shield, 'var(--error)'],
  caution: [AlertTriangle, 'var(--icon-event)'],
  information: [Info, 'var(--icon-discovery)'],
};

export function AlertRows({ alerts }) {
  return alerts.map((alert, index) => {
    const category = alert.category?.toLowerCase();
    const [AlertIcon, color] = ALERT_ICONS[category] || [Info, 'var(--icon-discovery)'];
    return (
      <details key={alert.id || `${alert.title}-${index}`} className="acct-fold" open={index === 0}>
        <summary>
          <AlertIcon size={22} className="home-alert__icon" style={{ color }} aria-hidden="true" />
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

const DETAIL_ICONS = {
  'Weather analysis': [SunDim, Navigation, 'var(--icon-event)'],
  'Sky & stargazing': [MoonStars, ShootingStar, 'var(--icon-discovery)'],
  'At a glance': [MapPinArea, Sparkles, 'var(--icon-nature)'],
};

export function DetailRow({ title, lines }) {
  if (!lines.length) return null;
  const [RowIcon, LineIcon, color] = DETAIL_ICONS[title];
  return (
    <details className="acct-fold acct-fold--lg">
      <summary>
        <RowIcon size={22} style={{ color }} aria-hidden="true" />
        <h3>{title}</h3>
        <ChevronDown aria-hidden="true" />
      </summary>
      <ul className="acct-fold__body space-y-3">
        {lines.map((line) => {
          const { label, body } = splitLabel(line);
          return (
            <li key={line} className="flex items-start gap-3">
              <LineIcon size={18} className="mt-1 shrink-0" style={{ color }} aria-hidden="true" />
              <span className="min-w-0">{label && <strong>{label}: </strong>}{body}</span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

export function InsightItem({ line }) {
  const { label, body } = splitLabel(line);
  return (
    <div className="flex items-start gap-3">
      <Binoculars size={20} className="mt-1 shrink-0" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
      <div className="min-w-0">{label && <h3>{label}</h3>}<p>{body}</p></div>
    </div>
  );
}

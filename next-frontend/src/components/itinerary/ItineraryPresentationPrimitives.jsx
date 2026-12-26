import { formatTravelMinutes, groundedPlaceType } from '@/lib/tripPresentation';
import { formatDurationMinutes, formatSharedTripDate, formatTime12, getSharedDayHeading } from '@/utils/sharedTripFormat';
import { AlertTriangle, AlertCircle, Info } from '@/components/icons';

const SUPPORTING_STOP_TYPES = new Set([
  'meal',
  'restaurant',
  'picnic',
  'lodging',
  'check-in',
  'check_in',
  'transit',
  'transfer',
  'transport',
  'recovery',
  'rest',
  'break',
  'logistics',
]);

const EVIDENCE_COPY = {
  confirmed_current: 'Confirmed current',
  official_guidance: 'Official guidance',
  estimated: 'Estimated',
  not_verified: 'Not verified',
};

const REQUIREMENT_STYLE = {
  blocking: { Icon: AlertTriangle, accent: 'var(--error-red)' },
  required: { Icon: AlertCircle, accent: 'var(--icon-travel)' },
  check: { Icon: Info, accent: 'var(--link)' },
  advisory: { Icon: Info, accent: 'var(--text-tertiary)' },
};

export const DAY_TYPE_LABEL = {
  sightseeing: 'Sightseeing day',
  arrival: 'Arrival day',
  departure: 'Departure day',
  transfer: 'Transfer day',
  rest: 'Relaxed day',
};

export function normalizeDisplayText(value) {
  return String(value || '')
    .normalize('NFKD')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isSupportingItineraryStop(stop) {
  return SUPPORTING_STOP_TYPES.has(String(stop?.type || '').trim().toLocaleLowerCase());
}

export function itineraryStopCopy(stop) {
  const note = String(stop?.note || '').trim();
  const why = String(stop?.why || '').trim();
  return {
    note: note || null,
    why: why && normalizeDisplayText(why) !== normalizeDisplayText(note) ? why : null,
  };
}

export function ItineraryDayHeading({ day, index, action = null }) {
  const { badge, title } = getSharedDayHeading(day, index);
  const type = day.dayStructure?.type;
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
          {badge}{type ? ` · ${DAY_TYPE_LABEL[type] || type}` : ''}
          {action}
        </p>
        {title ? <h3 className="tv-h3 mt-1">{title}</h3> : null}
        {day.dayStructure?.summary && <p className="mt-2 max-w-[var(--public-rich-width)] text-base leading-relaxed text-[var(--text-secondary)]">{day.dayStructure.summary}</p>}
      </div>
      {day.date ? (
        <p className="pb-0.5 text-sm tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
          {formatSharedTripDate(day.date)}
        </p>
      ) : null}
    </header>
  );
}

export function ItineraryRequirements({ requirements, compact = false }) {
  const list = Array.isArray(requirements) ? requirements.filter(Boolean) : [];
  if (!list.length) return null;
  return (
    <aside className={compact ? 'mt-3' : 'mb-5 rounded-[20px] bg-[var(--bg-secondary)] px-5 py-4'} aria-label="Good to know">
      <p className="mb-2 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
        Good to know
      </p>
      <div className="space-y-2.5">
        {list.map((requirement, index) => {
          const style = REQUIREMENT_STYLE[requirement.severity] || REQUIREMENT_STYLE.required;
          const { Icon } = style;
          return (
            <div key={requirement.id || `${requirement.title}-${index}`} className="flex items-start gap-2.5">
              <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: style.accent }} aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>{requirement.title}</p>
                {requirement.requirement ? (
                  <p className="mt-0.5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{requirement.requirement}</p>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

export function ItineraryDriveTransition({ minutes }) {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value <= 0) return null;
  const duration = formatTravelMinutes(value);
  return (
    <li className="flex min-h-7 items-center border-t border-[var(--border)] py-3 pl-9" aria-label={`${duration} drive`}>
      <p data-drive-transition="true" className="text-sm tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
        {duration} drive
      </p>
    </li>
  );
}

function StopMeta({ stop, supporting }) {
  const time = stop.timingReason && stop.startTime ? [stop.timeWindow, formatTime12(stop.startTime)].filter(Boolean).join(' · ') : stop.timeWindow || formatTime12(stop.startTime);
  const duration = formatDurationMinutes(stop.duration);
  const difficulty = stop.physicalDifficulty || stop.difficulty;
  const exposure = stop.exposureLevel || stop.exposure;
  const secondary = [duration, difficulty, exposure ? `${exposure} exposure` : null].filter(Boolean);
  const evidence = EVIDENCE_COPY[stop.evidenceStatus];
  if (!time && !secondary.length && !evidence) return null;
  return (
    <div className={`text-sm leading-relaxed ${supporting ? 'flex flex-wrap items-center gap-x-2 gap-y-0.5' : 'space-y-0.5'}`} style={{ color: 'var(--text-tertiary)' }}>
      {time ? <p className="text-[0.9375rem]">{time}</p> : null}
      {stop.timingReason && <p>{stop.timingReason}</p>}
      {secondary.length ? <p>{secondary.join(' · ')}</p> : null}
      {evidence ? <span>{evidence}</span> : null}
    </div>
  );
}

export function ItineraryStopRow({
  stop,
  index = 0,
  numbered = true,
  titleAction = null,
  domId = null,
  flashed = false,
}) {
  const supporting = isSupportingItineraryStop(stop);
  const copy = itineraryStopCopy(stop);
  const alternatives = Array.isArray(stop.alternatives)
    ? stop.alternatives.filter((item) => String(typeof item === 'string' ? item : item?.name || '').trim())
    : [];
  return (
    <li
      id={domId || undefined}
      data-stop-treatment={supporting ? 'supporting' : 'experience'}
      className="relative grid min-w-0 gap-1 border-t border-[var(--border)] py-4 pl-9 transition-colors duration-700 first:border-t-0 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-x-6"
      style={{ backgroundColor: flashed ? 'var(--surface-hover)' : 'transparent' }}
    >
      {/* Same number as the stop's map pin */}
      <span
        aria-hidden="true"
        className="absolute left-0 top-[1.1rem] flex h-6 w-6 items-center justify-center rounded-full text-sm tabular-nums"
        style={{ backgroundColor: 'var(--bg-tertiary)', color: supporting ? 'var(--text-tertiary)' : 'var(--text-primary)' }}
      >
        {numbered ? index + 1 : ''}
      </span>
      <div className="min-w-0 sm:pt-0.5"><StopMeta stop={stop} supporting={supporting} /></div>
      <div className="min-w-0 sm:col-start-2 sm:row-start-1">
        <h4 className={`${supporting ? 'text-base' : 'text-[1.0625rem]'} font-medium leading-snug`} style={{ color: 'var(--text-primary)' }}>
          {stop.name}
          {titleAction}
        </h4>
        {groundedPlaceType(stop) && <p className="mt-1 text-sm text-[var(--text-tertiary)]">{groundedPlaceType(stop)}</p>}
        {copy.note ? <p className={`mt-1 leading-relaxed ${supporting ? 'text-sm' : 'text-[0.9375rem]'}`} style={{ color: 'var(--text-secondary)' }}>{copy.note}</p> : null}
        {copy.why ? <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>{copy.why}</p> : null}
        <ItineraryRequirements requirements={stop.requirements} compact />
        {alternatives.length ? (
          <div className="mt-3">
            <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>Backup if this fails</p>
            <div className="mt-1 space-y-1">
              {alternatives.map((item, alternativeIndex) => {
                const value = typeof item === 'string' ? { name: item } : item;
                return (
                  <p key={`${value.name}-${alternativeIndex}`} className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{value.name}</span>
                    {value.note ? ` — ${value.note}` : ''}
                  </p>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function ItineraryOvernightBase({ location }) {
  if (!String(location || '').trim()) return null;
  return (
    <footer className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t pt-3.5" style={{ borderColor: 'var(--border)' }}>
      <p className="shrink-0 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>Stay</p>
      <p className="min-w-0 flex-1 text-[0.9375rem] font-medium leading-snug break-words" style={{ color: 'var(--text-primary)' }}>{location}</p>
    </footer>
  );
}

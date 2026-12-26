/** Turns the pre-generated daily feed into what Home shows. Anything missing stays missing. */

const LINE_MARKER = /^(?:[-•*]\s+|\d+[.)]\s+|["',\]\s]+)+/;
const FENCE_LINES = new Set(['```json', '```', '[', ']']);

const isValidTimeZone = (value) => {
  if (!value || typeof value !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

export const formatAstroTime = (value, timezone) => {
  if (!value || value === '—') return null;
  if (typeof value === 'string' && /\bAM\b|\bPM\b/i.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    ...(isValidTimeZone(timezone) ? { timeZone: timezone } : {}),
  });
};

export const formatTimezoneLabel = (timezone) => {
  if (!timezone || timezone === 'Local Time') return null;
  if (!isValidTimeZone(timezone)) return timezone;
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'short' }).formatToParts(new Date());
  return parts.find((part) => part.type === 'timeZoneName')?.value || null;
};

/** Sky is dark enough about 90 minutes after sunset. */
export const bestStargazingTime = (sunset) => {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(sunset || '');
  if (!match) return null;
  const [, hour, minute, half] = match;
  const total = ((Number(hour) % 12) + (half.toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(minute) + 90;
  const hour24 = Math.floor(total / 60) % 24;
  return `${hour24 % 12 || 12}:${String(total % 60).padStart(2, '0')} ${hour24 >= 12 ? 'PM' : 'AM'}`;
};

/** The writer returns a JSON list, a fenced JSON list, or plain lines. */
const splitLines = (value) => {
  if (Array.isArray(value)) return value.flatMap(splitLines);
  if (typeof value !== 'string' || !value.trim()) return [];
  const text = value.trim();
  const candidates = [text, text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim()];
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start !== -1 && end > start) candidates.push(text.slice(start, end + 1));
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed)) return parsed.filter((item) => typeof item === 'string');
    } catch {
      // Not JSON: read it as plain lines below.
    }
  }
  return text.split('\n').filter((line) => !FENCE_LINES.has(line.trim()));
};

/** Clean lines without list markers, repeats, or text written around missing data ("Unknown°F"). */
export const toLines = (...values) => {
  const seen = new Set();
  return values.flatMap(splitLines).map((line) => line.trim().replace(LINE_MARKER, '').trim()).filter((line) => {
    if (!line || /\bUnknown\b/.test(line)) return false;
    const key = line.toLowerCase().replace(/[^\w\s]/g, '').split(/\s+/).filter(Boolean).slice(0, 8).join(' ');
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** "Label: text" into its two halves; label is null when the line has none. */
export const splitLabel = (line) => {
  const text = line.replace(/\*\*(.*?)\*\*/g, '$1');
  const colon = text.indexOf(':');
  if (colon <= 0 || colon >= 48 || /\d$/.test(text.slice(0, colon))) return { label: null, body: text };
  return { label: text.slice(0, colon).trim(), body: text.slice(colon + 1).trim() };
};

/** The server fills these in when a provider fails. They aren't about the park, so they aren't shown. */
const PLACEHOLDER_SUN = [['6:30 AM', '6:30 PM'], ['7:00 AM', '6:00 PM']];
const PLACEHOLDER_IMAGE = '/background1.png';
const DEFAULT_VISIBILITY_MILES = 10; // a real reading stops at 6

const readWeather = (raw) => {
  if (!raw || raw.source === 'error' || raw.rawResponse?.source === 'fallback') return null;
  return raw.processedData?.current || raw.rawResponse?.current || null;
};

const readSun = (raw) => {
  if (!raw) return {};
  const { localTimes, processedData, rawResponse } = raw;
  const timezone = localTimes?.timezone || raw.timezone;
  const sunrise = formatAstroTime(localTimes?.sunrise || processedData?.sunrise || rawResponse?.results?.sunrise, timezone);
  const sunset = formatAstroTime(localTimes?.sunset || processedData?.sunset || rawResponse?.results?.sunset, timezone);
  if (PLACEHOLDER_SUN.some(([rise, set]) => rise === sunrise && set === sunset)) return { placeholder: true };
  return { sunrise, sunset, timezone: sunrise || sunset ? formatTimezoneLabel(timezone) : null };
};

export function readConditions(feed) {
  const weather = readWeather(feed?.rawWeatherData);
  const { sunrise, sunset, timezone, placeholder } = readSun(feed?.rawAstroData);
  const moon = feed?.rawAstroData?.moonPhase || (placeholder ? null : feed?.astroData?.moonPhase);
  const temperature = weather?.temperature ?? null;
  const condition = weather?.condition || null;
  return {
    temperature: temperature == null ? null : `${Math.round(temperature)}°F`,
    summary: [
      condition && condition.charAt(0).toUpperCase() + condition.slice(1),
      temperature != null && `${Math.round((temperature - 32) * (5 / 9))}°C`,
    ].filter(Boolean).join(', '),
    facts: [
      ['Sunrise', sunrise],
      ['Sunset', sunset],
      ['Best stargazing', bestStargazingTime(sunset)],
      ['Moon', moon && String(moon)],
      ['Wind', weather?.windSpeed != null && `${Math.round(weather.windSpeed)} mph`],
      ['Humidity', weather?.humidity != null && `${Math.round(weather.humidity)}%`],
      ['Visibility', weather?.visibility != null && weather.visibility < DEFAULT_VISIBILITY_MILES && `${Math.round(weather.visibility)} mi`],
      ['Timezone', timezone],
    ].filter(([, value]) => value),
  };
}

export const readParkImage = (park) => (park?.image && park.image !== PLACEHOLDER_IMAGE ? park.image : null);

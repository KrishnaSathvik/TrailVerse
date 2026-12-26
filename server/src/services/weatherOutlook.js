'use strict';

/**
 * The days ahead for one place. OpenWeather's free feed covers the next few
 * days; the National Weather Service adds the days after that, up to about a
 * week, for places in the U.S. Every figure comes from one of the two.
 *
 * No snow depths: OpenWeather doesn't say whether its snow figure is depth or
 * water, and the National Weather Service's API gives far larger depths than
 * its own forecast pages do (Yosemite, Dec 26, 2026: 58 to 64 inches in a day,
 * where the page gave none).
 */

const axios = require('axios');

const NWS_ORIGIN = 'https://api.weather.gov';
// The National Weather Service asks every caller to name itself.
const NWS_HEADERS = Object.freeze({
  'User-Agent': 'TrailVerse (www.nationalparksexplorerusa.com)',
  Accept: 'application/geo+json',
});
const NWS_TIMEOUT_MS = 4000; // for both of its requests together
const NWS_RETRY_MS = 700;
const FORECAST_MIN_SLOTS = 6; // of 8 a day: OpenWeather sends one reading every 3 hours
const MAX_DAYS = 7;
const MM_PER_INCH = 25.4;

/**
 * Daily figures from OpenWeather's 3-hour readings, on the place's own
 * calendar. A day with too few readings (what is left of today, or the last
 * day) is left out: its high and low would not be that day's.
 */
function dailyForecast(forecast) {
  const readings = Array.isArray(forecast?.list) ? forecast.list : [];
  const offsetSeconds = Number(forecast?.city?.timezone) || 0;
  const days = new Map();
  for (const reading of readings) {
    const temp = reading?.main?.temp;
    if (!Number.isFinite(reading?.dt) || !Number.isFinite(temp)) continue;
    const local = new Date((reading.dt + offsetSeconds) * 1000);
    const date = local.toISOString().slice(0, 10);
    const day = days.get(date) || { temps: [], conditions: [], chances: [], rainMm: 0, snow: false };
    day.temps.push(temp);
    if (Number.isFinite(reading.pop)) day.chances.push(reading.pop);
    day.rainMm += Number(reading.rain?.['3h']) || 0;
    if (Number(reading.snow?.['3h']) > 0) day.snow = true;
    const hour = local.getUTCHours();
    const description = reading.weather?.[0]?.description;
    if (description && hour >= 6 && hour < 21) day.conditions.push(description);
    days.set(date, day);
  }
  return [...days].filter(([, day]) => day.temps.length >= FORECAST_MIN_SLOTS).map(([date, day]) => {
    const counts = new Map();
    for (const name of day.conditions) counts.set(name, (counts.get(name) || 0) + 1);
    const description = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    return {
      date,
      highF: Math.round(Math.max(...day.temps)),
      lowF: Math.round(Math.min(...day.temps)),
      description,
      precipChance: day.chances.length ? Math.round(Math.max(...day.chances) * 100) : null,
      rainIn: Math.round((day.rainMm / MM_PER_INCH) * 100) / 100,
      snow: day.snow,
    };
  });
}

/** National Weather Service half-days as whole days. A day without its daytime half is left out. */
function daysFromPeriods(periods) {
  const days = new Map();
  for (const period of Array.isArray(periods) ? periods : []) {
    const date = String(period?.startTime || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || period.temperatureUnit !== 'F' || !Number.isFinite(period.temperature)) continue;
    const half = period.isDaytime ? 'day' : 'night';
    const day = days.get(date) || {};
    // The hours after midnight come as a night of their own, before that date's day.
    if (half === 'day' || !day.night || day.day) day[half] = period;
    days.set(date, day);
  }
  return [...days].filter(([, day]) => day.day).map(([date, day]) => {
    const night = day.night && day.night.startTime > day.day.startTime ? day.night : null;
    const halves = [day.day, night].filter(Boolean);
    const chances = halves.map(period => period.probabilityOfPrecipitation?.value).filter(Number.isFinite);
    return {
      date,
      highF: day.day.temperature,
      lowF: night ? night.temperature : null,
      description: day.day.shortForecast || null,
      // A sunny day can have a snowy night, and the chance above counts both.
      night: (night?.shortForecast !== day.day.shortForecast && night?.shortForecast) || null,
      precipChance: chances.length ? Math.max(...chances) : null,
    };
  });
}

/** The National Weather Service forecast for a U.S. point. Throws when there is none. */
async function fetchNwsDays(latitude, longitude) {
  const signal = AbortSignal.timeout(NWS_TIMEOUT_MS);
  const request = url => axios.get(url, { headers: NWS_HEADERS, timeout: NWS_TIMEOUT_MS, signal });
  // It turns away requests that come close together, and often answers the next one.
  const get = url => request(url).catch(async (error) => {
    if (error.response?.status === 404) throw error;
    await new Promise(resolve => setTimeout(resolve, NWS_RETRY_MS));
    return request(url);
  });
  // It refuses more than four decimals, and trailing zeros.
  const point = [latitude, longitude].map(value => Number(Number(value).toFixed(4))).join(',');
  const { data: place } = await get(`${NWS_ORIGIN}/points/${point}`);
  const url = String(place?.properties?.forecast || '');
  if (!url.startsWith(`${NWS_ORIGIN}/`)) throw new Error('No National Weather Service forecast for this point');
  const { data } = await get(url);
  const days = daysFromPeriods(data?.properties?.periods);
  if (!days.length) throw new Error('Empty National Weather Service forecast');
  return days;
}

/**
 * One list of days, OpenWeather's first. The National Weather Service fills the
 * dates OpenWeather lacks. On the others, the higher chance of rain or snow counts,
 * and the night's words are added when its chance is the higher one.
 */
function mergeDays(openWeatherDays, nwsDays) {
  const byDate = new Map((nwsDays || []).map(day => [day.date, day]));
  const first = (openWeatherDays || []).map((day) => {
    const other = byDate.get(day.date);
    if (!other) return day;
    const chances = [day.precipChance, other.precipChance].filter(Number.isFinite);
    return {
      ...day,
      precipChance: chances.length ? Math.max(...chances) : null,
      ...(other.night && other.precipChance > (day.precipChance ?? -1) && { night: other.night }),
    };
  });
  const dates = new Set(first.map(day => day.date));
  const rest = (nwsDays || []).filter(day => !dates.has(day.date)).map(day => ({ ...day, source: 'nws' }));
  return [...first, ...rest].sort((a, b) => a.date.localeCompare(b.date)).slice(0, MAX_DAYS);
}

const dayName = date => new Date(`${date}T12:00:00Z`)
  .toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

const TOO_WARM_FOR_SNOW_F = 45;

/** "40% chance of rain or snow, about 0.12 in of rain, snow possible" */
function precipitation(day) {
  const parts = [];
  const rainOnly = !day.snow && (day.lowF ?? day.highF) >= TOO_WARM_FOR_SNOW_F && !/snow/i.test(`${day.description} ${day.night}`);
  if (Number.isFinite(day.precipChance)) parts.push(`${day.precipChance}% chance of ${rainOnly ? 'rain' : 'rain or snow'}`);
  if (day.rainIn >= 0.01) parts.push(`about ${day.rainIn} in of rain`);
  if (day.snow) parts.push('snow possible');
  if (day.night) parts.push(`at night: ${day.night}`);
  return parts.join(', ');
}

/** The days ahead for a spoken answer, with where the forecast ends. */
function forecastText(days) {
  if (!days?.length) return '';
  const lines = days.map((day) => {
    const temps = Number.isFinite(day.lowF) ? `high ${day.highF}°F, low ${day.lowF}°F` : `high ${day.highF}°F`;
    return [`${dayName(day.date)} (${day.date}): ${temps}`, day.description, precipitation(day)].filter(Boolean).join(', ');
  });
  const sources = [...new Set(days.map(day => (day.source === 'nws' ? 'the National Weather Service' : 'OpenWeather')))];
  return `Forecast:\n${lines.join('\n')}\n`
    + `The forecast ends on ${dayName(days[days.length - 1].date)}. Give the days above that fit the question and say where the forecast ends. `
    + `There is no forecast after that day: say only what is usual for the season, and call it usual.\nSource: ${sources.join(' and ')}.`;
}

module.exports = {
  NWS_HEADERS,
  dailyForecast,
  daysFromPeriods,
  fetchNwsDays,
  forecastText,
  mergeDays,
};

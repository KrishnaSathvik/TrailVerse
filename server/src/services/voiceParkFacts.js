'use strict';

/**
 * Park facts for a spoken answer. A check that could not run is said to have
 * failed: it is never spoken as "no alerts" or as an estimated temperature.
 */

const ALERTS_CHECK_FAILED = 'Alerts: the check failed just now, so alerts and closures are unknown. Say so; do not say there are none.';
const WEATHER_CHECK_FAILED = 'Weather: the check failed just now, so current weather is unknown. Say so; do not estimate it.';

/** The alerts list, or null when the check failed. */
function checkedAlerts(settled) {
  return settled?.status === 'fulfilled' && Array.isArray(settled.value) ? settled.value : null;
}

/** A real weather reading, or null. The weather service's own stand-in is an estimate, not a reading. */
function checkedWeather(settled) {
  const weather = settled?.status === 'fulfilled' ? settled.value : null;
  return weather && weather.source !== 'fallback' ? weather : null;
}

function forecastLine(days) {
  return days.slice(0, 5)
    .map(day => `${day.date}: ${day.highF}°/${day.lowF}°${day.description ? ` ${day.description}` : ''}`)
    .join(' | ');
}

module.exports = {
  ALERTS_CHECK_FAILED,
  WEATHER_CHECK_FAILED,
  checkedAlerts,
  checkedWeather,
  forecastLine,
};

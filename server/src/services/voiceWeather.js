'use strict';

/**
 * Weather for a spoken answer, for any place in the U.S.: a town, a state park
 * or a park site. The public MCP tools only know National Park Service sites.
 */

const enhancedParkService = require('./enhancedParkService');
const {
  extractExplicitRegionFromPlaceText, geocodeCandidatesWithOpenMeteo, geocodePlace, normalizeRegionList,
} = require('./geocodePlaceService');
const { isUsJurisdiction } = require('../utils/usPlanGeography');
const { WEATHER_CHECK_FAILED } = require('./voiceParkFacts');
const { forecastText } = require('./weatherOutlook');

const VOICE_WEATHER_TOOL = Object.freeze({
  name: 'get_weather',
  description: 'Current weather and the forecast for up to a week, with the chance of rain or snow, for any place in the United States: a town, a state park, a national forest or a national park. Use it for every weather question about a place that is not a National Park Service site, and for a question that is only about weather.',
  parameters: {
    type: 'object',
    properties: {
      place: { type: 'string', description: 'The place with its state, e.g. "Moab, Utah" or "Custer State Park, South Dakota". Never a date or a whole question.' },
      latitude: { type: 'number', description: 'Only for the traveler\'s own location, when the session gives it' },
      longitude: { type: 'number', description: 'Only for the traveler\'s own location, when the session gives it' },
    },
  },
});

/** The weather in words, or what could not be checked. */
function weatherText(name, weather) {
  const forecast = forecastText(weather?.forecast);
  const { current } = weather || {};
  if (!current && !forecast) {
    return `${name}: the weather check failed just now. Say it could not be checked, and that weather.gov has the forecast. Do not estimate it.`;
  }
  const now = current
    ? `Now: ${current.temp}°F, ${current.condition}, wind ${current.windSpeed} mph.`
    : WEATHER_CHECK_FAILED;
  return `Weather for ${name}.\n${now}\n${forecast || 'The forecast could not be checked just now. Say so.'}`;
}

// Small enough for one forecast, or better known as a city.
const REGIONS_WITH_ONE_FORECAST = new Set(['ny', 'dc', 'vi', 'gu', 'as', 'mp']);
// The first place search only covers the states, so a territory's towns come from the second one.
const TERRITORIES = new Set(['pr', 'vi', 'gu', 'as', 'mp']);
function isWholeState(place) {
  const code = place.includes(',') ? null : normalizeRegionList(place)[0]?.code;
  return Boolean(code) && !REGIONS_WITH_ONE_FORECAST.has(code);
}

/** Where a spoken place name is, or the words to say when that isn't clear. */
async function locate({ place, latitude, longitude }) {
  const name = String(place || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (name.length < 2) {
    const lat = Number(latitude);
    const lon = Number(longitude);
    const given = latitude != null && longitude != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    return given ? { name: 'the traveler\'s location', lat, lon } : { ask: 'No place was given. Ask which town or park they mean.' };
  }
  if (isWholeState(name)) return { ask: `${name} is a whole state. Ask which town or park in it they mean.` };
  let found;
  try {
    const territory = TERRITORIES.has(extractExplicitRegionFromPlaceText(name)?.code);
    found = await geocodePlace(name, {
      reportFailure: true,
      ...(territory && { geocodeCandidates: (query, { signal }) => geocodeCandidatesWithOpenMeteo(query, signal) }),
    });
  } catch {
    return { ask: `The place lookup for "${name}" failed just now. Say the weather could not be checked.` };
  }
  if (!found || /^(united states|usa)$/i.test(found.name || '') || (found.countryCode && !isUsJurisdiction(found.countryCode))) {
    return { ask: `No U.S. place matched "${name}". Say so, and ask for the nearest town.` };
  }
  return { name: found.name ? `${name} (found as: ${found.name})` : name, lat: found.lat, lon: found.lon, noState: !name.includes(',') };
}

async function voiceWeather(args = {}) {
  const spot = await locate(args || {});
  if (spot.ask) {
    console.log('[Voice] Weather lookup', { found: false });
    return spot.ask;
  }
  const weather = await enhancedParkService.getWeatherOutlook({ latitude: spot.lat, longitude: spot.lon }).catch(() => null);
  const checked = weather?.source === 'fallback' ? null : weather;
  console.log('[Voice] Weather lookup', { found: true, current: Boolean(checked?.current), days: checked?.forecast?.length || 0 });
  const text = weatherText(spot.name, checked);
  return spot.noState ? `${text}\nThey named no state, so say which state this place is in.` : text;
}

module.exports = { VOICE_WEATHER_TOOL, voiceWeather, weatherText };

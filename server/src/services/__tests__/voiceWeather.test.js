jest.mock('../enhancedParkService', () => ({ getWeatherOutlook: jest.fn() }));
jest.mock('../geocodePlaceService', () => ({ geocodePlace: jest.fn(), geocodeCandidatesWithOpenMeteo: jest.fn(), extractExplicitRegionFromPlaceText: place => (/Puerto Rico/.test(place) ? { code: 'pr' } : null), normalizeRegionList: value => [{ code: { utah: 'ut', guam: 'gu' }[String(value).toLowerCase()] }] }));
const service = require('../enhancedParkService');
const { geocodeCandidatesWithOpenMeteo, geocodePlace } = require('../geocodePlaceService');
const { VOICE_WEATHER_TOOL, voiceWeather } = require('../voiceWeather');

const day = { date: '2026-12-28', highF: 41, lowF: 25, description: 'clear sky', precipChance: 10, rainIn: 0, snow: false };
let log;
beforeEach(() => { jest.clearAllMocks(); log = jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => log.mockRestore());

test('answers for a town or a state park, with the place that was found', async () => {
  geocodePlace.mockResolvedValue({ name: 'Moab, UT, USA', lat: 38.57, lon: -109.55, countryCode: 'US' });
  service.getWeatherOutlook.mockResolvedValue({ current: { temp: 41, condition: 'clear sky', windSpeed: 5 }, forecast: [day] });
  const text = await voiceWeather({ place: '  Moab,  Utah ' });
  expect(geocodePlace.mock.calls[0][0]).toBe('Moab, Utah');
  expect(service.getWeatherOutlook).toHaveBeenCalledWith({ latitude: 38.57, longitude: -109.55 });
  expect(text).toContain('Moab, UT, USA');
  expect(text).toContain('Now: 41°F, clear sky, wind 5 mph.');
  expect(text).toContain('The forecast ends on Mon, Dec 28.');
  expect(JSON.stringify(log.mock.calls)).not.toContain('Moab');
  expect(text).not.toMatch(/named no state/);
  expect(await voiceWeather({ place: 'Moab' })).toMatch(/say which state/);
});

test('a failed check is said as failed and an estimate is never used', async () => {
  geocodePlace.mockResolvedValue({ name: 'Moab, UT, USA', lat: 38.57, lon: -109.55 });
  service.getWeatherOutlook.mockResolvedValue({ current: { temp: 60 }, source: 'fallback' });
  expect(await voiceWeather({ place: 'Moab, Utah' })).toMatch(/check failed just now/);
  service.getWeatherOutlook.mockRejectedValue(new Error('down'));
  expect(await voiceWeather({ place: 'Moab, Utah' })).toMatch(/check failed just now/);
  service.getWeatherOutlook.mockResolvedValue({ current: null, forecast: [day] });
  const partial = await voiceWeather({ place: 'Moab, Utah' });
  expect(partial).toMatch(/Current weather: the check failed/);
  expect(partial).toContain('high 41°F');
  geocodePlace.mockRejectedValue(new Error('down'));
  expect(await voiceWeather({ place: 'Moab, Utah' })).toMatch(/place lookup .* failed/);
});

test('asks instead of guessing when the place is missing, abroad, unknown or a whole state', async () => {
  expect(await voiceWeather({})).toMatch(/Ask which town or park/);
  expect(await voiceWeather({ place: 'Utah' })).toMatch(/whole state/);
  expect(geocodePlace).not.toHaveBeenCalled();
  geocodePlace.mockResolvedValue(null);
  expect(await voiceWeather({ place: 'Nowhere at all' })).toMatch(/No U.S. place matched/);
  geocodePlace.mockResolvedValue({ name: 'Banff, Alberta, Canada', lat: 51, lon: -115, countryCode: 'CA' });
  expect(await voiceWeather({ place: 'Banff' })).toMatch(/No U.S. place matched/);
  expect(service.getWeatherOutlook).not.toHaveBeenCalled();
});

test('a town in a U.S. territory uses the place search that covers it', async () => {
  geocodePlace.mockResolvedValue({ name: 'San Juan, San Juan, Puerto Rico', lat: 18.46, lon: -66.1, countryCode: 'PR' });
  service.getWeatherOutlook.mockResolvedValue({ current: null, forecast: [day] });
  expect(await voiceWeather({ place: 'San Juan, Puerto Rico' })).toContain('San Juan');
  await geocodePlace.mock.calls[0][1].geocodeCandidates('San Juan, Puerto Rico', {});
  expect(geocodeCandidatesWithOpenMeteo).toHaveBeenCalledTimes(1);
  await voiceWeather({ place: 'Moab, Utah' });
  expect(geocodePlace.mock.calls[1][1].geocodeCandidates).toBeUndefined();
});

test('the traveler\'s own location works without a place name', async () => {
  service.getWeatherOutlook.mockResolvedValue({ current: null, forecast: [day] });
  expect(await voiceWeather({ latitude: 38.5, longitude: -92.1 })).toContain('the traveler\'s location');
  expect(VOICE_WEATHER_TOOL.parameters.properties.place.description).toMatch(/Never a date/);
});

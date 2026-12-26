const {
  ALERTS_CHECK_FAILED, WEATHER_CHECK_FAILED, checkedAlerts, checkedWeather, forecastLine,
} = require('../voiceParkFacts');

const ok = value => ({ status: 'fulfilled', value });
const failed = { status: 'rejected', reason: new Error('down') };

test('a failed alerts check is not an empty list', () => {
  expect(checkedAlerts(failed)).toBeNull();
  expect(checkedAlerts(ok([]))).toEqual([]);
  expect(ALERTS_CHECK_FAILED).toMatch(/unknown/);
});

test('an estimated temperature is not a reading', () => {
  expect(checkedWeather(ok({ source: 'fallback', current: { temp: 60 } }))).toBeNull();
  expect(checkedWeather(failed)).toBeNull();
  expect(checkedWeather(ok(null))).toBeNull();
  expect(checkedWeather(ok({ current: { temp: 29 } }))).toEqual({ current: { temp: 29 } });
  expect(WEATHER_CHECK_FAILED).toMatch(/do not estimate/);
});

test('the forecast reads as one line a day', () => {
  expect(forecastLine([
    { date: '2026-12-27', highF: 38, lowF: 21, description: 'light snow' },
    { date: '2026-12-28', highF: 41, lowF: 25, description: null },
  ])).toBe('2026-12-27: 38°/21° light snow | 2026-12-28: 41°/25°');
});

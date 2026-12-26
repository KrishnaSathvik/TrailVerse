jest.mock('axios', () => ({ get: jest.fn() }));
const axios = require('axios');
const { NWS_HEADERS, dailyForecast, daysFromPeriods, fetchNwsDays, forecastText, mergeDays } = require('../weatherOutlook');

const reading = (hour, extra = {}) => ({
  dt: Date.UTC(2026, 11, 28, hour) / 1000, main: { temp: 30 + hour }, weather: [{ description: 'light rain' }], ...extra,
});
const period = (startTime, isDaytime, temperature, extra = {}) => ({
  startTime, isDaytime, temperature, temperatureUnit: 'F', shortForecast: 'Chance Snow',
  probabilityOfPrecipitation: { value: 20 }, detailedForecast: 'Partly sunny.', ...extra,
});

beforeEach(() => jest.clearAllMocks());

test('OpenWeather days carry the highest chance and the rain, and only say that it snows', () => {
  const list = [0, 3, 6, 9, 12, 15, 18, 21].map(hour => reading(hour));
  list[3] = reading(9, { pop: 0.42, rain: { '3h': 2.54 } });
  list[4] = reading(12, { pop: 0.8, rain: { '3h': 2.54 }, snow: { '3h': 1 } });
  const [day] = dailyForecast({ city: { timezone: 0 }, list });
  expect(day).toEqual({
    date: '2026-12-28', highF: 51, lowF: 30, description: 'light rain', precipChance: 80, rainIn: 0.2, snow: true,
  });
});

test('National Weather Service half-days become days, without its snow depths', () => {
  const days = daysFromPeriods([
    period('2026-12-30T18:00:00-07:00', false, 12),
    period('2026-12-31T06:00:00-07:00', true, 33, { shortForecast: 'Sunny' }),
    period('2026-12-31T18:00:00-07:00', false, 15, {
      probabilityOfPrecipitation: { value: 70 },
      detailedForecast: 'Snow likely before 11pm. New snow accumulation of around 0.5 inches possible.',
    }),
    period('2027-01-01T06:00:00-07:00', true, 35, { probabilityOfPrecipitation: { value: null } }),
  ]);
  expect(days).toEqual([
    { date: '2026-12-31', highF: 33, lowF: 15, description: 'Sunny', night: 'Chance Snow', precipChance: 70 },
    { date: '2027-01-01', highF: 35, lowF: null, description: 'Chance Snow', night: null, precipChance: null },
  ]);
});

test('the request names the site and nobody, and stays on the National Weather Service', async () => {
  axios.get
    .mockResolvedValueOnce({ data: { properties: { forecast: 'https://api.weather.gov/gridpoints/SLC/1,2/forecast' } } })
    .mockResolvedValueOnce({ data: { properties: { periods: [period('2026-12-31T06:00:00-07:00', true, 33)] } } });
  expect(await fetchNwsDays(37.29839254, -113.02650000)).toHaveLength(1);
  expect(axios.get.mock.calls[0][0]).toBe('https://api.weather.gov/points/37.2984,-113.0265');
  expect(axios.get.mock.calls[0][1].headers['User-Agent']).toMatch(/^TrailVerse/);
  expect(NWS_HEADERS['User-Agent']).not.toContain('@');

  axios.get.mockResolvedValueOnce({ data: { properties: { forecast: 'https://elsewhere.test/forecast' } } });
  await expect(fetchNwsDays(1, 2)).rejects.toThrow('No National Weather Service forecast');
  expect(axios.get).toHaveBeenCalledTimes(3);
});

test('a refused request is tried once more, and a place it does not cover is not', async () => {
  axios.get
    .mockRejectedValueOnce({ response: { status: 403 } })
    .mockResolvedValueOnce({ data: { properties: { forecast: 'https://api.weather.gov/f' } } })
    .mockResolvedValueOnce({ data: { properties: { periods: [period('2026-12-31T06:00:00-07:00', true, 33)] } } });
  expect(await fetchNwsDays(37.7, -119.6)).toHaveLength(1);
  expect(axios.get).toHaveBeenCalledTimes(3);
  axios.get.mockRejectedValueOnce({ response: { status: 404 } });
  await expect(fetchNwsDays(-14.2, -170.7)).rejects.toMatchObject({ response: { status: 404 } });
  expect(axios.get).toHaveBeenCalledTimes(4);
});

test('OpenWeather keeps its days and the National Weather Service adds the later ones, seven at most', () => {
  const near = ['28', '29'].map(d => ({ date: `2026-12-${d}`, highF: 40, lowF: 20, description: 'clear sky', precipChance: 0, rainIn: 0, snow: false }));
  const far = ['28', '29', '30', '31'].map(d => ({ date: `2026-12-${d}`, highF: 99, lowF: 9, description: 'Snow', precipChance: 60 }))
    .concat(['01', '02', '03', '04'].map(d => ({ date: `2027-01-${d}`, highF: 99, lowF: 9, description: 'Snow', precipChance: 60 })));
  const days = mergeDays(near, far);
  expect(days.map(day => day.highF)).toEqual([40, 40, 99, 99, 99, 99, 99]);
  // The same date: OpenWeather's temperatures, and the higher chance.
  expect(days[1]).toMatchObject({ highF: 40, precipChance: 60 });
  expect(mergeDays(near, [])).toEqual(near);
});

test('a wet night is named when it is the reason for the higher chance', () => {
  const sunny = { date: '2026-12-28', highF: 40, lowF: 20, description: 'clear sky', precipChance: 0, rainIn: 0, snow: false };
  const nws = { date: '2026-12-28', highF: 41, lowF: 19, description: 'Sunny', night: 'Snow Showers', precipChance: 80 };
  expect(forecastText(mergeDays([sunny], [nws]))).toContain('clear sky, 80% chance of rain or snow, at night: Snow Showers');
  expect(forecastText(mergeDays([{ ...sunny, precipChance: 90 }], [nws]))).not.toContain('at night');
});

test('the words give each day, where the forecast ends and where it came from', () => {
  const text = forecastText([
    { date: '2026-12-28', highF: 41, lowF: 25, description: 'light rain', precipChance: 40, rainIn: 0.12, snow: true },
    { date: '2027-01-01', highF: 35, lowF: null, description: 'Sunny', precipChance: null, source: 'nws' },
  ]);
  expect(text).toContain('Mon, Dec 28 (2026-12-28): high 41°F, low 25°F, light rain, 40% chance of rain or snow, about 0.12 in of rain, snow possible');
  expect(text).toContain('Fri, Jan 1 (2027-01-01): high 35°F, Sunny\n');
  expect(text).toContain('The forecast ends on Fri, Jan 1.');
  expect(text).toContain('OpenWeather and the National Weather Service');
  expect(forecastText([{ date: '2026-12-28', highF: 82, lowF: 79, description: 'light rain', precipChance: 38 }])).toMatch(/38% chance of rain\n/);
  expect(forecastText([])).toBe('');
});

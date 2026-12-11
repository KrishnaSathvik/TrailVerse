const {
  resolveTripWeatherWindow,
  resolveWeatherMode,
  estimateMonthlyClimate,
  buildEstimatedWeatherFacts,
} = require('../weatherEstimateService');

describe('weatherEstimateService', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'hrtime'] }).setSystemTime(new Date('2026-08-01T12:00:00Z')));
  afterEach(() => jest.useRealTimers());
  test('October Arches trip uses estimate mode', () => {
    const window = resolveTripWeatherWindow(
      { startDate: '2026-10-10', endDate: '2026-10-12' },
      'Plan a 3-day Arches road trip in October'
    );
    expect(window.month).toBe(10);
    expect(resolveWeatherMode(window)).toBe('estimate');
  });

  test('October Moab climate estimate is mild not summer-hot', () => {
    const { high, low } = estimateMonthlyClimate({
      lat: 38.68,
      lon: -109.57,
      month: 10,
      parkCode: 'arch',
    });
    expect(high).toBeGreaterThanOrEqual(65);
    expect(high).toBeLessThanOrEqual(78);
    expect(low).toBeLessThan(50);
  });

  test('June Moab climate estimate is hot', () => {
    const { high } = estimateMonthlyClimate({
      lat: 38.68,
      lon: -109.57,
      month: 6,
      parkCode: 'arch',
    });
    expect(high).toBeGreaterThanOrEqual(90);
  });

  test('estimate block labels itself clearly', () => {
    const result = buildEstimatedWeatherFacts({
      lat: 38.68,
      lon: -109.57,
      locationName: 'Moab / Arches area',
      parkCode: 'arch',
      tripDates: { startDate: '2026-10-10', endDate: '2026-10-12' },
      userMessage: 'Arches in October',
    });
    expect(result.mode).toBe('estimate');
    expect(result.text).toMatch(/CLIMATE ESTIMATE/i);
    expect(result.text).toMatch(/typically/i);
    expect(result.text).toMatch(/72°F/);
    expect(result.text).toMatch(/not a live forecast/i);
  });

  test('trip starting in 3 days uses live mode', () => {
    const soon = new Date();
    soon.setDate(soon.getDate() + 3);
    const iso = soon.toISOString().slice(0, 10);
    const window = resolveTripWeatherWindow({ startDate: iso, endDate: iso }, '');
    expect(resolveWeatherMode(window)).toBe('live');
  });

  test('month-only query uses estimate without exact dates', () => {
    const window = resolveTripWeatherWindow(null, 'weekend in October from Denver');
    expect(window.month).toBe(10);
    expect(resolveWeatherMode(window)).toBe('estimate');
  });
});

describe('resolveWeatherMode on the traveler calendar (fixed clock)', () => {
  const { resolveTripWeatherWindow: windowFor, resolveWeatherMode: modeFor } = require('../weatherEstimateService');
  // Thursday, December 10, 2026, 10:30 PM Central (already Dec 11 in UTC).
  const now = new Date('2026-12-11T04:30:00Z');
  const opts = { now, timeZone: 'America/Chicago' };

  test('a trip that ended last month gets the typical-month estimate, not a live forecast', () => {
    expect(modeFor(windowFor({ startDate: '2026-11-12', endDate: '2026-11-15' }), opts)).toBe('estimate');
    expect(modeFor(windowFor({ startDate: '2026-08-24', endDate: '2026-08-31' }), opts)).toBe('estimate');
  });

  test('a trip under way today keeps the live forecast', () => {
    expect(modeFor(windowFor({ startDate: '2026-12-08', endDate: '2026-12-12' }), opts)).toBe('live');
    // Ends today on the traveler's calendar, though UTC is already tomorrow.
    expect(modeFor(windowFor({ startDate: '2026-12-09', endDate: '2026-12-10' }), opts)).toBe('live');
  });

  test('a trip starting in 3 days is live; one starting in 6 days is an estimate', () => {
    expect(modeFor(windowFor({ startDate: '2026-12-13', endDate: '2026-12-15' }), opts)).toBe('live');
    expect(modeFor(windowFor({ startDate: '2026-12-16', endDate: '2026-12-18' }), opts)).toBe('estimate');
  });
});

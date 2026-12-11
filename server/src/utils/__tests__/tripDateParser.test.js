'use strict';

const { parseTripDatesFromMessage, resolveAstroWindow } = require('../tripDateParser');

describe('tripDateParser', () => {
  const ref = new Date('2026-06-21T12:00:00');

  test('parses July first week from trailing phrase', () => {
    const parsed = parseTripDatesFromMessage(
      'can I shoot astrophotography in Sierraville, CA? like July First week?',
      ref
    );
    expect(parsed).toEqual({
      startDate: '2026-07-01',
      endDate: '2026-07-07',
      numDays: 7,
      label: 'First week of July 2026',
      yearSource: 'inferred',
    });
  });

  test('parses first week of month form', () => {
    const parsed = parseTripDatesFromMessage('stargazing first week of August', ref);
    expect(parsed?.startDate).toBe('2026-08-01');
    expect(parsed?.endDate).toBe('2026-08-07');
  });

  test('shared resolver: missing year is the next upcoming occurrence; explicit and historical years stay', () => {
    const dec10 = new Date('2026-12-10T20:30:00Z');
    expect(parseTripDatesFromMessage('August 24–31', dec10, { timeZone: 'America/Chicago' }))
      .toMatchObject({ startDate: '2027-08-24', endDate: '2027-08-31', numDays: 8, yearSource: 'inferred' });
    expect(parseTripDatesFromMessage('Dec 30 to Jan 3', dec10, { timeZone: 'America/Chicago' }))
      .toMatchObject({ startDate: '2026-12-30', endDate: '2027-01-03', numDays: 5 });
    expect(parseTripDatesFromMessage('August 24–31, 2025', dec10)).toMatchObject({ startDate: '2025-08-24', yearSource: 'explicit' });
    expect(parseTripDatesFromMessage('We went August 24–31.', dec10)).toBeNull();
    expect(parseTripDatesFromMessage('a 5000 ft climb', dec10)).toBeNull();
  });

  test('astro window reads the traveler calendar, not the server day', () => {
    // 10:30 PM Central on Dec 10 is already Dec 11 in UTC: "December 11" has not passed for the traveler.
    const lateNight = new Date('2026-12-11T04:30:00Z');
    expect(resolveAstroWindow(null, 'stargazing December 10', lateNight, { timeZone: 'America/Chicago' }))
      .toMatchObject({ startDate: '2026-12-10' });
  });

  test('resolveAstroWindow prefers structured trip dates', () => {
    const window = resolveAstroWindow(
      { startDate: '2026-09-10', endDate: '2026-09-12' },
      'ignored message',
      ref
    );
    expect(window.startDate).toBe('2026-09-10');
    expect(window.endDate).toBe('2026-09-12');
  });
});

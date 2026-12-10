'use strict';

const { resolveTravelDates, currentDateLine, resolveTimeZone, travelerToday, FALLBACK_TIME_ZONE } = require('../travelDateResolution');

// Fixed clock: Thursday, December 10, 2026, 2:30 PM Central.
const NOW = new Date('2026-12-10T20:30:00Z');
const CHICAGO = 'America/Chicago';
const read = (text, { now = NOW, timeZone = CHICAGO } = {}) => resolveTravelDates({ text, now, timeZone }).readings;
const one = (text, options) => {
  const readings = read(text, options);
  expect(readings).toHaveLength(1);
  return readings[0];
};

describe('missing years resolve to the next upcoming occurrence (his table, Dec 10, 2026)', () => {
  test.each([
    ['August 24–31', '2027-08-24', '2027-08-31'],
    ['February 10–15', '2027-02-10', '2027-02-15'],
    ['December 20–25', '2026-12-20', '2026-12-25'],
  ])('%s', (text, startDate, endDate) => {
    expect(one(text)).toMatchObject({ startDate, endDate, yearSource: 'inferred', provisional: true, intent: 'upcoming', status: 'upcoming' });
  });

  test('August 2028 keeps the stated year', () => {
    expect(one('August 2028')).toMatchObject({ startDate: '2028-08-01', endDate: '2028-08-31', yearSource: 'explicit', provisional: false });
  });

  test('the Reddit-style Glacier post reads as August 2027, provisionally', () => {
    const reading = one('Heading to Glacier August 24-31 with my wife. Is Many Glacier or Apgar the better base?');
    expect(reading).toMatchObject({ startDate: '2027-08-24', endDate: '2027-08-31', days: 8, yearSource: 'inferred', provisional: true });
  });

  test('a range already under way keeps this year; one already over moves to next year', () => {
    expect(one('December 8–12')).toMatchObject({ startDate: '2026-12-08', endDate: '2026-12-12', status: 'ongoing' });
    expect(one('December 5–8')).toMatchObject({ startDate: '2027-12-05', endDate: '2027-12-08', status: 'upcoming' });
  });
});

describe('explicit years and historical trips stay intact', () => {
  test('an explicit past year is preserved even for a plan', () => {
    expect(one('Plan Glacier for Aug 24-31, 2025')).toMatchObject({ startDate: '2025-08-24', endDate: '2025-08-31', yearSource: 'explicit', status: 'past' });
  });

  test('an ISO start date from MCP is explicit, and flagged when already past', () => {
    expect(one('Plan a 3-day itinerary for Glacier starting 2026-08-24.')).toMatchObject({ startDate: '2026-08-24', yearSource: 'explicit', status: 'past' });
  });

  test('past-tense trips are never moved into the future', () => {
    expect(one('We went to Glacier August 24-31 and loved it.')).toMatchObject({ startDate: null, endDate: null, yearSource: 'unstated', intent: 'historical' });
    expect(one('Last August we camped at Many Glacier.')).toMatchObject({ startDate: null, intent: 'historical' });
    expect(one('We visited Aug 24–31, 2019.')).toMatchObject({ startDate: '2019-08-24', yearSource: 'explicit' });
  });

  test('mixed past and future wording is ambiguous: no year, upcoming reading only as a candidate', () => {
    expect(one('We visited Aug 24–31 and want to go again')).toMatchObject({ startDate: null, endDate: null, yearSource: 'unstated',
      intent: 'ambiguous', candidateStartDate: '2027-08-24', candidateEndDate: '2027-08-31' });
  });

  test('a year elsewhere in the message never sets an unrelated range', () => {
    const readings = read('August 24–31. We hiked there back in 2019.');
    expect(readings[0]).toMatchObject({ startDate: '2027-08-24', yearSource: 'inferred' });
  });
});

describe('ranges, leap years and unrelated numbers', () => {
  test('December 30 to January 3 spans two years', () => {
    expect(one('Dec 30 to Jan 3')).toMatchObject({ startDate: '2026-12-30', endDate: '2027-01-03', days: 5 });
    expect(one('Dec 30, 2027 - Jan 3')).toMatchObject({ startDate: '2027-12-30', endDate: '2028-01-03', yearSource: 'explicit' });
    expect(one('Dec 30 - Jan 3, 2028')).toMatchObject({ startDate: '2027-12-30', endDate: '2028-01-03', yearSource: 'explicit' });
  });

  test('a cross-year trip already under way on Jan 2 keeps last December', () => {
    expect(one('Dec 30 - Jan 3', { now: new Date('2027-01-02T18:00:00Z') })).toMatchObject({ startDate: '2026-12-30', endDate: '2027-01-03', status: 'ongoing' });
  });

  test('cross-month ranges are recognized', () => {
    expect(one('Aug 28 – Sep 3')).toMatchObject({ startDate: '2027-08-28', endDate: '2027-09-03', days: 7 });
    expect(one('24 Aug - 2 Sep')).toMatchObject({ startDate: '2027-08-24', endDate: '2027-09-02' });
  });

  test('Feb 29 goes to the next leap year; an invalid explicit date is ignored', () => {
    expect(one('Feb 29 - Mar 2')).toMatchObject({ startDate: '2028-02-29', endDate: '2028-03-02' });
    expect(read('Feb 29, 2027')).toEqual([]);
  });

  test('unrelated numbers are never years', () => {
    expect(one('A 5000 ft climb on Aug 24')).toMatchObject({ startDate: '2027-08-24', yearSource: 'inferred' });
    expect(one('Aug 24 2000 ft above the valley')).toMatchObject({ startDate: '2027-08-24', yearSource: 'inferred' });
    expect(read('Route 2028 has 5000 ft of climbing')).toEqual([]);
  });

  test('day-first and ordinal forms', () => {
    expect(one('24–31 August')).toMatchObject({ startDate: '2027-08-24', endDate: '2027-08-31' });
    expect(one('the 4th of July')).toMatchObject({ startDate: '2027-07-04' });
    expect(one('Aug 24th to 31st')).toMatchObject({ startDate: '2027-08-24', endDate: '2027-08-31' });
  });

  test('"may" and "march" as ordinary words are not months', () => {
    expect(read('This may be our only chance and we may 5 of us go')).toEqual([]);
    expect(one('may 24-31')).toMatchObject({ startDate: '2027-05-24' });
    expect(one('in may')).toMatchObject({ startDate: '2027-05-01' });
  });

  test('month windows and parts of a month', () => {
    expect(one('in August')).toMatchObject({ startDate: '2027-08-01', endDate: '2027-08-31', monthPart: 'whole' });
    expect(one('this December')).toMatchObject({ startDate: '2026-12-01', status: 'ongoing' });
    expect(one('next December')).toMatchObject({ startDate: '2027-12-01' });
    expect(one('first week of July')).toMatchObject({ startDate: '2027-07-01', endDate: '2027-07-07' });
    expect(one('July first week 2026')).toMatchObject({ startDate: '2026-07-01', yearSource: 'explicit', status: 'past' });
    expect(one('late Sept')).toMatchObject({ startDate: '2027-09-21', endDate: '2027-09-30' });
  });
});

describe('the traveler calendar, not the server UTC day', () => {
  test('a US evening past UTC midnight is still today for the traveler', () => {
    const lateNight = new Date('2026-12-11T04:30:00Z'); // 10:30 PM Central, Dec 10
    expect(travelerToday(lateNight, CHICAGO)).toBe('2026-12-10');
    expect(one('next weekend', { now: lateNight })).toMatchObject({ startDate: '2026-12-12', endDate: '2026-12-13', yearSource: 'relative' });
  });

  test('New Year\'s Eve in the Pacific zone is still 2026', () => {
    const nye = new Date('2027-01-01T04:30:00Z'); // 8:30 PM Pacific, Dec 31
    const pacific = { now: nye, timeZone: 'America/Los_Angeles' };
    expect(travelerToday(nye, 'America/Los_Angeles')).toBe('2026-12-31');
    expect(one('Dec 31 - Jan 2', pacific)).toMatchObject({ startDate: '2026-12-31', endDate: '2027-01-02', status: 'ongoing' });
    expect(one('December 20-25', pacific)).toMatchObject({ startDate: '2027-12-20' });
    // Eastern time reaches January 1, 2027 an hour later.
    expect(travelerToday(new Date('2027-01-01T05:30:00Z'), 'America/New_York')).toBe('2027-01-01');
    expect(travelerToday(nye, 'America/New_York')).toBe('2026-12-31');
  });

  test('Hawaii and Guam read the same instant on different days', () => {
    const instant = new Date('2026-12-10T12:00:00Z');
    expect(travelerToday(instant, 'Pacific/Honolulu')).toBe('2026-12-10');
    expect(travelerToday(instant, 'Pacific/Guam')).toBe('2026-12-10');
    expect(travelerToday(new Date('2026-12-10T15:00:00Z'), 'Pacific/Guam')).toBe('2026-12-11');
  });
});

describe('time zone: supplied when valid, otherwise a stated fallback', () => {
  test('a valid zone is the traveler\'s; anything else is the documented fallback', () => {
    expect(resolveTimeZone('America/Denver')).toEqual({ timeZone: 'America/Denver', source: 'traveler' });
    for (const bad of [undefined, null, '', 'Mars/Olympus', 42, 'x'.repeat(65)]) {
      expect(resolveTimeZone(bad)).toEqual({ timeZone: FALLBACK_TIME_ZONE, source: 'fallback' });
    }
    expect(resolveTravelDates({ text: 'Aug 24-31', now: NOW }).timeZoneSource).toBe('fallback');
  });

  test('the date line never presents a fallback as the traveler\'s zone', () => {
    expect(currentDateLine(NOW, CHICAGO)).toBe('Current date for the traveler: Thursday, December 10, 2026 (America/Chicago).');
    const fallback = currentDateLine(NOW, null);
    expect(fallback).toMatch(/^Current date: Thursday, December 10, 2026 in America\/New_York\./);
    expect(fallback).toMatch(/time zone was not provided; this is a fallback/);
    expect(fallback).not.toMatch(/for the traveler/);
  });
});

test('readings from several messages keep their order and mark the latest', () => {
  const r = resolveTravelDates({ texts: ['We are thinking about Glacier.', 'August 24–31 works best.'], now: NOW, timeZone: CHICAGO });
  expect(r.readings).toHaveLength(1);
  expect(r.readings[0]).toMatchObject({ messageIndex: 1, latestMessage: true, startDate: '2027-08-24' });
  expect(r).toMatchObject({ today: '2026-12-10', timeZone: CHICAGO, timeZoneSource: 'traveler' });
});

describe('voice reads the traveler calendar', () => {
  const { voiceDateContext } = require('../travelDateResolution');
  test('a Central evening past UTC midnight keeps Thursday, December 10 and its park hours', () => {
    const v = voiceDateContext(new Date('2026-12-11T04:30:00Z'), 'America/Chicago');
    expect(v.weekday).toBe('thursday');
    expect(v.text).toMatch(/^Current date for the traveler: Thursday, December 10, 2026 \(America\/Chicago\)\. Season: winter\./);
    expect(v.text).toMatch(/next occurrence when the traveler is planning upcoming travel/);
  });
  test('without a zone, voice states the fallback instead of claiming the traveler\'s zone', () => {
    const v = voiceDateContext(new Date('2026-12-11T04:30:00Z'));
    expect(v.text).toMatch(/^Current date: Wednesday|^Current date: Thursday/);
    expect(v.text).toMatch(/time zone was not provided; this is a fallback/);
  });
});

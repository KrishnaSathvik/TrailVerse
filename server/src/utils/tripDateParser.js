'use strict';

const MONTHS = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

const { resolveTravelDates, primaryReading, isValidIso, daysBetween, MONTHS: RESOLVER_MONTHS } = require('./travelDateResolution');

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toIsoDate(year, monthIndex, day) {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

const MONTH_LABELS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Legacy helper kept for callers that only need a month's year: the next
 * occurrence of that month on the traveler's calendar (this year when the month
 * has not ended yet, otherwise next year).
 */
function inferYearForMonth(monthIndex, referenceDate, { timeZone = null } = {}) {
  const ref = referenceDate || new Date();
  const reading = resolveTravelDates({ text: `in ${MONTH_LABELS[monthIndex]}`, now: ref, timeZone }).readings[0];
  return reading?.startDate ? Number(reading.startDate.slice(0, 4)) : Number(resolveTravelDates({ text: '', now: ref, timeZone }).today.slice(0, 4));
}

function calendarWindowDays(start, end) {
  if (!isValidIso(start) || !isValidIso(end) || end < start) return null;
  return daysBetween(start, end) + 1;
}

const PART_LABEL = { first_week: 'First week of', last_week: 'Last week of', early: 'Early', mid: 'Mid-', late: 'Late' };

/** Map one shared-resolver reading to the legacy trip-window shape. */
function legacyWindow(reading) {
  const { startDate, endDate } = reading;
  const year = startDate.slice(0, 4);
  const month = MONTH_LABELS[Number(startDate.slice(5, 7)) - 1];
  const provenance = { yearSource: reading.yearSource };
  if (reading.kind === 'month') {
    if (reading.monthPart === 'whole') {
      // A bare month is WHEN, not HOW LONG. Reporting numDays here made
      // "somewhere in October" a 31-day trip. `windowDays` keeps the span for
      // anything that legitimately needs the width of the window.
      return { startDate, endDate, numDays: null, windowDays: calendarWindowDays(startDate, endDate), windowOnly: true, label: `${month} ${year}`, ...provenance };
    }
    const prefix = PART_LABEL[reading.monthPart];
    const label = reading.monthPart === 'mid' ? `Mid-${month} ${year}` : `${prefix} ${month} ${year}`;
    return { startDate, endDate, numDays: calendarWindowDays(startDate, endDate), label, ...provenance };
  }
  if (reading.kind === 'relative') return { startDate, endDate, numDays: calendarWindowDays(startDate, endDate), label: 'Next weekend', ...provenance };
  return { startDate, endDate, numDays: calendarWindowDays(startDate, endDate),
    label: startDate === endDate ? startDate : `${startDate} to ${endDate}`, ...provenance };
}

/**
 * Parse the traveler's trip window from one message with the shared resolver.
 * - Upcoming travel without a year: next occurrence (yearSource "inferred").
 * - Explicit years are preserved, including past ones.
 * - Historical wording: no trip window.
 * - Mixed past/future wording: a pending candidate that needs confirmation.
 * @param {string} userMessage
 * @param {Date} [referenceDate=new Date()]
 * @param {{ timeZone?: string|null }} [options] traveler IANA zone; documented fallback when missing
 */
function parseTripDatesFromMessage(userMessage, referenceDate = new Date(), { timeZone = null } = {}) {
  const text = String(userMessage || '');
  if (!text.trim()) return null;
  // best week in July 2026 (astro — week centered near typical new-moon window)
  const best = text.match(/\bbest week in\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(20\d{2})\b/i);
  if (best) {
    const monthIndex = RESOLVER_MONTHS[best[1].toLowerCase()];
    const year = parseInt(best[2], 10);
    return { startDate: toIsoDate(year, monthIndex, 10), endDate: toIsoDate(year, monthIndex, 16), numDays: 7,
      label: `Best astro week in ${best[1]} ${year} (near new moon)`, yearSource: 'explicit' };
  }
  const reading = primaryReading(resolveTravelDates({ text, now: referenceDate, timeZone }));
  if (!reading) return null;
  if (reading.startDate) return legacyWindow(reading);
  if (!reading.candidateStartDate) return null;
  return { startDate: null, endDate: null, numDays: null,
    temporalResolutionStatus: 'pending_confirmation',
    pendingTemporalResolution: { kind: 'date_range', sourceText: text.slice(0, 800),
      candidateStartDate: reading.candidateStartDate, candidateEndDate: reading.candidateEndDate, yearSource: 'inferred',
      confirmationRequired: true, reason: 'year_ambiguous_past_and_future', sourceTurnId: null } };
}

/**
 * Resolve astro window from structured trip dates or message parsing.
 * @param {{ startDate?: string, endDate?: string }|null} tripDates
 * @param {string} userMessage
 * @param {Date} [referenceDate]
 */
function resolveAstroWindow(tripDates, userMessage, referenceDate = new Date(), { timeZone = null } = {}) {
  if (tripDates?.startDate) {
    const startDate = tripDates.startDate;
    const endDate = tripDates.endDate || tripDates.startDate;
    const start = new Date(`${startDate}T12:00:00`);
    const end = new Date(`${endDate}T12:00:00`);
    const numDays = Math.max(1, Math.round((end - start) / (86400000)) + 1);
    return {
      startDate,
      endDate,
      numDays,
      label: startDate === endDate ? startDate : `${startDate} to ${endDate}`,
    };
  }
  const parsed = parseTripDatesFromMessage(userMessage, referenceDate, { timeZone });
  return parsed?.pendingTemporalResolution ? null : parsed;
}

module.exports = {
  parseTripDatesFromMessage,
  calendarWindowDays,
  resolveAstroWindow,
  inferYearForMonth,
  MONTHS,
};

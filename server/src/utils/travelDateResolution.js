'use strict';

/**
 * Shared travel-date resolution for Trailie.
 *
 * One deterministic reading of the dates a traveler wrote, used by the
 * model-first runtime (website and MCP share it), voice, the legacy parser and
 * the date-dependent research that still reads raw text (astronomy).
 *
 * Rules:
 * - "Today" is the traveler's calendar day in their IANA time zone, never the
 *   server's UTC day. Without a valid zone the documented fallback is used and
 *   reported as a fallback, never as the traveler's zone.
 * - A year the traveler attached to a date is kept exactly, even when it is in
 *   the past.
 * - A date without a year is read as the next occurrence that has not ended
 *   (provisional, yearSource "inferred") only when the traveler is talking about
 *   upcoming travel. Trailie is a trip planner, so a date with no past-tense
 *   wording around it is treated as upcoming travel.
 * - Historical wording ("we went Aug 24–31") leaves the year unstated. Wording
 *   that mixes past and future in the same clause is ambiguous: the year stays
 *   unstated and the upcoming reading is offered only as a candidate.
 * - Only a year written next to a date counts. Other numbers ("5000 ft", a
 *   year mentioned elsewhere in the message) never set a date's year.
 */

const FALLBACK_TIME_ZONE = 'America/New_York';

const MONTHS = {
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3, may: 4,
  june: 5, jun: 5, july: 6, jul: 6, august: 7, aug: 7, september: 8, sept: 8, sep: 8,
  october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11,
};
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];

const M = '(january|february|march|april|may|june|july|august|september|october|november|december|(?:sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\\.?)';
const D = '(\\d{1,2})(?:st|nd|rd|th)?';
// A year attached to a date: "Aug 24, 2027", "August 2028", "Aug 24-31 of 2027".
const Y = '(?:,?\\s*(?:of\\s+)?((?:19|20)\\d{2}))(?!\\d|[.,]\\d|\\s*(?:ft|feet|foot|m|meters?|mi|miles?|km|acres?|people|visitors)\\b)';
const SEP = '\\s*(?:-|–|—|to|through|thru|until|till)\\s*';
const NUM_GUARD = '(?![\\d:])';

const MAX_MENTIONS = 12;

// Past-tense travel wording near the date: the traveler is describing a trip that happened.
const HISTORICAL = /\b(went|visited|stayed|hiked|camped|drove|spent|got back|came back|returned|traveled|travelled|we were (?:in|at|there)|i was (?:in|at|there)|was there|were there|ago|back in|used to|last (?:year|summer|winter|spring|fall|autumn|month|time|trip)|trip report)\b/i;
// Words that place the same clause in the future.
const UPCOMING = /\b(plan|planning|going|go|heading|headed|will|booked|booking|reserve|reservation|want|wanting|hoping|thinking|considering|should|upcoming|next|again|coming up|help me|itinerary|recommend)\b|'ll\b|\?/i;

function resolveTimeZone(value) {
  if (typeof value === 'string' && value && value.length <= 64) {
    try {
      return { timeZone: new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone, source: 'traveler' };
    } catch { /* fall through to the documented fallback */ }
  }
  return { timeZone: FALLBACK_TIME_ZONE, source: 'fallback' };
}

function pad(n) { return String(n).padStart(2, '0'); }
function iso(year, monthIndex, day) { return `${year}-${pad(monthIndex + 1)}-${pad(day)}`; }
function isValidIso(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
function addDays(value, days) {
  const d = new Date(`${value}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function daysBetween(start, end) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000);
}
function daysInMonth(year, monthIndex) { return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate(); }

/** The traveler's calendar day (and weekday) for an instant, in a resolved zone. */
function zonedDay(instant, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  }).formatToParts(instant).map(p => [p.type, p.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { today: `${parts.year}-${parts.month}-${parts.day}`, year: Number(parts.year), monthIndex: Number(parts.month) - 1, weekday };
}

function travelerToday(instant = new Date(), timeZone = null) {
  return zonedDay(instant, resolveTimeZone(timeZone).timeZone).today;
}

/** One readable line for model context. Never presents a fallback zone as the traveler's. */
function currentDateLine(instant = new Date(), timeZone = null) {
  const zone = resolveTimeZone(timeZone);
  const day = new Intl.DateTimeFormat('en-US', { timeZone: zone.timeZone, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(instant);
  return zone.source === 'traveler'
    ? `Current date for the traveler: ${day} (${zone.timeZone}).`
    : `Current date: ${day} in ${zone.timeZone}. The traveler's time zone was not provided; this is a fallback, so their local date may differ by a day near midnight.`;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/**
 * Voice session date context on the traveler's calendar: the date line (fallback
 * stated as such), the season, the shared year rule, and the weekday key for
 * "today's hours".
 */
function voiceDateContext(instant = new Date(), timeZone = null) {
  const day = zonedDay(instant, resolveTimeZone(timeZone).timeZone);
  const m = day.monthIndex;
  const season = m >= 2 && m <= 4 ? 'spring' : m >= 5 && m <= 7 ? 'summer' : m >= 8 && m <= 10 ? 'fall' : 'winter';
  return {
    weekday: WEEKDAYS[day.weekday],
    text: `${currentDateLine(instant, timeZone)} Season: ${season}. Use this only for date-aware answers. `
      + 'A travel date without a year means its next occurrence when the traveler is planning upcoming travel; '
      + 'keep any year they state, and leave past trips as they describe them. '
      + "Do not assume the user is outdoors or currently experiencing that season's weather. Do not open with weather or seasonal greetings.",
  };
}

function monthIndexOf(token) { return MONTHS[String(token || '').toLowerCase().replace(/\.$/, '')] ?? null; }

function clauseAround(text, start, end) {
  const boundary = /[.;!?\n]|\bbut\b/gi;
  let from = 0, to = text.length, m;
  while ((m = boundary.exec(text))) {
    if (m.index + m[0].length <= start) from = m.index + m[0].length;
    else if (m.index >= end) { to = m.index + (m[0] === '?' ? 1 : 0); break; }
  }
  return text.slice(from, to);
}

function intentFor(text, start, end) {
  const clause = clauseAround(text, start, end);
  const before = text.slice(Math.max(0, start - 6), start).toLowerCase();
  const historical = HISTORICAL.test(clause) || /\blast\s*$/.test(before);
  const upcoming = UPCOMING.test(clause) || /\b(next|this)\s*$/.test(before);
  if (historical && upcoming) return 'ambiguous';
  return historical ? 'historical' : 'upcoming';
}

/**
 * Choose years for a yearless window. `startMonthDay`/`endMonthDay` are
 * [monthIndex, day]. The end year follows the start year, plus one when the
 * window crosses New Year. Returns the first valid window, starting from last
 * year, that has not ended before today (an ongoing cross-year trip on Jan 2
 * keeps last December), skipping years where the dates do not exist (Feb 29).
 */
function nextOccurrence(today, startMonthDay, endMonthDay) {
  const crosses = endMonthDay[0] < startMonthDay[0] || (endMonthDay[0] === startMonthDay[0] && endMonthDay[1] < startMonthDay[1]);
  const year0 = Number(today.slice(0, 4)) - 1;
  for (let year = year0; year <= year0 + 9; year++) {
    const start = iso(year, startMonthDay[0], startMonthDay[1]);
    const end = iso(year + (crosses ? 1 : 0), endMonthDay[0], endMonthDay[1]);
    if (!isValidIso(start) || !isValidIso(end)) continue;
    if (end >= today) return { startDate: start, endDate: end };
  }
  return null;
}

function statusOf(today, startDate, endDate) {
  if (!startDate) return 'unresolved';
  if (endDate < today) return 'past';
  return startDate > today ? 'upcoming' : 'ongoing';
}

/**
 * A parsed mention before year resolution.
 * parts: { start:[m,d], end:[m,d], startYear, endYear } for dated mentions;
 *        { month, part, monthYear } for month windows.
 */
function monthWindow(year, monthIndex, part) {
  const last = daysInMonth(year, monthIndex);
  const [from, to] = part === 'early' ? [1, 10] : part === 'mid' ? [10, 20] : part === 'late' ? [21, last]
    : part === 'first_week' ? [1, 7] : part === 'last_week' ? [Math.max(1, last - 6), last] : [1, last];
  return { startDate: iso(year, monthIndex, from), endDate: iso(year, monthIndex, to) };
}

function resolveMention(raw, today, intent) {
  const base = { text: raw.text, kind: raw.kind, intent };
  if (raw.kind === 'relative') {
    return { ...base, startDate: raw.startDate, endDate: raw.endDate, yearSource: 'relative', provisional: false,
      status: statusOf(today, raw.startDate, raw.endDate) };
  }
  if (raw.kind === 'month') {
    if (raw.monthYear) {
      const w = monthWindow(raw.monthYear, raw.month, raw.part);
      return { ...base, ...w, monthPart: raw.part || 'whole', yearSource: 'explicit', provisional: false, status: statusOf(today, w.startDate, w.endDate) };
    }
    const todayYear = Number(today.slice(0, 4));
    let year = todayYear;
    let w = monthWindow(year, raw.month, raw.part);
    if (w.endDate < today || (raw.next && raw.month <= Number(today.slice(5, 7)) - 1)) { year += 1; w = monthWindow(year, raw.month, raw.part); }
    if (intent === 'historical') return { ...base, startDate: null, endDate: null, monthPart: raw.part || 'whole', month: MONTH_NAMES[raw.month], yearSource: 'unstated', provisional: false, status: 'unresolved' };
    if (intent === 'ambiguous') return { ...base, startDate: null, endDate: null, monthPart: raw.part || 'whole', month: MONTH_NAMES[raw.month], yearSource: 'unstated', provisional: false, status: 'unresolved', candidateStartDate: w.startDate, candidateEndDate: w.endDate };
    return { ...base, ...w, monthPart: raw.part || 'whole', yearSource: 'inferred', provisional: true, status: statusOf(today, w.startDate, w.endDate) };
  }
  // Dated mention (single day or range, possibly crossing months or years).
  const { start, end } = raw;
  let { startYear, endYear } = raw;
  if (startYear || endYear) {
    const crosses = end[0] < start[0] || (end[0] === start[0] && end[1] < start[1]);
    if (!startYear) startYear = endYear - (crosses ? 1 : 0);
    if (!endYear) endYear = startYear + (crosses ? 1 : 0);
    const startDate = iso(startYear, start[0], start[1]);
    const endDate = iso(endYear, end[0], end[1]);
    if (!isValidIso(startDate) || !isValidIso(endDate) || endDate < startDate) return null;
    return { ...base, startDate, endDate, yearSource: 'explicit', provisional: false, status: statusOf(today, startDate, endDate) };
  }
  const next = nextOccurrence(today, start, end);
  if (!next) return null;
  const monthDay = { startMonthDay: `${pad(start[0] + 1)}-${pad(start[1])}`, endMonthDay: `${pad(end[0] + 1)}-${pad(end[1])}` };
  if (intent === 'historical') return { ...base, ...monthDay, startDate: null, endDate: null, yearSource: 'unstated', provisional: false, status: 'unresolved' };
  if (intent === 'ambiguous') return { ...base, ...monthDay, startDate: null, endDate: null, yearSource: 'unstated', provisional: false, status: 'unresolved', candidateStartDate: next.startDate, candidateEndDate: next.endDate };
  return { ...base, ...next, yearSource: 'inferred', provisional: true, status: statusOf(today, next.startDate, next.endDate) };
}

function validDay(monthIndex, day) { return monthIndex != null && day >= 1 && day <= 31 && day <= daysInMonth(2028, monthIndex); }

// "may" and "march" are also ordinary words ("this may help", "we may 5 of us").
// Read them as months when capitalized, when written right after a travel
// preposition, or before a day number unless a pronoun or modal precedes them.
const VERB_BEFORE = /\b(i|you|we|they|it|he|she|which|that|this|there|who|kids|people|also|still|just)\s+$/i;
const MONTH_PREPOSITIONS = new Set(['in', 'during', 'for', 'next', 'last', 'until', 'through', 'over', 'around', 'by', 'early', 'mid', 'late', 'of']);
function plausibleMonthWord(source, index, token, { prep = null } = {}) {
  const word = token.toLowerCase().replace(/\.$/, '');
  if (word !== 'may' && word !== 'march' && word !== 'mar') return true;
  if (/^[A-Z]/.test(source.slice(index, index + 1))) return true;
  if (prep) return MONTH_PREPOSITIONS.has(prep.toLowerCase());
  return !VERB_BEFORE.test(source.slice(Math.max(0, index - 12), index));
}

/** Find date mentions in one piece of traveler text, in reading order. */
function findMentions(text, { today, weekday }) {
  const found = [];
  const taken = [];
  const free = (s, e) => taken.every(([a, b]) => e <= a || s >= b);
  const take = (s, e, mention) => { taken.push([s, e]); found.push({ ...mention, at: s, until: e, text: text.slice(s, e).trim().replace(/[.,]+$/, '') }); };
  const each = (pattern, fn) => {
    const re = new RegExp(pattern, 'gi');
    let m;
    while ((m = re.exec(text))) {
      const s = m.index, e = s + m[0].length;
      if (!free(s, e)) continue;
      const mention = fn(m, s);
      if (mention) take(s, e, mention);
    }
  };
  const ymd = value => [Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10))];

  // ISO dates are explicit, including the year.
  each('\\b(\\d{4}-\\d{2}-\\d{2})' + SEP + '(\\d{4}-\\d{2}-\\d{2})\\b', m => (isValidIso(m[1]) && isValidIso(m[2]) && m[2] >= m[1]
    ? { kind: 'range', start: ymd(m[1]), end: ymd(m[2]), startYear: Number(m[1].slice(0, 4)), endYear: Number(m[2].slice(0, 4)) } : null));
  each('\\b(\\d{4}-\\d{2}-\\d{2})\\b', m => (isValidIso(m[1])
    ? { kind: 'date', start: ymd(m[1]), end: ymd(m[1]), startYear: Number(m[1].slice(0, 4)), endYear: Number(m[1].slice(0, 4)) } : null));

  // "Dec 30 – Jan 3", "Aug 28, 2027 to Sep 3, 2027"
  each(`\\b${M}\\s+${D}${NUM_GUARD}(?:${Y})?${SEP}${M}\\s+${D}${NUM_GUARD}(?:${Y})?`, (m, s) => {
    const a = monthIndexOf(m[1]), b = monthIndexOf(m[4]);
    if (!plausibleMonthWord(text, s, m[1]) || !validDay(a, +m[2]) || !validDay(b, +m[5])) return null;
    return { kind: 'range', start: [a, +m[2]], end: [b, +m[5]], startYear: m[3] ? +m[3] : null, endYear: m[6] ? +m[6] : null };
  });
  // "24 Aug – 2 Sep"
  each(`\\b${D}\\s+(?:of\\s+)?${M}${SEP}${D}\\s+(?:of\\s+)?${M}(?:${Y})?`, (m) => {
    const a = monthIndexOf(m[2]), b = monthIndexOf(m[4]);
    if (!validDay(a, +m[1]) || !validDay(b, +m[3])) return null;
    return { kind: 'range', start: [a, +m[1]], end: [b, +m[3]], startYear: null, endYear: m[5] ? +m[5] : null };
  });
  // "August 24–31", "Aug 24th to 31st, 2027"
  each(`\\b${M}\\s+${D}${SEP}${D}${NUM_GUARD}(?:${Y})?`, (m, s) => {
    const a = monthIndexOf(m[1]);
    if (!plausibleMonthWord(text, s, m[1]) || !validDay(a, +m[2]) || !validDay(a, +m[3]) || +m[3] < +m[2]) return null;
    const year = m[4] ? +m[4] : null;
    return { kind: 'range', start: [a, +m[2]], end: [a, +m[3]], startYear: year, endYear: year };
  });
  // "24–31 August"
  each(`\\b${D}${SEP}${D}\\s+(?:of\\s+)?${M}(?:${Y})?`, (m) => {
    const a = monthIndexOf(m[3]);
    if (!validDay(a, +m[1]) || !validDay(a, +m[2]) || +m[2] < +m[1]) return null;
    const year = m[4] ? +m[4] : null;
    return { kind: 'range', start: [a, +m[1]], end: [a, +m[2]], startYear: year, endYear: year };
  });
  // "first week of July", "the last week of August 2027", "July first week"
  each(`\\b(?:the\\s+)?(first|1st|last)\\s+week\\s+of\\s+${M}(?:\\s+((?:19|20)\\d{2})\\b)?`, (m, s) => {
    const month = monthIndexOf(m[2]);
    if (month == null) return null;
    return { kind: 'month', month, part: m[1].toLowerCase() === 'last' ? 'last_week' : 'first_week', monthYear: m[3] ? +m[3] : null };
  });
  each(`\\b${M}\\s+(?:the\\s+)?(first|1st|last)\\s+week\\b(?:,?\\s*(?:of\\s+)?((?:19|20)\\d{2})\\b)?`, (m, s) => {
    const month = monthIndexOf(m[1]);
    if (month == null || !plausibleMonthWord(text, s, m[1])) return null;
    return { kind: 'month', month, part: m[2].toLowerCase() === 'last' ? 'last_week' : 'first_week', monthYear: m[3] ? +m[3] : null };
  });
  // "mid-July", "late August 2027", "early Sept"
  each(`\\b(early|mid|late)[-\\s]+${M}(?:\\s+((?:19|20)\\d{2})\\b)?`, (m) => {
    const month = monthIndexOf(m[2]);
    if (month == null) return null;
    return { kind: 'month', month, part: m[1].toLowerCase(), monthYear: m[3] ? +m[3] : null };
  });
  // "Aug 24", "August 24, 2027"
  each(`\\b${M}\\s+${D}${NUM_GUARD}(?:${Y})?`, (m, s) => {
    const a = monthIndexOf(m[1]);
    if (!plausibleMonthWord(text, s, m[1]) || !validDay(a, +m[2])) return null;
    const year = m[3] ? +m[3] : null;
    return { kind: 'date', start: [a, +m[2]], end: [a, +m[2]], startYear: year, endYear: year };
  });
  // "24 August", "the 4th of July"
  each(`\\b${D}\\s+(?:of\\s+)?${M}(?:${Y})?`, (m) => {
    const a = monthIndexOf(m[2]);
    if (!validDay(a, +m[1])) return null;
    const year = m[3] ? +m[3] : null;
    return { kind: 'date', start: [a, +m[1]], end: [a, +m[1]], startYear: year, endYear: year };
  });
  // "August 2028", "June of 2027"
  each(`\\b${M}\\s+(?:of\\s+)?((?:19|20)\\d{2})\\b`, (m, s) => {
    const month = monthIndexOf(m[1]);
    if (month == null || !plausibleMonthWord(text, s, m[1])) return null;
    return { kind: 'month', month, part: null, monthYear: +m[2] };
  });
  // "in August", "next August", "this September", "during Oct"
  each(`\\b(in|during|for|this|next|last|around|by|until|through|over)\\s+${M}(?![\\w-])`, (m, s) => {
    const month = monthIndexOf(m[2]);
    const at = s + m[0].length - m[2].length;
    if (month == null || !plausibleMonthWord(text, at, m[2], { prep: m[1] })) return null;
    return { kind: 'month', month, part: null, monthYear: null, next: m[1].toLowerCase() === 'next', last: m[1].toLowerCase() === 'last' };
  });
  // Relative weekends, on the traveler's calendar.
  each('\\b(this|next)\\s+weekend\\b', (m) => {
    const which = m[1].toLowerCase();
    let start;
    if (which === 'this') start = weekday === 6 ? today : weekday === 0 ? addDays(today, -1) : addDays(today, 6 - weekday);
    else start = addDays(today, (6 - weekday + 7) % 7 || 7);
    const end = addDays(start, 1);
    return { kind: 'relative', startDate: start < today ? today : start, endDate: end };
  });

  return found.sort((a, b) => a.at - b.at);
}

/**
 * Resolve the travel dates in the traveler's own words.
 * @param {{ texts?: string[], text?: string, now?: Date, timeZone?: string|null }} input
 *   texts: traveler messages, oldest first. Model or assistant text must never be passed.
 * @returns {{ today: string, timeZone: string, timeZoneSource: 'traveler'|'fallback', readings: object[] }}
 */
function resolveTravelDates({ texts = null, text = '', now = new Date(), timeZone = null } = {}) {
  const zone = resolveTimeZone(timeZone);
  const day = zonedDay(now, zone.timeZone);
  const sources = (Array.isArray(texts) ? texts : [text]).filter(t => typeof t === 'string' && t.trim());
  const readings = [];
  const seen = new Set();
  sources.forEach((source, messageIndex) => {
    for (const raw of findMentions(source, day)) {
      let intent = intentFor(source, raw.at, raw.until);
      if (raw.last) intent = intent === 'upcoming' ? 'historical' : intent;
      const reading = resolveMention(raw, day.today, intent);
      if (!reading) continue;
      const key = `${reading.text.toLowerCase()}|${reading.startDate}|${reading.endDate}|${reading.intent}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (reading.startDate) reading.days = daysBetween(reading.startDate, reading.endDate) + 1;
      readings.push({ ...reading, messageIndex, latestMessage: messageIndex === sources.length - 1 });
    }
  });
  return { today: day.today, timeZone: zone.timeZone, timeZoneSource: zone.source, readings: readings.slice(-MAX_MENTIONS) };
}

/**
 * Structured trip fields from the web form or MCP (startDate/endDate/travelMonth)
 * as traveler-style date text, so they are read by the same resolver as the
 * traveler's own words. Data only; never model text.
 */
function formDateTexts(formData) {
  if (!formData || typeof formData !== 'object') return [];
  const value = v => (typeof v === 'string' && v.length <= 40 ? v.trim() : '');
  const start = value(formData.startDate), end = value(formData.endDate), month = value(formData.travelMonth);
  if (start && end) return [`${start} to ${end}`];
  if (start) return [start];
  if (/^\d{4}-\d{2}$/.test(month)) {
    const name = new Date(`${month}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
    return [`in ${name} ${month.slice(0, 4)}`];
  }
  return month ? [`in ${month}`] : [];
}

/** The reading a single-window consumer should use: the first dated reading in the text. */
function primaryReading(resolution) {
  const readings = resolution?.readings || [];
  return readings.find(r => r.startDate || r.candidateStartDate) || null;
}

module.exports = {
  FALLBACK_TIME_ZONE,
  MONTHS,
  MONTH_NAMES,
  formDateTexts,
  resolveTimeZone,
  travelerToday,
  currentDateLine,
  resolveTravelDates,
  primaryReading,
  isValidIso,
  daysBetween,
  addDays,
  zonedDay,
  voiceDateContext,
};

'use strict';

/**
 * Which road conditions a measured drive time describes, and when a measured
 * route cannot be trusted for the trip.
 *
 * A Distance Matrix route is measured for one departure time. Seasonal park
 * roads (Yellowstone's interior, Going-to-the-Sun, Trail Ridge) are closed for
 * months, so a route measured today can be a long winter detour that says
 * nothing about the drive in season.
 *
 *   travel_dates   the traveler gave exact dates: route for them (the model's
 *                  research dates still win).
 *   travel_month   the traveler gave only a month: route for that month. The
 *                  traveler chose the month, so this is not a hidden date.
 *   current_roads  no dates at all: route on today's roads. No date is
 *                  invented, and every measured time says it was measured on
 *                  current roads.
 *
 * Google routes around the closures in effect today even when asked for a
 * future departure, so the seasonal-detour check runs for every basis. A leg
 * whose road distance is implausibly long for its straight-line distance is
 * then compared with the trip's dates (from July to September, when high park
 * roads are open, a dated trip's long route is kept as measured): when today's closures can be expected
 * to still hold for the whole trip (it starts within two weeks, or today and
 * the whole trip fall in the core winter months), the detour is the real drive
 * and keeps its time (seasonalClosureApplies). Otherwise, and always for an
 * undated trip, the leg keeps no time (seasonalRoadAccess): its drive time
 * depends on seasonal road openings that cannot be verified. No replacement
 * time is ever estimated. A road that is open today but closed for the trip's
 * dates cannot be seen this way.
 *
 * Pure functions; no provider calls.
 */

const { resolveTravelDates, formDateTexts, isValidIso, addDays, daysBetween, travelerToday, MONTH_NAMES } = require('./travelDateResolution');

/**
 * A road route at least minRatio times its straight-line distance AND at
 * least minExcessMeters longer than it, or at least steepRatio times and
 * steepMinExcessMeters longer, is treated as a possible seasonal detour.
 * Ordinary mountain roads stay well below: in-season Going-to-the-Sun (~2x),
 * Trail Ridge Road (~2.3x), Yellowstone's grand loop legs (1.3–1.6x).
 * Switchback-heavy short legs can exceed 4x but never add 20 km.
 * West Thumb -> Old Faithful in winter: 122 km road for ~21 km apart (5.9x).
 * Many Parks Curve -> Forest Canyon Overlook with Trail Ridge closed: 28.4 km
 * and 72 min for ~6.9 km apart (4.1x, +21.5 km), measured live Dec 16 2026.
 */
const SEASONAL_DETOUR = Object.freeze({ minRatio: 3, minExcessMeters: 40000, steepRatio: 4, steepMinExcessMeters: 20000 });

/**
 * When today's seasonal closures can be expected to hold for the trip: the
 * whole trip ends within nearTermDays of today, or today and every month of the
 * trip are core winter months, when high park roads (Trail Ridge, Yellowstone's
 * interior, Going-to-the-Sun, Tioga) are reliably closed.
 */
const SEASONAL_CLOSURE = Object.freeze({ nearTermDays: 14, coreWinterMonths: Object.freeze([12, 1, 2, 3]),
  // Months when some high park roads are closed today. In July-September they
  // are open, so a long route measured then for a dated trip is the real road
  // (a canyon or a missing pass), not a closure detour, and is kept as measured.
  closureSeasonMonths: Object.freeze([10, 11, 12, 1, 2, 3, 4, 5, 6]) });

const BASIS = Object.freeze({ dates: 'travel_dates', month: 'travel_month', current: 'current_roads' });

const MODEL_NOTES = Object.freeze({
  current_roads: 'This trip has no travel dates, so drive times are measured on current roads (today), not for a travel season, and no date is assumed. '
    + 'Seasonal road closures can turn a short in-season drive into a long detour; such legs come back without a time (reason seasonal_road_access). '
    + 'Never state or estimate a drive time for them, and do not describe drive times as in-season facts. '
    + 'If drive times matter, say once (intro or Things to Know) that they were measured on current roads and depend on seasonal road openings, to be checked once dates are set.',
  travel_month: 'The traveler gave a travel month, not exact dates: drive times are estimated for {month}. If drive times matter, say once that they are estimates for that month.',
});

const SEASONAL_MODEL_NOTES = Object.freeze({
  unverified: 'Some legs are a long detour on today\'s roads, likely around a seasonal road closure, and whether that road is open for the travel dates cannot be verified; those legs come back without a time (reason seasonal_road_access). '
    + 'Never state or estimate a drive time for them; say the route and drive time depend on seasonal road openings for the travel dates.',
  applies: 'Some measured legs take the long way around seasonal road closures that are in effect now and expected to last through the travel dates; their times are real for this trip. '
    + 'If one matters, say it reflects seasonal closures and the road should be checked before setting out.',
});

function toRadians(value) { return (value * Math.PI) / 180; }

/** Great-circle distance in meters between two { lat, lon } points, or null. */
function straightLineMeters(a, b) {
  const lat1 = Number(a?.lat), lon1 = Number(a?.lon), lat2 = Number(b?.lat), lon2 = Number(b?.lon);
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;
  const dLat = toRadians(lat2 - lat1), dLon = toRadians(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Is a measured road distance implausible for the two endpoints, the way a
 * seasonal-closure detour is? Only meaningful for driving on current roads.
 * @returns {{ suspect: boolean, detourRatio: number|null }}
 */
function assessSeasonalDetour({ origin, destination, distanceMeters }) {
  const straight = straightLineMeters(origin, destination);
  if (!Number.isFinite(straight) || !Number.isFinite(distanceMeters) || distanceMeters < 0 || straight <= 0) {
    return { suspect: false, detourRatio: null };
  }
  const ratio = distanceMeters / straight, excess = distanceMeters - straight;
  return {
    suspect: (ratio >= SEASONAL_DETOUR.minRatio && excess >= SEASONAL_DETOUR.minExcessMeters)
      || (ratio >= SEASONAL_DETOUR.steepRatio && excess >= SEASONAL_DETOUR.steepMinExcessMeters),
    detourRatio: Math.round(ratio * 10) / 10,
  };
}

function monthLabel(startDate) {
  return `${MONTH_NAMES[Number(startDate.slice(5, 7)) - 1]} ${startDate.slice(0, 4)}`;
}

// A traveler reading that describes upcoming or ongoing travel.
const usable = reading => Boolean(reading?.startDate && isValidIso(reading.startDate)
  && reading.intent !== 'historical' && reading.status !== 'past');

/**
 * The traveler's own trip timing, from structured form/MCP fields, the current
 * message, saved trip memory, then earlier messages. Never model text.
 * @returns {null|{ kind: 'dates'|'month', startDate: string, endDate: string }}
 */
function travelerTiming({ formData = null, travelDates = null, planningDates = null, now = new Date(), timeZone = null } = {}) {
  const zone = timeZone || travelDates?.timeZone || null;
  const pick = reading => (usable(reading)
    ? { kind: reading.kind === 'month' ? 'month' : 'dates', startDate: reading.startDate, endDate: reading.endDate || reading.startDate }
    : null);
  const form = resolveTravelDates({ texts: formDateTexts(formData), now, timeZone: zone }).readings.find(usable);
  if (form) return pick(form);
  const readings = Array.isArray(travelDates?.readings) ? travelDates.readings : [];
  const latest = readings.find(r => r.latestMessage && usable(r));
  if (latest) return pick(latest);
  const saved = planningDates && typeof planningDates === 'object' ? planningDates : null;
  if (typeof saved?.startDate === 'string' && isValidIso(saved.startDate)) {
    const end = typeof saved.endDate === 'string' && isValidIso(saved.endDate) ? saved.endDate : saved.startDate;
    return { kind: 'dates', startDate: saved.startDate, endDate: end };
  }
  if (typeof saved?.travelMonth === 'string' && saved.travelMonth.trim()) {
    const month = resolveTravelDates({ texts: [`in ${saved.travelMonth.trim()}`], now, timeZone: zone }).readings.find(usable);
    if (month?.kind === 'month') return pick(month);
  }
  const earlier = readings.filter(usable).at(-1);
  return earlier ? pick(earlier) : null;
}

function isoDay(value) {
  if (typeof value !== 'string') return null;
  const day = value.slice(0, 10);
  return isValidIso(day) ? day : null;
}

/** Calendar months (1-12) a date window touches; null if it is unreadable or longer than a year. */
function windowMonths(startDate, endDate) {
  const span = daysBetween(startDate, endDate);
  if (!Number.isFinite(span) || span < 0 || span > 366) return null;
  const months = new Set();
  for (let day = startDate; daysBetween(day, endDate) >= 0; day = addDays(day, 1)) months.add(Number(day.slice(5, 7)));
  return [...months];
}

/** Can today's roads include seasonal closures? Unknown today counts as yes. */
function inClosureSeason(today) {
  const day = isoDay(today);
  return !day || SEASONAL_CLOSURE.closureSeasonMonths.includes(Number(day.slice(5, 7)));
}

/**
 * Can a seasonal detour measured today be trusted for this trip's dates?
 * Only for a trip with dates or a month; an undated trip never qualifies.
 */
function seasonalClosureApplies(timing) {
  const today = isoDay(timing?.today), start = isoDay(timing?.startDate);
  if (!today || !start || timing.basis === BASIS.current) return false;
  const end = isoDay(timing.endDate) || start;
  if (daysBetween(start, end) < 0) return false;
  // A trip that has already ended (an old saved trip being edited) is not near term.
  const daysToEnd = daysBetween(today, end);
  if (daysToEnd < 0) return false;
  if (daysToEnd <= SEASONAL_CLOSURE.nearTermDays) return true;
  const months = windowMonths(start, end);
  const core = SEASONAL_CLOSURE.coreWinterMonths;
  return Boolean(months) && core.includes(Number(today.slice(5, 7))) && months.every(m => core.includes(m));
}

/** Mid-window departure (17:00 UTC, late morning in the US) never in the past. */
function monthDeparture({ startDate, endDate }, now) {
  const middle = addDays(startDate, Math.floor(daysBetween(startDate, endDate) / 2));
  const at = new Date(`${middle}T17:00:00.000Z`);
  return +at > +now ? at.toISOString() : now.toISOString();
}

/**
 * The departure time to route with, and what it represents.
 * @param {object} input
 * @param {string|null} input.modelStartDate  read_travel dates.startDate (existing behaviour: still the dated bucket)
 * The trip window (startDate/endDate) and today are kept so a seasonal detour
 * can be compared with the trip's dates.
 * @returns {{ basis: 'travel_dates'|'travel_month'|'current_roads', departureTimeBucket: string, month: string|null,
 *   startDate: string|null, endDate: string|null, today: string }}
 */
function routeTimingBasis({ modelStartDate = null, formData = null, travelDates = null, planningDates = null, now = new Date(), timeZone = null } = {}) {
  const traveler = travelerTiming({ formData, travelDates, planningDates, now, timeZone });
  const modelDate = typeof modelStartDate === 'string' && modelStartDate.trim() && !Number.isNaN(new Date(modelStartDate).getTime())
    ? modelStartDate : null;
  // The traveler's calendar day, in the same zone their dates were read in, so a
  // trip ending today is not counted as past in a US evening (already tomorrow in UTC).
  const today = travelerToday(now, timeZone || travelDates?.timeZone || null);
  if (traveler?.kind === 'month') {
    return { basis: BASIS.month, departureTimeBucket: monthDeparture(traveler, now), month: monthLabel(traveler.startDate),
      startDate: traveler.startDate, endDate: traveler.endDate, today };
  }
  if (modelDate) {
    const start = isoDay(modelDate);
    const end = traveler?.kind === 'dates' && start && daysBetween(start, traveler.endDate) >= 0 ? traveler.endDate : start;
    return { basis: BASIS.dates, departureTimeBucket: modelDate, month: null, startDate: start, endDate: end, today };
  }
  if (traveler?.kind === 'dates') {
    return { basis: BASIS.dates, departureTimeBucket: traveler.startDate, month: null, startDate: traveler.startDate, endDate: traveler.endDate, today };
  }
  return { basis: BASIS.current, departureTimeBucket: now.toISOString(), month: null, startDate: null, endDate: null, today };
}

/**
 * Model-facing description of the routing basis. A dated trip gets one only
 * when a leg was a seasonal detour (seasonal: { unverified, applies }).
 */
function routeTimingForModel(timing, seasonal = {}) {
  if (!timing) return null;
  const extra = [seasonal.unverified && timing.basis !== BASIS.current ? SEASONAL_MODEL_NOTES.unverified : null,
    seasonal.applies ? SEASONAL_MODEL_NOTES.applies : null].filter(Boolean);
  if (timing.basis === BASIS.dates) {
    return extra.length ? { basis: timing.basis, note: extra.join(' ') } : null;
  }
  const note = [MODEL_NOTES[timing.basis].replace('{month}', timing.month || 'the travel month'), ...extra].join(' ');
  return { basis: timing.basis, ...(timing.month ? { month: timing.month } : {}), note };
}

/**
 * Annotate one measured driving_time row with its routing basis, and compare a
 * likely seasonal detour with the trip's dates. A detour whose closure cannot
 * be expected to hold for the trip keeps no time or distance, so nothing
 * downstream (model research, guard, canonical edges) can present it. A dated
 * row with no detour is returned unchanged. Returns a new row otherwise; the
 * input is not modified.
 */
function annotateRouteRow(row, { timing, origin, destination }) {
  const value = row?.claim?.normalizedValue;
  if (!value || !timing) return { row, seasonalRoadAccess: false };
  // A route Google measured without the requested departure time describes current roads.
  const basis = timing.basis !== BASIS.dates && value.departureTimeApplied === false ? BASIS.current : timing.basis;
  // Undated trips are always checked; dated and month trips while closures can be in effect today.
  const detour = value.travelMode === 'driving' && (basis === BASIS.current || inClosureSeason(timing.today))
    ? assessSeasonalDetour({ origin, destination, distanceMeters: value.distanceMeters })
    : { suspect: false, detourRatio: null };
  if (basis === BASIS.dates && !detour.suspect) return { row, seasonalRoadAccess: false };
  const routeTiming = { basis, ...(basis === BASIS.month && timing.month ? { month: timing.month } : {}) };
  let seasonalRoadAccess = false;
  if (detour.suspect) {
    routeTiming.detourRatio = detour.detourRatio;
    if (seasonalClosureApplies(timing)) routeTiming.seasonalClosureApplies = true;
    else {
      seasonalRoadAccess = true;
      routeTiming.seasonalRoadAccess = true;
    }
  }
  const nextValue = { ...value, routeTiming };
  if (seasonalRoadAccess) {
    Object.assign(nextValue, { distanceMeters: null, durationSeconds: null, baseDurationSeconds: null, durationInTrafficSeconds: null });
  }
  return { row: { ...row, claim: { ...row.claim, normalizedValue: nextValue } }, seasonalRoadAccess };
}

/** The routing basis a canonical travel edge carries, from its route evidence. */
function edgeRouteTiming(value) {
  const timing = value?.routeTiming;
  if (!timing || !Object.values(BASIS).includes(timing.basis)) return null;
  const seasonal = timing.seasonalRoadAccess === true ? { seasonalRoadAccess: true }
    : timing.seasonalClosureApplies === true ? { seasonalClosureApplies: true } : {};
  // Dated trips carry a basis only for a seasonal detour.
  if (timing.basis === BASIS.dates && !Object.keys(seasonal).length) return null;
  return {
    basis: timing.basis,
    ...(timing.basis === BASIS.month && typeof timing.month === 'string' ? { month: timing.month } : {}),
    ...seasonal,
  };
}

module.exports = {
  SEASONAL_DETOUR,
  SEASONAL_CLOSURE,
  ROUTE_TIMING_BASIS: BASIS,
  straightLineMeters,
  assessSeasonalDetour,
  seasonalClosureApplies,
  travelerTiming,
  routeTimingBasis,
  routeTimingForModel,
  annotateRouteRow,
  edgeRouteTiming,
};

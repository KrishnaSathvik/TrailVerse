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
 *   travel_dates   the traveler gave exact dates: route for them (unchanged
 *                  behaviour; the model's research dates still win).
 *   travel_month   the traveler gave only a month: route for that month. The
 *                  traveler chose the month, so this is not a hidden date.
 *   current_roads  no dates at all: route on today's roads, as before. No date
 *                  is invented. A leg whose road distance is implausibly long
 *                  for its straight-line distance is kept without a time
 *                  (seasonal road access), and every measured time says it was
 *                  measured on current roads.
 *
 * Pure functions; no provider calls.
 */

const { resolveTravelDates, formDateTexts, isValidIso, addDays, daysBetween, MONTH_NAMES } = require('./travelDateResolution');

/**
 * A road route at least this many times its straight-line distance AND at
 * least this much longer than it is treated as a possible seasonal detour.
 * Ordinary mountain roads stay well below: in-season Going-to-the-Sun (~2x),
 * Trail Ridge Road (~2.3x), Yellowstone's grand loop legs (1.3–1.6x).
 * Switchback-heavy short legs can exceed 3x but never add 40 km.
 * West Thumb -> Old Faithful in winter: 122 km road for ~21 km apart (5.9x).
 */
const SEASONAL_DETOUR = Object.freeze({ minRatio: 3, minExcessMeters: 40000 });

const BASIS = Object.freeze({ dates: 'travel_dates', month: 'travel_month', current: 'current_roads' });

const MODEL_NOTES = Object.freeze({
  current_roads: 'This trip has no travel dates, so drive times are measured on current roads (today), not for a travel season, and no date is assumed. '
    + 'Seasonal road closures can turn a short in-season drive into a long detour; such legs come back without a time (reason seasonal_road_access). '
    + 'Never state or estimate a drive time for them, and do not describe drive times as in-season facts. '
    + 'If drive times matter, say once (intro or Things to Know) that they were measured on current roads and depend on seasonal road openings, to be checked once dates are set.',
  travel_month: 'The traveler gave a travel month, not exact dates: drive times are estimated for {month}. If drive times matter, say once that they are estimates for that month.',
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
  const ratio = distanceMeters / straight;
  return {
    suspect: ratio >= SEASONAL_DETOUR.minRatio && distanceMeters - straight >= SEASONAL_DETOUR.minExcessMeters,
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
 * @returns {{ basis: 'travel_dates'|'travel_month'|'current_roads', departureTimeBucket: string, month: string|null }}
 */
function routeTimingBasis({ modelStartDate = null, formData = null, travelDates = null, planningDates = null, now = new Date(), timeZone = null } = {}) {
  const traveler = travelerTiming({ formData, travelDates, planningDates, now, timeZone });
  const modelDate = typeof modelStartDate === 'string' && modelStartDate.trim() && !Number.isNaN(new Date(modelStartDate).getTime())
    ? modelStartDate : null;
  if (traveler?.kind === 'month') {
    return { basis: BASIS.month, departureTimeBucket: monthDeparture(traveler, now), month: monthLabel(traveler.startDate) };
  }
  if (modelDate) return { basis: BASIS.dates, departureTimeBucket: modelDate, month: null };
  if (traveler?.kind === 'dates') return { basis: BASIS.dates, departureTimeBucket: traveler.startDate, month: null };
  return { basis: BASIS.current, departureTimeBucket: now.toISOString(), month: null };
}

/**
 * Model-facing description of the routing basis; null for dated trips, whose
 * research output is unchanged.
 */
function routeTimingForModel(timing) {
  if (!timing || timing.basis === BASIS.dates) return null;
  const note = MODEL_NOTES[timing.basis].replace('{month}', timing.month || 'the travel month');
  return { basis: timing.basis, ...(timing.month ? { month: timing.month } : {}), note };
}

/**
 * Annotate one measured driving_time row with its routing basis. A suspected
 * seasonal detour on current roads keeps no time or distance, so nothing
 * downstream (model research, guard, canonical edges) can present it.
 * Returns a new row; the input is not modified.
 */
function annotateRouteRow(row, { timing, origin, destination }) {
  const value = row?.claim?.normalizedValue;
  if (!value || !timing || timing.basis === BASIS.dates) return { row, seasonalRoadAccess: false };
  // A route Google measured without the requested departure time describes current roads.
  const basis = value.departureTimeApplied === false ? BASIS.current : timing.basis;
  const routeTiming = { basis, ...(basis === BASIS.month && timing.month ? { month: timing.month } : {}) };
  let seasonalRoadAccess = false;
  if (basis === BASIS.current && value.travelMode === 'driving') {
    const detour = assessSeasonalDetour({ origin, destination, distanceMeters: value.distanceMeters });
    if (detour.suspect) {
      seasonalRoadAccess = true;
      routeTiming.seasonalRoadAccess = true;
      routeTiming.detourRatio = detour.detourRatio;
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
  if (!timing || ![BASIS.month, BASIS.current].includes(timing.basis)) return null;
  return {
    basis: timing.basis,
    ...(timing.basis === BASIS.month && typeof timing.month === 'string' ? { month: timing.month } : {}),
    ...(timing.seasonalRoadAccess === true ? { seasonalRoadAccess: true } : {}),
  };
}

module.exports = {
  SEASONAL_DETOUR,
  ROUTE_TIMING_BASIS: BASIS,
  straightLineMeters,
  assessSeasonalDetour,
  travelerTiming,
  routeTimingBasis,
  routeTimingForModel,
  annotateRouteRow,
  edgeRouteTiming,
};

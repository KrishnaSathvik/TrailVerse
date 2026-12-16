'use strict';

/**
 * Phase 4 — measure only the transfer segments a manual itinerary edit created.
 *
 * `applyManualMutation` keeps every unaffected segment exactly as it was and
 * returns the newly adjacent pairs as `pendingEdges` (unverified). This fills
 * those, and only those:
 *   1. reuse a verified measurement already in the trip for the same place pair
 *      and mode (no request);
 *   2. otherwise one Google Maps route request per distinct place pair, through
 *      the same evidence provider the planner uses;
 *   3. anything that cannot be measured — no resolved coordinates, a mode the
 *      router does not support, driving prohibited by the traveler, provider
 *      failure, timeout — stays `unverified` with no time. Nothing is estimated.
 * Mode follows the traveler's durable transport policy (transferRouteMode), as
 * in the model-first guard. Never throws; never touches unaffected segments.
 */

const { createHash } = require('crypto');
const { transferRouteMode } = require('../utils/transferRouteMode');
const { createMapsEvidenceProvider } = require('./providers/mapsEvidenceProvider');
const { routeTimingBasis, annotateRouteRow, edgeRouteTiming } = require('../utils/routeTiming');

const ROUTABLE_MODES = new Set(['driving', 'walking', 'bicycling', 'transit']);
const DEFAULT_TIMEOUT_MS = 6000;
const MAX_REQUESTS = 6;

const placeKey = (stop) => String(stop?.canonicalPlaceId || stop?.evidenceRef || '').trim().toLowerCase() || null;

function endpoint(stop) {
  const location = stop?.location;
  if (!placeKey(stop) || location?.status !== 'resolved'
    || !Number.isFinite(location.lat) || !Number.isFinite(location.lon)) return null;
  return { entityId: placeKey(stop), latitude: location.lat, longitude: location.lon };
}

/** Verified measurements already in the plan, by place pair and mode. */
function knownMeasurements(plan) {
  const known = new Map();
  for (const day of plan?.days || []) {
    const byId = new Map((day.stops || []).map((stop) => [stop.id, stop]));
    for (const edge of day.travelEdges || []) {
      if (edge?.status !== 'verified' || !Number.isFinite(edge.durationSeconds) || edge.durationSeconds < 0
        || !edge.source?.evidenceId || !edge.travelMode) continue;
      const a = placeKey(byId.get(edge.sourceStopId)); const b = placeKey(byId.get(edge.targetStopId));
      if (a && b) known.set(`${a}|${b}|${edge.travelMode}`, edge);
    }
  }
  return known;
}

/** Saved trip dates, else the saved travel month, else current roads (shared with the planner). */
function routeTiming(planningState, now) {
  return routeTimingBasis({ planningDates: planningState?.dates || null, now: now() });
}

function createManualEditRouteMeasurer({ provider = null, now = () => new Date(), timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const maps = () => provider || createMapsEvidenceProvider({ now });

  async function measure(requestParameters, signal) {
    const p = maps();
    const requirement = { topic: 'driving_time', routeScope: requestParameters };
    if (!p.supports(requirement)) return { status: 'unsupported' };
    const request = p.buildRequest(requirement);
    const fetched = await p.fetch(request, { signal });
    const [row] = p.normalize(fetched.raw, request, fetched.metadata);
    if (!row || !Number.isFinite(row.claim?.normalizedValue?.durationSeconds)) return { status: 'no_result' };
    return { status: 'measured', row };
  }

  /**
   * @returns {Promise<{ plan, telemetry: { pending, reused, requested, measured, unverified, reasons } }>}
   */
  async function measurePendingEdges(plan, pendingEdges = [], { planningState = null, signal = null } = {}) {
    const telemetry = { pending: pendingEdges.length, reused: 0, requested: 0, measured: 0, unverified: 0, reasons: {} };
    const note = (reason) => { telemetry.unverified += 1; telemetry.reasons[reason] = (telemetry.reasons[reason] || 0) + 1; };
    if (!pendingEdges.length) return { plan, telemetry };

    const next = JSON.parse(JSON.stringify(plan));
    const { mode, authority } = transferRouteMode(planningState?.transportation || {});
    const timing = routeTiming(planningState, now);
    const known = knownMeasurements(plan);
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener?.('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const inflight = new Map();

    try {
      await Promise.all(pendingEdges.map(async ({ dayId, sourceStopId, targetStopId }) => {
        const day = next.days.find((d) => d.id === dayId);
        const edge = day?.travelEdges?.find((e) => e.sourceStopId === sourceStopId && e.targetStopId === targetStopId);
        if (!edge || edge.status === 'verified') return;
        const stops = new Map((day.stops || []).map((stop) => [stop.id, stop]));
        const source = stops.get(sourceStopId); const target = stops.get(targetStopId);
        if (!mode) return note('mode_unavailable');
        if (!ROUTABLE_MODES.has(mode)) return note('mode_not_routable');
        const origin = endpoint(source); const destination = endpoint(target);
        if (!origin || !destination) return note('location_unresolved');

        const key = `${origin.entityId}|${destination.entityId}|${mode}`;
        let measured = null;
        const reusable = known.get(key);
        if (reusable) {
          telemetry.reused += 1;
          measured = { durationSeconds: reusable.durationSeconds, distanceMeters: reusable.distanceMeters ?? null,
            source: JSON.parse(JSON.stringify(reusable.source)),
            routeTiming: reusable.routeTiming ? JSON.parse(JSON.stringify(reusable.routeTiming)) : null };
        } else {
          if (!inflight.has(key)) {
            if (inflight.size >= MAX_REQUESTS) return note('request_limit');
            telemetry.requested += 1;
            inflight.set(key, measure({ origin, destination, travelMode: mode,
              departureTimeBucket: timing.departureTimeBucket }, controller.signal)
              .catch((error) => ({ status: controller.signal.aborted ? 'timeout' : 'provider_failed', error })));
          }
          const result = await inflight.get(key);
          if (result.status !== 'measured') return note(result.status);
          // Same reading as the planner: what the route was measured for, and no
          // time for a likely seasonal detour on current roads.
          const { row } = annotateRouteRow(result.row, { timing,
            origin: { lat: origin.latitude, lon: origin.longitude }, destination: { lat: destination.latitude, lon: destination.longitude } });
          const value = row.claim.normalizedValue;
          const routeTiming = edgeRouteTiming(value);
          if (routeTiming?.seasonalRoadAccess) { edge.routeTiming = routeTiming; return note('seasonal_road_access'); }
          measured = { durationSeconds: value.durationSeconds, distanceMeters: value.distanceMeters ?? null,
            source: { evidenceId: `ev_${createHash('sha256').update(result.row.claim.identity).digest('hex').slice(0, 24)}`,
              provider: result.row.source.provider, url: result.row.source.url || null }, routeTiming };
        }
        Object.assign(edge, {
          modeIntent: mode === 'driving' ? 'drive' : null, modeAuthority: authority, travelMode: mode,
          status: 'verified', durationSeconds: measured.durationSeconds, distanceMeters: measured.distanceMeters, source: measured.source,
          ...(measured.routeTiming ? { routeTiming: measured.routeTiming } : {}),
        });
        if (mode === 'driving') target.drivingTimeFromPreviousMin = measured.durationSeconds / 60;
        telemetry.measured += 1;
        return undefined;
      }));
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
    }
    return { plan: next, telemetry };
  }

  return { measurePendingEdges };
}

module.exports = { createManualEditRouteMeasurer, knownMeasurements };

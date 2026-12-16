/** Read-only projections of canonical trips; never modifies plan or traveler state. */
export function tripTitle(plan, fallback) {
  return plan?.parkName || (fallback && !/^(new trip plan|untitled trip)$/i.test(fallback) ? fallback : 'Your trip');
}
export function tripBases(plan) {
  return [...new Set((plan?.days || []).map(d => d.overnightLocation).filter(Boolean))].join(' → ');
}
const TYPES = { trail: 'Trail', viewpoint: 'Viewpoint', visitor_center: 'Visitor center', route: 'Route', lake: 'Lake', waterfall: 'Waterfall', locality: 'Town', lodging: 'Lodging', campground: 'Campground', park: 'Park' };
export function groundedPlaceType(stop) {
  if (stop?.source === 'user' && stop.type === 'custom') return 'Custom';
  if (!stop?.canonicalPlaceId || stop?.location?.status !== 'resolved') return null;
  return TYPES[stop.groundedType] || (stop.placeTypes || []).map(t => TYPES[t]).find(Boolean) || null;
}
export function formatTravelMinutes(minutes) {
  const total = Math.round(minutes);
  if (!Number.isFinite(total) || total < 0) return null;
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const remainder = total % 60;
  return remainder ? `${hours} hr ${remainder} min` : `${hours} hr`;
}
export function verifiedTransferLabel(edge) {
  const access = edge?.operationalAccess;
  const sourcedAccess = Array.isArray(access?.sources) && access.sources.length > 0;
  const modes = { driving: 'drive', walking: 'walk', bicycling: 'bike ride', transit: 'transit', shuttle: 'shuttle', ferry: 'ferry' };
  const verified = edge?.status === 'verified' && edge.source?.evidenceId && edge.source?.provider && Number.isFinite(edge.durationSeconds) && edge.durationSeconds >= 0;
  if (sourcedAccess && access.status === 'required_alternative' && modes[access.requiredMode]) {
    if (verified && edge.travelMode === access.requiredMode) return `${formatTravelMinutes(edge.durationSeconds / 60)} ${modes[access.requiredMode]}`;
    const name = modes[access.requiredMode];
    return `${name.charAt(0).toUpperCase() + name.slice(1)} required · timing not verified`;
  }
  if (sourcedAccess && access.status === 'restricted') return 'Access restricted · confirm transportation';
  // On today's roads this drive is a long detour around a seasonal closure that
  // cannot be confirmed for the trip's dates (or the trip has none).
  if (!verified && edge?.routeTiming?.seasonalRoadAccess === true) return SEASONAL_ROAD_LABEL;
  if (!verified || !modes[edge.travelMode]) return null;
  const label = edge.travelMode === 'driving' && !(sourcedAccess && access.status === 'allowed') ? 'by road' : modes[edge.travelMode];
  return `${formatTravelMinutes(edge.durationSeconds / 60)} ${label}`;
}
export function hasUnknownRoadAccess(day) {
  return (day?.travelEdges || []).some(edge => verifiedTransferLabel(edge)?.endsWith('by road'));
}
export const ROAD_ACCESS_NOTE = 'Getting around: Road travel times are shown for planning. Shuttle/private-vehicle access depends on your travel dates; check access rules before setting out.';
export const SEASONAL_ROAD_LABEL = 'Seasonal roads · drive time depends on road openings';
/**
 * What the trip's drive times describe, said once per trip. The server records
 * it on each measured edge (routeTiming): current roads for an undated trip, or
 * the travel month. A dated trip carries it only for a seasonal detour.
 */
export function driveTimeNotes(plan) {
  const notes = [];
  const seasonal = [];
  const closures = [];
  let undatedSeasonal = false;
  let currentRoads = false;
  const months = new Set();
  const legName = (day, edge) => {
    const from = day.stops?.find(s => s.id === edge.sourceStopId)?.name;
    const to = day.stops?.find(s => s.id === edge.targetStopId)?.name;
    return from && to ? `${from} to ${to}` : null;
  };
  const shown = legs => legs.slice(0, 2).join(' and ') + (legs.length > 2 ? ` (and ${legs.length - 2} more)` : '');
  for (const day of plan?.days || []) {
    for (const edge of day.travelEdges || []) {
      const timing = edge?.routeTiming;
      if (!timing) continue;
      if (timing.seasonalRoadAccess === true && edge.status !== 'verified') {
        const leg = legName(day, edge);
        if (leg && !seasonal.includes(leg)) seasonal.push(leg);
        if (timing.basis === 'current_roads') undatedSeasonal = true;
        continue;
      }
      if (edge.status !== 'verified') continue;
      if (timing.seasonalClosureApplies === true) {
        const leg = legName(day, edge);
        if (leg && !closures.includes(leg)) closures.push(leg);
      }
      if (timing.basis === 'current_roads') currentRoads = true;
      else if (timing.basis === 'travel_month' && typeof timing.month === 'string') months.add(timing.month);
    }
  }
  if (seasonal.length) {
    notes.push(undatedSeasonal
      ? `Drive time from ${shown(seasonal)} depends on seasonal road openings: on today's roads it is a long detour, so no time is shown. Check it once your dates are set.`
      : `Drive time from ${shown(seasonal)} depends on seasonal road openings for your dates: on today's roads it is a long detour, and those roads can't be confirmed open for your trip yet, so no time is shown.`);
  }
  if (closures.length) {
    notes.push(`Drive time from ${shown(closures)} takes the long way around seasonal road closures that are in effect now and expected to last through your dates. Check road status before you go.`);
  }
  if (currentRoads) notes.push('Drive times were measured on today\'s roads because this trip has no dates; seasonal road openings and closures can change them.');
  if (months.size) notes.push(`Drive times are estimated for ${[...months].join(' and ')}, not exact dates.`);
  return notes;
}
function dayPresentation(day) {
  return { label: day.label, overnightLocation: day.overnightLocation, dayStructure: day.dayStructure,
    stops: (day.stops || []).map(s => ({ id: s.id, name: s.name, canonicalPlaceId: s.canonicalPlaceId, startTime: s.startTime, timeWindow: s.timeWindow, timingReason: s.timingReason, duration: s.duration, note: s.note, why: s.why, location: s.location && [s.location.lat, s.location.lon] })),
    edges: (day.travelEdges || []).map(e => [e.sourceStopId, e.targetStopId, e.travelMode, e.status, e.durationSeconds, e.operationalAccess]) };
}
export function tripRefinement(prior, next) {
  if (!prior?.days?.length || !next?.days?.length) return { isRefinement: false, changes: [] };
  const changedDayNumbers = next.days.filter((day, i) => {
    const old = prior.days.find((d, j) => (d.dayNumber || j + 1) === (day.dayNumber || i + 1));
    return !old || JSON.stringify(dayPresentation(old)) !== JSON.stringify(dayPresentation(day));
  }).map(day => day.dayNumber || next.days.indexOf(day) + 1);
  return { isRefinement: true, changes: ['trip_updated'], changedDayNumbers };
}
// Read compatibility for recorded/restored turns from before refinement metadata.
export function withTripRefinements(messages) {
  let prior = null;
  return messages.map(message => {
    const plan = message.canonicalPlan || message.itineraryPlan || message.plan;
    if (!plan?.days?.length) return message;
    const refinement = tripRefinement(prior, plan);
    prior = plan;
    return { ...message, refinement, presentation: message.presentation ? { ...message.presentation, refinement } : message.presentation };
  });
}

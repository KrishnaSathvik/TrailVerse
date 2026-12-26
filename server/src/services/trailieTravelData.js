'use strict';
const { assessPlaceEligibility } = require('../utils/modelFirstPlaceEligibility');
const { resolveHardConstraints, serializeHardConstraints } = require('../utils/hardConstraintAuthority');

const { createEvidenceReader, usableEvidence } = require('./trailieSimpleTools');
const { normalizeEvidenceLocation, validLocation } = require('../utils/trailieCanonicalLocation');
const { applyPlanPatch } = require('../utils/itineraryPlanPatch');
const { identityChangedStops, acceptedEdgesByPair } = require('../utils/stopIdentity');
const { resolveOperationalAccess, transferDates } = require('../utils/transferOperationalAccess');
const { transferRouteMode } = require('../utils/transferRouteMode');
const { OFFICIAL_PLACE_ACTIVITY_CANDIDATES } = require('../data/officialPlaceActivityCandidates');
const { officialFollowUrl } = require('./providers/webEvidenceProviderShared');
const { operationalFactsFromBundle, indexFactsByPlace, factsForStop } = require('../utils/operationalFactExtraction');
const { getEvidencePolicy } = require('../config/evidencePolicies');
const { tripGuidanceFromRules } = require('../utils/parkWideAccess');
const { normalizeCountryCode } = require('../utils/usPlanGeography');

const { lexical } = require('./providers/namedPlaceEquivalence');
const { placeNameParts } = require('../utils/placeNameParts');
const { resolveParkIdentity, parkIdentityKeys } = require('../utils/parkDestinationIdentity');
const { modelEvidenceValue } = require('../utils/modelEvidenceView');
const { RESOURCE_KINDS, normalized: resourceNameKey, resourceUrl, validResourceRequest } = require('../utils/travelResourceLinks');
const { hashPayload } = require('../utils/canonicalResponse');
const { routeWebSearchProvider } = require('./contextDev/contextDevConfig');
const { routeTimingBasis, routeTimingForModel, annotateRouteRow } = require('../utils/routeTiming');
const { CATEGORIES: BOOKING_CATEGORIES, buildTravelSearchLinks } = require('../utils/travelSearchLinks');

// Discovery (search) providers: their rows are followed to the official page.
const SEARCH_PROVIDERS = new Set(['brave', 'serper', 'tavily', 'context_dev']);
const text = { type: 'string', maxLength: 2000 };
const READ_TOOL = { name: 'read_travel', description: 'Get answer-ready travel facts and grounded places. Named places are explicit identity-resolution requests, independent of search documents. Ask once for the traveler problem. The backend resolves sources and coordinates. Travel times are measured only for the legs you list here; stop-to-stop routes for a proposed itinerary are measured after you propose it. Returned unresolved facts and unmeasured legs are unknown, not negative findings. Use existing fact topics only when narrowing the question; omit them for planning context.',
  input_schema: { type: 'object', additionalProperties: false, required: ['destination', 'question'], properties: {
    destination: text, question: text, topics: { type: 'array', maxItems: 8, items: text },
    dates: { type: 'object', properties: { startDate: text, endDate: text }, additionalProperties: false },
    constraints: { type: 'object', description: 'Traveler requirements that shape which facts matter. State hard restrictions the traveler gave with the memory field names: avoidExposure (true when they avoid exposed terrain or heights) and mobility {maxWalkMilesPerSegment, maxWalkMinutesPerSegment, wheelchair, stroller, avoidStairs}.' }, context: { type: 'object', properties: { start: text, end: text, lodging: text,
      explicitRegion: text, explicitCountry: text }, additionalProperties: false },
    places: { type: 'array', items: text },
    resources: { type: 'array', maxItems: 3, description: 'Only when booking or information links are useful or requested. Exact resource names and destinations; no URLs or inventory claims. Omit for ordinary itineraries.', items: {
      type: 'object', additionalProperties: false, required: ['name', 'destination', 'kind'], properties: {
        name: { type: 'string', maxLength: 200 }, destination: { type: 'string', maxLength: 200 },
        kind: { type: 'string', enum: RESOURCE_KINDS },
      },
    } },
    booking: { type: 'array', maxItems: 3, uniqueItems: true, description: 'Only when the traveler asks how to get there, about flights, where to stay or a rental car, or when a new trip plan needs travel logistics the traveler has not already settled. Ask only for the categories that apply to this traveler. The backend returns plain search links (Google Flights, Booking.com, a rental car search) for the park\'s practical gateway airports and towns, filled in with the known dates and travelers; never prices, availability or bookings. Put a departure city the traveler named in context.start; never guess one.', items: { type: 'string', enum: BOOKING_CATEGORIES } },
    travelMode: { type: 'string', enum: ['driving', 'walking', 'transit', 'bicycling'] },
    legs: { type: 'array', maxItems: 6, description: 'Optional. Ordered pairs of named places whose travel time matters to this decision (for example whether a day fits). Each is measured as a route; omit when travel time does not matter.', items: {
      type: 'object', additionalProperties: false, required: ['from', 'to'], properties: { from: text, to: text },
    } },
  } } };
const DEFAULT_MAX_ROUTE_LEGS = 6;
const PRE_LEGS_READ_TOOL_DESCRIPTION = 'Get answer-ready travel facts and grounded places. Named places are explicit identity-resolution requests, independent of search documents. Ask once for the traveler problem. The backend resolves sources, coordinates and dependent routes. Returned unresolved facts are unknown, not negative findings. Use existing fact topics only when narrowing the question; omit them for planning context.';
/**
 * Planning-time legs are opt-in: TRAILIE_PLANNING_LEGS=on enables them. Unset or any
 * other value gives the model exactly the pre-legs read_travel tool. Off by default
 * for the initial production rollout, until live behaviour has been verified.
 */
function planningLegsLimit(env = process.env) {
  return String(env.TRAILIE_PLANNING_LEGS || '').trim().toLowerCase() === 'on' ? DEFAULT_MAX_ROUTE_LEGS : 0;
}
const TOPIC_PROVIDERS = {
  destination_identity: ['nps', 'known_place'], overview: ['nps', 'direct_official_page', 'tavily'],
  activities: ['nps', 'known_place', 'direct_official_page', 'tavily'], alerts_closures: ['nps', 'direct_official_page', 'brave'],
  roads: ['nps', 'direct_official_page', 'brave'], trail_conditions: ['nps', 'direct_official_page', 'brave'],
  wildfire_smoke: ['nps', 'brave'], campgrounds: ['nps', 'ridb'], permits_reservations: ['ridb', 'direct_official_page', 'brave'],
  fees: ['nps', 'direct_official_page'], hours: ['nps', 'direct_official_page'], visitor_services: ['nps'],
  parking: ['nps'], accessibility: ['nps', 'direct_official_page', 'tavily'], vehicle_restrictions: ['nps'],
  rules: ['direct_official_page', 'brave'], pet_policy: ['direct_official_page', 'tavily'],
  transit: ['brave', 'serper'], local_business: ['serper', 'brave'], lodging_strategy: ['serper'],
  flight_strategy: [], weather_current: ['weather'], weather_forecast: ['weather'], climate_normals: ['weather'],
  astronomy: ['astronomy_compute'], fee_free_dates: ['fee_free_calendar'],
};
READ_TOOL.input_schema.properties.topics.items = { ...text, description: `Available fact topics: ${Object.keys(TOPIC_PROVIDERS).join(', ')}. Unknown topics return an explicit unresolved fact.` };
const FEE_FREE_QUESTION = /\bfee[- ]?free\b|\bfree (?:to enter|to get in|entry|entrance|admission|days?|park days?)\b/i;
/**
 * The calendar years a fee-free question is about: the years the traveler named, else the trip's
 * years, else this year. Once this year's days are all past, "which days are free?" means next year.
 */
function feeFreeYears({ question, userMessage, dates } = {}, at = new Date()) {
  const { FEE_FREE_DAYS_BY_YEAR } = require('./feeFreeDaysService');
  const named = `${question || ''} ${userMessage || ''}`.match(/\b20\d{2}\b/g);
  const trip = [dates?.startDate, dates?.endDate].filter(value => /^\d{4}-/.test(value || '')).map(value => value.slice(0, 4));
  const years = [...new Set((named || trip).map(Number))].sort();
  if (years.length) return years.slice(0, 2);
  const year = at.getUTCFullYear(), today = at.toISOString().slice(0, 10);
  const days = FEE_FREE_DAYS_BY_YEAR[year];
  return days?.every(day => day.date < today) && FEE_FREE_DAYS_BY_YEAR[year + 1] ? [year + 1] : [year];
}
// Typographic apostrophes are the same name ("Pa’rus Trail" = "Pa'rus Trail").
const nameKey = value => String(value || '').replace(/[\u2018\u2019\u02BC]/g, "'").trim().toLowerCase();
const OPERATIONAL_TOPICS = new Set(['alerts_closures', 'roads', 'trail_conditions', 'wildfire_smoke', 'vehicle_restrictions',
  'permits_reservations', 'parking', 'accessibility']);
const isOfficialRecord = row => (row?.quality?.authorityClass || row?.source?.sourceClass) === 'official_owner'
  && row?.source?.provider !== 'named_place';
/** Valid, de-duplicated legs (same pair once; a place to itself is not a leg). */
function normalizeLegs(legs) {
  const seen = new Set();
  const out = [];
  for (const leg of Array.isArray(legs) ? legs : []) {
    const from = typeof leg?.from === 'string' ? leg.from.trim() : '';
    const to = typeof leg?.to === 'string' ? leg.to.trim() : '';
    if (!from || !to) continue;
    const key = `${nameKey(from)}=>${nameKey(to)}`;
    if (nameKey(from) === nameKey(to) || seen.has(key)) continue;
    seen.add(key);
    out.push({ from, to });
  }
  return out;
}
// A requested name may carry stay dates or several places ("X June 20–23; Y June 23–24");
// each place inside it is resolved on its own, never the combined string.
function requestedPlaceNames(args, legs = []) {
  return uniqueNames([...(args.places || []), ...legs.flatMap(l => [l.from, l.to]), args.context?.start, args.context?.end, args.context?.lodging]
    .flatMap(name => placeNameParts(name)));
}
function uniqueNames(names) {
  const unique = new Map();
  for (const name of names) if (typeof name === 'string' && name.trim() && !unique.has(nameKey(name))) unique.set(nameKey(name), name.trim());
  return [...unique.values()];
}
function providerStrength(row) {
  if (row?.source?.provider === 'direct_official_page') return 5;
  if (row?.source?.provider === 'nps') return 4;
  if (row?.source?.provider === 'named_place') return 3;
  if ((row?.quality?.authorityClass || row?.source?.sourceClass) === 'official_owner') return 2;
  return 1;
}
function normalizedSourceUrl(row) {
  return String(row?.source?.url || row?.claim?.normalizedValue?.sourceUrl || '')
    .replace(/^https:\/\/home\.nps\.gov/i, 'https://www.nps.gov');
}
function npsAlertSelectionKey(row) {
  if (row.source?.provider !== 'nps') return null;
  const identity = row.claim?.identity || '';
  const alertTopics = ['alerts_closures', 'roads', 'trail_conditions', 'wildfire_smoke'];
  if (!identity.startsWith('alerts:') && !(alertTopics.includes(row.topic)
    && row.claim?.status === 'active' && row.source?.sourceId)) return null;
  // The NPS adapter fans one alert out into several topics. Its sourceId is
  // the original alert ID followed by that topic; the park homepage is not
  // an alert identity. Keep changed claims even when an ID is reused.
  const suffix = `:${row.topic}`;
  const sourceId = row.source?.sourceId;
  const alertId = sourceId
    ? (sourceId.endsWith(suffix) ? sourceId.slice(0, -suffix.length) : sourceId)
    : identity.replace(/^alerts:[^:]+:/, '');
  return `nps-alert|${row.entityId}|${alertId}|${hashPayload({
    text: row.claim?.text, value: row.claim?.normalizedValue,
    status: row.claim?.status, qualifiers: row.claim?.qualifiers, scope: row.scope,
  })}`;
}
/**
 * Remove alternative model-facing representations of the same source fact.
 * Full evidence stays in `s.evidence` for validation and exact identity binding.
 */
function deduplicateModelSelection(rows) {
  const bySource = new Map();
  for (const row of rows) {
    const url = normalizedSourceUrl(row);
    // One official collection/page may legitimately describe several distinct
    // named experiences. Collapse competing representations of the same named
    // fact, never every fact that happens to share its source URL.
    const factName = row.claim?.normalizedValue?.name;
    const key = npsAlertSelectionKey(row)
      || (url ? `${row.topic}|${url}|${factName ? nameKey(factName) : ''}` : `id|${row.evidenceId}`);
    const prior = bySource.get(key);
    if (!prior || providerStrength(row) > providerStrength(prior)) bySource.set(key, row);
  }
  const sourceRows = [...bySource.values()];
  const directTransitEntities = new Set(sourceRows.filter(row => row.topic === 'transit'
    && row.source?.provider === 'direct_official_page').map(row => row.entityId));
  const withoutDiscoveryDuplicates = sourceRows.filter(row => !(row.topic === 'transit'
    && row.source?.provider !== 'direct_official_page' && directTransitEntities.has(row.entityId)));
  const officialActivitiesByName = new Map();
  for (const row of withoutDiscoveryDuplicates) {
    if (row.topic !== 'activities' || row.source?.provider !== 'nps' || !row.claim?.normalizedValue?.name) continue;
    const key = nameKey(row.claim.normalizedValue.name);
    if (!officialActivitiesByName.has(key)) officialActivitiesByName.set(key, []);
    officialActivitiesByName.get(key).push(row);
  }
  return withoutDiscoveryDuplicates.filter(row => {
    if (row.topic !== 'activities' || row.source?.provider !== 'named_place' || !row.claim?.normalizedValue?.name) return true;
    // Only replace an identity-only row when exactly one official activity has
    // the same name. Ambiguous same-name places remain separate.
    return (officialActivitiesByName.get(nameKey(row.claim.normalizedValue.name)) || []).length !== 1;
  });
}
async function resolveDestination(name, { signal } = {}) {
  let parks = [];
  try {
    const nps = require('./npsService').getNpsService();
    // NPS full-text `q` matches any word, so "Zion National Park" returns the first
    // ten parks alphabetically. Match against the full (7-day cached) catalog instead.
    parks = nps.getCachedParks() || await nps.getAllParks();
    if (signal?.aborted) throw new Error('cancelled');
  } catch { /* catalog miss retains known-place resolution */ }
  const label = ` ${lexical(name)} `;
  const destinationAnchors = parks.filter(p => parkIdentityKeys(p).some(name => name.length >= 4 && label.includes(` ${name} `))).map(p => ({
    name:p.fullName, shortName:p.fullName?.replace(p.designation || '', '').trim(), parkCode:p.parkCode, source:'nps',sourceId:`nps:park:${p.parkCode}`,country:'US',sourceUrl:p.url,states:(p.states || '').split(',').filter(Boolean),latitude:p.latitude == null || p.latitude === '' ? null : Number(p.latitude),longitude:p.longitude == null || p.longitude === '' ? null : Number(p.longitude) }));
  // Exact or official-record-consistent qualified park name; never fuzzy.
  const identity = resolveParkIdentity(name, parks);
  if (identity) {
    const p = identity.park;
    return { identityMatch: identity.match, destinationAnchors, entityId: `nps:park:${p.parkCode}`, displayName: p.fullName, latitude: p.latitude == null || p.latitude === '' ? null : Number(p.latitude), longitude: p.longitude == null || p.longitude === '' ? null : Number(p.longitude),
      administrativeRegions: (p.states || '').split(',').filter(Boolean).map(code => ({code})), country: 'US', sourceUrl: p.url, sourceClass: 'official_owner' };
  }
  const slug = nameKey(name).replace(/[^a-z0-9]+/g, '-');
  const keys = Object.keys(OFFICIAL_PLACE_ACTIVITY_CANDIDATES).filter(k => k === `place:known:${slug}` || k.startsWith(`place:known:${slug}-`));
  return { destinationAnchors, entityId: keys.length === 1 ? keys[0] : `place:query:${slug}`, displayName: name };
}
function scopedSignal(signal, timeoutMs) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs); timer.unref?.();
  return { signal: controller.signal, dispose() { clearTimeout(timer); signal?.removeEventListener('abort', abort); } };
}
async function bounded(work, signal) {
  if (signal.aborted) throw new Error('cancelled');
  let abort;
  const cancelled = new Promise((_, reject) => { abort = () => reject(new Error('cancelled')); signal.addEventListener('abort', abort, { once: true }); });
  try { return await Promise.race([Promise.resolve().then(work), cancelled]); }
  finally { signal.removeEventListener('abort', abort); }
}

function createSimpleTravelTools({ broker, now = () => new Date(), destinationResolver = resolveDestination,
  reserveDiscovery = false, modelContextCeilingBytes = 36000, maxProviderRequests = 32, maxNamedPlaces = 48, placeBatchSize = 6, providerTimeoutMs = 8000, phaseTimeoutMs = 30000,
  maxRouteLegs = planningLegsLimit() } = {}) {
  if (![maxProviderRequests, maxNamedPlaces, placeBatchSize].every(n => Number.isInteger(n) && n > 0)) throw new TypeError('Invalid research budget');
  if (!Number.isInteger(maxRouteLegs) || maxRouteLegs < 0 || maxRouteLegs > DEFAULT_MAX_ROUTE_LEGS) throw new TypeError('Invalid route leg limit');
  const toolDefinition = maxRouteLegs === DEFAULT_MAX_ROUTE_LEGS ? READ_TOOL : structuredClone(READ_TOOL);
  if (maxRouteLegs === 0) {
    // Planning-time legs disabled: the model sees exactly the pre-legs tool.
    delete toolDefinition.input_schema.properties.legs;
    toolDefinition.description = PRE_LEGS_READ_TOOL_DESCRIPTION;
  } else if (maxRouteLegs !== DEFAULT_MAX_ROUTE_LEGS) toolDefinition.input_schema.properties.legs.maxItems = maxRouteLegs;
  if (typeof reserveDiscovery !== 'boolean') throw new TypeError('Invalid reserve discovery switch');
  if (!Number.isInteger(modelContextCeilingBytes) || modelContextCeilingBytes <= 0) throw new TypeError('Invalid model context ceiling');
  const reader = createEvidenceReader({ broker, now });
  const sessions = new Map();
  const sessionFor = id => {
    if (!sessions.has(id)) sessions.set(id, { evidence: [], reserve: new Map(), attempts: [], requests: 0, unresolved: [], request: null, entity: null, namedResolutions: new Map(), namedDiagnostics: [], resourceLinks: [], resourceRequests: new Set(), researchMs: 0 });
    return sessions.get(id);
  };
  async function read(s, provider, topic, entity, context, extra = {}) {
    if (context.signal?.aborted || s.researchMs >= phaseTimeoutMs || s.requests >= maxProviderRequests) {
      s.unresolved.push({ topic, entityId: entity?.entityId || null, destination: entity?.displayName || null,
        status: 'unresolved', reasonCode: 'research_allowance_reached',
        reason: 'Research allowance reached; this fact remains unconfirmed.' }); return [];
    }
    s.requests++;
    const stage = ['geocode_coordinate', 'named_place'].includes(provider) ? 'locating_places'
      : provider === 'google_maps' ? 'checking_routes'
        : provider === 'weather' ? 'checking_weather'
          : topic === 'activities' ? 'finding_places'
            : topic === 'permits_reservations' ? 'checking_permits'
              : ['alerts_closures', 'roads', 'trail_conditions', 'wildfire_smoke'].includes(topic) ? 'checking_current_conditions'
                : ['transit', 'parking', 'vehicle_restrictions', 'accessibility'].includes(topic) ? 'checking_transport'
                  : 'checking_sources';
    try { context.onProgress?.(stage); } catch { /* presentation cannot fail retrieval */ }
    const started = Date.now(), scope = scopedSignal(context.signal, providerTimeoutMs);
    let result;
    try { result = await bounded(() => reader.execute('read_travel', { provider, topic, entity,
      query: s.request?.question, temporalScope: s.request?.dates ? { mode: 'date_range', validFrom: s.request.dates.startDate, validThrough: s.request.dates.endDate } : undefined,
      relevance: { places: s.request?.places || [], constraints: s.request?.constraints || null },
      ...extra }, { ...context, signal: scope.signal, evidence: s.evidence }), scope.signal); }
    catch { result = { status: 'unavailable', evidence: [], reasonCode: scope.signal.aborted ? 'deadline_or_cancelled' : 'request_failed' }; }
    finally { scope.dispose(); }
    // Official pages: which reader served each page, whether it was cut, and why a fallback happened.
    const pageReads = provider === 'direct_official_page'
      ? (result.evidence || []).map(e => e.claim?.normalizedValue?.pageRead).filter(Boolean)
        .map(({ reader, truncated, fallbackFrom = null, fallbackReason = null }) => ({ reader, truncated, fallbackFrom, fallbackReason }))
      : [];
    s.attempts.push({ provider, topic, status: result.status, reasonCode: result.reasonCode || null,
      providerAttemptCount: result.providerAttemptCount ?? null, cost: result.cost || { costStatus: 'unknown', costUsd: null }, durationMs: Date.now() - started,
      ...(pageReads.length ? { pageReads } : {}) });
    if (provider === 'named_place') s.namedDiagnostics.push({ inputName: entity.displayName,
      querySent: result.placeDiagnostics?.querySent || null, providerStatus: result.status,
      resolutionStatus: result.evidence?.some(e=>!e.claim?.normalizedValue?.alternativeFor) ? 'resolved' : 'unresolved',
      rejectionReason: result.placeDiagnostics?.unresolvedReason || result.reasonCode || null,
      candidates: result.placeDiagnostics?.candidateDiagnostics || [] });
    for (const row of result.evidence || []) if (!s.evidence.some(e => e.evidenceId === row.evidenceId)) s.evidence.push(row);
    for (const row of result.reserve || []) if (row?.evidenceId && !s.reserve.has(row.evidenceId)) s.reserve.set(row.evidenceId, row);
    return result.evidence || [];
  }
  async function fact(s, topic, context) {
    const providers = TOPIC_PROVIDERS[topic];
    if (!providers) { s.unresolved.push({ topic, status: 'unsupported', reason: 'This information is not available through the connected travel sources.' }); return; }
    try { getEvidencePolicy(topic); } catch { s.unresolved.push({ topic, status: 'unsupported' }); return; }
    const parkAnchors = [...new Map((s.entity.destinationAnchors || [])
      .filter(anchor => anchor?.source === 'nps' && anchor?.parkCode && anchor?.sourceId?.startsWith('nps:park:'))
      .map(anchor => [anchor.sourceId, anchor])).values()];
    if (topic === 'activities' && !s.entity.entityId.startsWith('nps:park:') && parkAnchors.length > 1) {
      const reads = await Promise.all(parkAnchors.map(async anchor => ({ anchor, rows: await read(s, 'nps', topic, {
        entityId: anchor.sourceId,
        displayName: anchor.name || anchor.shortName || anchor.parkCode,
        destinationAnchors: [anchor],
      }, context) })));
      for (const { anchor, rows: parkRows } of reads) if (!parkRows.length
        && !s.unresolved.some(item => item.topic === topic && item.entityId === anchor.sourceId)) {
        s.unresolved.push({ topic, entityId: anchor.sourceId,
          destination: anchor.name || anchor.shortName || anchor.parkCode,
          status: 'unresolved', reasonCode: 'official_activity_read_incomplete',
          reason: 'Official activity research did not return usable evidence for this park.' });
      }
      const rows = reads.flatMap(result => result.rows);
      if (!rows.length) s.unresolved.push({ topic, status: 'unresolved', reason: 'No usable source-backed fact was returned.' });
      return;
    }
    // Capability selection, not language interpretation. Try one suitable source;
    // unavailability does not trigger an autonomous alternate search strategy.
    let provider = providers[0];
    if (!s.entity.entityId.startsWith('nps:park:')) provider = s.entity.entityId.startsWith('place:known:') && providers.includes('known_place') ? 'known_place' : providers.find(p => !['nps', 'ridb', 'known_place'].includes(p));
    provider = routeWebSearchProvider(provider, topic);
    if (!provider) { s.unresolved.push({ topic, status: 'unsupported' }); return; }
    let entity = s.entity;
    if (['weather', 'astronomy_compute'].includes(provider)) {
      const position = s.evidence.find(e => validLocation(e.claim?.normalizedValue?.location));
      if (!position) { s.unresolved.push({ topic, status: 'unresolved', reason: 'The location could not be confirmed.' }); return; }
      entity = { entityId: position.evidenceId, displayName: s.entity.displayName };
    }
    if (provider === 'direct_official_page' && !entity.sourceUrl) {
      provider = routeWebSearchProvider(providers.find(p => SEARCH_PROVIDERS.has(p)), topic);
      if (!provider) { s.unresolved.push({topic, status: 'unresolved', reason: 'No official source is established for this place.'}); return; }
    }
    if (topic === 'fee_free_dates') {
      // The calendar is national and yearly, so it is read by year even when the traveler gave no trip dates.
      const years = feeFreeYears({ question: s.request?.question, userMessage: context.userMessage, dates: s.request?.dates }, now());
      const found = await Promise.all(years.map(year => read(s, provider, topic, entity, context, {
        temporalScope: { mode: 'date_range', validFrom: `${year}-01-01`, validThrough: `${year}-12-31` } })));
      if (!found.flat().length) s.unresolved.push({ topic, status: 'unresolved', reason: 'The fee-free days for that year are not available.' });
      return;
    }
    const rows = await read(s, provider, topic, entity, context, provider === 'direct_official_page' ? {webScope: {sourceUrl: entity.sourceUrl}} : {});
    // Source discovery and reading the discovered official page are one dependency,
    // not another search strategy. Search snippets never become verified access.
    if (SEARCH_PROVIDERS.has(provider)) await Promise.all(rows.slice(0, 3).map(row => {
      const url = row.source?.url || row.claim?.normalizedValue?.url;
      return officialFollowUrl(url) ? read(s, 'direct_official_page', topic, entity, context, {webScope: {sourceUrl: url}}) : null;
    }));
    if (!rows.length) s.unresolved.push({ topic, status: 'unresolved', reason: 'No usable source-backed fact was returned.' });
  }
  function placeRow(s, name) {
    const rows = s.evidence.filter(e => !['destination_identity', 'stop_coordinates'].includes(e.topic)
      && usableEvidence(e, now(), {authoritative:true})
      && !(e.claim?.normalizedValue?.alternativeFor && nameKey(e.claim.normalizedValue.alternativeFor)===nameKey(name))
      && [e.claim?.normalizedValue?.name, e.source?.provider === 'named_place' ? e.claim?.normalizedValue?.requestedName : null]
        .some(n => n && nameKey(n) === nameKey(name)));
    // A record without a usable location (some NPS records carry none) never hides
    // a same-name identity that has one.
    // An official owner record outranks a commercial identity for the same name:
    // it carries the suitability and access facts validation is judged on.
    const located = rows.filter(e => validLocation(e.claim?.normalizedValue?.location));
    return located.find(isOfficialRecord)
      || located.find(e => (e.quality?.authorityClass || e.source?.sourceClass) === 'official_owner') || located[0] || rows[0];
  }
  // Exact-name official activity record from this destination's own provider
  // read that the per-read budget held back. Identity-only promotion: no fetch,
  // no fuzzy or proximity match, never a different place.
  function promoteReserved(s, name) {
    const row = [...s.reserve.values()].find(e => isOfficialRecord(e) && e.topic === 'activities'
      && nameKey(e.claim?.normalizedValue?.name) === nameKey(name)
      && validLocation(e.claim?.normalizedValue?.location) && usableEvidence(e, now(), { authoritative: true }));
    if (!row) return null;
    s.reserve.delete(row.evidenceId);
    if (!s.evidence.some(e => e.evidenceId === row.evidenceId)) s.evidence.push(row);
    return row;
  }
  function queryProvenance(s, name, context) {
    const explicit = field => s.request?.context?.[field] && context.userMessage?.includes(s.request.context[field]) ? s.request.context[field] : null;
    return {rawTravelerPlaceText:context.userMessage?.includes(name) ? name : null,
      explicitTravelerRegion:explicit('explicitRegion'), explicitTravelerCountry:explicit('explicitCountry'),
      destinationAnchors:s.entity?.destinationAnchors || [], destinationNames: s.entity?.displayName ? [s.entity.displayName] : [],
      contextualRegions: s.entity?.administrativeRegions || []};
  }
  async function resolveNamedPlaces(s, names, context) {
    const requested=uniqueNames(names);
    for (let offset = 0; offset < requested.length; offset += placeBatchSize) {
    await Promise.all(requested.slice(offset, offset + placeBatchSize).map(async name => {
      if (validLocation(placeRow(s,name)?.claim?.normalizedValue?.location) || s.namedResolutions.has(nameKey(name))) return;
      const reasonCode = context.signal?.aborted || s.researchMs >= phaseTimeoutMs ? 'research_time_budget_exceeded'
        : s.namedResolutions.size >= maxNamedPlaces ? 'named_place_limit_exceeded'
          : s.requests >= maxProviderRequests ? 'provider_request_budget_exceeded' : null;
      if (reasonCode) {
        if (!s.unresolved.some(u => u.place === name && u.reasonCode === reasonCode)) {
          s.unresolved.push({place:name,status:'unresolved',reasonCode,reason:'Research budget reached; this place remains unverified.',requested:requested.length,maximum:reasonCode==='named_place_limit_exceeded'?maxNamedPlaces:maxProviderRequests});
          s.namedDiagnostics.push({inputName:name,querySent:null,providerStatus:'not_attempted',resolutionStatus:'unresolved',rejectionReason:reasonCode,candidates:[]});
        }
        return;
      }
      s.namedResolutions.set(nameKey(name), null);
      const reserved = promoteReserved(s, name);
      if (reserved) { s.namedResolutions.set(nameKey(name), reserved.evidenceId); return; }
      const officialMatches=s.evidence.filter(e=>e.topic==='destination_identity' && e.source?.provider !== 'geocode_coordinate'
        && usableEvidence(e,now(),{authoritative:true}) && [e.claim?.normalizedValue?.name, ...(e.source?.provider === 'nps' ? e.claim?.normalizedValue?.identityAliases || [] : [])].some(alias => nameKey(alias) === nameKey(name)));
      const official = officialMatches.length === 1 ? officialMatches[0] : null;
      if (official) {
        const row=structuredClone(official); row.topic='activities'; row.evidenceId=`${official.evidenceId}:place`;
        row.evidenceId += `:${nameKey(name)}`;
        row.claim.normalizedValue.canonicalPlaceName = row.claim.normalizedValue.name;
        row.claim.normalizedValue.name = name;
        s.evidence.push(row); s.namedResolutions.set(nameKey(name),row.evidenceId); return;
      }
      const rows=await read(s,'named_place','activities',{entityId:`place:request:${nameKey(name)}`,displayName:name},context,
        {queryProvenance:queryProvenance(s,name,context)});
      const row=rows.find(r=>r.claim?.status === 'resolved_place_identity' && !r.claim?.normalizedValue?.alternativeFor && validLocation(r.claim?.normalizedValue?.location));
      if (row) s.namedResolutions.set(nameKey(name),row.evidenceId);
      else s.unresolved.push({place:name,status:'unresolved',reason:'No unambiguous source-backed place identity was established.'});
    }));
    }
    return requested.map(name=>placeRow(s,name)).filter(Boolean);
  }
  async function groundCoordinates(s, rows, context) {
    await Promise.all(rows.map(async row => {
      const v = row.claim?.normalizedValue;
      if (!v?.name || validLocation(v.location)) return;
      const raw = context.userMessage?.includes(v.name) ? v.name : null;
      const explicit = field => s.request?.context?.[field] && context.userMessage?.includes(s.request.context[field]) ? s.request.context[field] : null;
      const geo = await read(s, 'geocode_coordinate', 'stop_coordinates', { entityId: row.entityId }, context, {
        query: `${v.name}, ${s.entity?.displayName || ''}`, queryProvenance: { rawTravelerPlaceText: raw,
          groundedPlaceText: v.name, explicitTravelerRegion: explicit('explicitRegion'), explicitTravelerCountry: explicit('explicitCountry'),
          destinationAnchors:s.entity?.destinationAnchors || [], destinationNames: s.entity?.displayName ? [s.entity.displayName] : [], contextualRegions: s.entity?.administrativeRegions || [] } });
      const located = geo.find(e => validLocation(e.claim?.normalizedValue?.location));
      if (located) v.location = structuredClone(located.claim.normalizedValue.location);
      else s.unresolved.push({ place: v.name, topic: 'stop_coordinates', status: 'unresolved' });
    }));
  }
  /** A still-usable measured route for exactly this pair and mode, or null. */
  function measuredRoute(s, a, b, mode) {
    return s.evidence.find(e => e.topic === 'driving_time' && e.scope?.route?.originEntityId === a?.evidenceId
      && e.scope?.route?.destinationEntityId === b?.evidenceId && e.scope?.route?.travelMode === mode
      && usableEvidence(e, now())) || null;
  }
  /**
   * What the routes of this turn are measured for: the traveler's dates, their
   * travel month, or (undated) current roads. Never a date they did not give;
   * see utils/routeTiming. The model's research dates keep their existing role.
   */
  function routeTiming(s, context) {
    const modelStartDate = s.request?.dates?.startDate || null;
    if (!s.timing || s.timing.modelStartDate !== modelStartDate) {
      s.timing = { modelStartDate, value: routeTimingBasis({ modelStartDate,
        formData: context.requestContext?.formData || null, travelDates: context.travelDates || null,
        planningDates: context.snapshot?.planningState?.dates || null, now: now(),
        timeZone: context.travelDates?.timeZone || null }) };
    }
    return s.timing.value;
  }
  async function routes(s, pairs, context, mode) {
    if (!mode) return;
    const timing = routeTiming(s, context);
    await Promise.all(pairs.map(async ([a, b]) => {
      if (!validLocation(a?.claim?.normalizedValue?.location) || !validLocation(b?.claim?.normalizedValue?.location)) return;
      if (measuredRoute(s, a, b, mode)) return;
      const rows = await read(s, 'google_maps', 'driving_time', s.entity || {}, context, { routeScope: {
        origin: { entityId: a.evidenceId }, destination: { entityId: b.evidenceId }, travelMode: mode,
        departureTimeBucket: timing.departureTimeBucket } });
      if (!rows.length) { s.unresolved.push({ topic: 'driving_time', origin: a.evidenceId, destination: b.evidenceId, status: 'unresolved' }); return; }
      // Record what each measurement describes; a likely seasonal-closure detour
      // keeps no time unless the closure is expected to hold for the trip's dates
      // (utils/routeTiming). Session rows only.
      for (const row of rows) {
        if (row?.topic !== 'driving_time') continue;
        const index = s.evidence.findIndex(e => e.evidenceId === row.evidenceId);
        const current = index >= 0 ? s.evidence[index] : row;
        if (current.claim?.normalizedValue?.routeTiming) continue;
        const annotated = annotateRouteRow(current, { timing, origin: a.claim.normalizedValue.location, destination: b.claim.normalizedValue.location });
        if (index >= 0) s.evidence[index] = annotated.row;
        if (annotated.seasonalRoadAccess) s.unresolved.push({ topic: 'driving_time', origin: a.evidenceId, destination: b.evidenceId,
          status: 'unresolved', reasonCode: 'seasonal_road_access',
          reason: timing.basis === 'current_roads'
            ? 'On current roads this drive is a long detour, likely around a seasonal road closure; its in-season time is unknown until travel dates are set.'
            : 'On today\'s roads this drive is a long detour, likely around a seasonal road closure, and whether that road is open for the travel dates cannot be verified; its time depends on seasonal road openings.' });
      }
    }));
  }
  // Park-wide access rules for every official park on the trip: one official-only
  // discovery per park, then its official pages. Same machinery for any park.
  async function parkAccess(s, context) {
    const parks = new Map();
    if (s.entity?.entityId?.startsWith('nps:park:')) parks.set(s.entity.entityId, { entityId: s.entity.entityId, displayName: s.entity.displayName });
    for (const a of s.entity?.destinationAnchors || []) if (a.sourceId?.startsWith('nps:park:') && !parks.has(a.sourceId)) parks.set(a.sourceId, { entityId: a.sourceId, displayName: a.name });
    await Promise.all([...parks.values()].slice(0, 3).map(async park => {
      const rows = await read(s, routeWebSearchProvider('brave', 'transit'), 'transit', park, context);
      await Promise.all(rows.slice(0, 2).map(row => {
        const url = row.source?.url || row.claim?.normalizedValue?.url;
        return officialFollowUrl(url) ? read(s, 'direct_official_page', 'transit', park, context, { webScope: { sourceUrl: url } }) : null;
      }));
    }));
  }
  function parkRules(s) {
    return s.evidence.filter(e => e.source?.provider === 'direct_official_page' && usableEvidence(e, now(), { authoritative: true }))
      .flatMap(e => e.claim?.normalizedValue?.parkRules || []);
  }
  // The listing whose name is the request, else the one listing whose name holds
  // every word of the request minus booking words ("Half Dome permit" for
  // "Half Dome Permits", "Upper Pines Campground" for "UPPER PINES"), when only
  // one listing identity does.
  function matchingListings(listings, name, identityOf) {
    const exact = listings.filter(row => resourceNameKey(row.claim?.normalizedValue?.name) === resourceNameKey(name));
    if (exact.length) return exact;
    const core = ` ${resourceNameKey(name).replace(/\b(?:permits?|lottery|lotteries|reservations?|campground|campsites?|tickets?|day hike|day hikers?)\b/g, ' ').replace(/\s+/g, ' ').trim()} `;
    if (core.trim().split(' ').join('').length < 4) return [];
    const containing = listings.filter(row => ` ${resourceNameKey(row.claim?.normalizedValue?.name)} `.includes(core));
    return new Set(containing.map(row => identityOf(row.claim?.normalizedValue))).size === 1 ? containing : [];
  }
  async function resourceLinks(s, requested, context) {
    for (const resource of requested || []) {
      const key = resourceNameKey(`${resource.kind} ${resource.name} ${resource.destination}`);
      if (s.resourceRequests.has(key)) continue;
      s.resourceRequests.add(key);
      let entity = s.entity;
      if (resourceNameKey(resource.destination) !== resourceNameKey(entity.displayName)) {
        entity = await bounded(() => destinationResolver(resource.destination, { signal: context.signal }), context.signal);
      }
      let rows = [...s.evidence, ...s.reserve.values()];
      const ridbTopic = resource.kind === 'campground' ? 'campgrounds' : resource.kind === 'permit' ? 'permits_reservations' : null;
      if (ridbTopic && entity.entityId?.startsWith('nps:park:')
        && !rows.some(row => row.source?.provider === 'ridb' && row.entityId === entity.entityId)) {
        await read(s, 'ridb', ridbTopic, entity, context);
        rows = [...s.evidence, ...s.reserve.values()];
      }
      const listings = rows.filter(row => row.entityId === entity.entityId && row.evidenceType === 'fact'
        && usableEvidence(row, now()) && row.source?.provider === 'ridb' && row.topic === ridbTopic);
      let matches = matchingListings(listings, resource.name, value => value?.facilityId);
      const identities = new Set(matches.map(row => row.claim?.normalizedValue?.facilityId).filter(Boolean));
      if (identities.size > 1) {
        s.unresolved.push({ topic: 'local_business', resource: resource.name, reasonCode: 'resource_identity_ambiguous' }); continue;
      }
      const listing = matches[0];
      const value = listing?.claim?.normalizedValue;
      const reservationUrl = resourceUrl(value?.reservationUrl);
      const listingUrl = resourceUrl(value?.listingUrl);
      if (reservationUrl || listingUrl) {
        if (!s.evidence.some(row => row.evidenceId === listing.evidenceId)) s.evidence.push(listing);
        s.resourceLinks.push({ resourceName: resource.name, destination: resource.destination, resourceKind: resource.kind,
          evidenceRef: listing.evidenceId, reservationUrl, listingUrl: listingUrl || reservationUrl,
          linkKind: reservationUrl ? 'reservation' : 'listing',
          verification: value?.linkSource === 'listing_id' ? 'recreation_gov_listing_id' : 'provider_returned_url', currentAvailability: null, price: null });
        continue;
      }
      // A campground RIDB doesn't link (not in the park's RIDB pages, or not marked
      // reservable there) can still carry the park's own NPS reservation link.
      if (resource.kind === 'campground' && entity.entityId?.startsWith('nps:park:')) {
        const npsRows = () => [...s.evidence, ...s.reserve.values()].filter(row => row.entityId === entity.entityId
          && row.evidenceType === 'fact' && row.source?.provider === 'nps' && row.topic === 'campgrounds' && usableEvidence(row, now()));
        if (!npsRows().length) await read(s, 'nps', 'campgrounds', entity, context);
        const npsMatches = matchingListings(npsRows(), resource.name, value => value?.name && resourceNameKey(value.name));
        const npsListing = npsMatches.length === 1 ? npsMatches[0] : null;
        const npsUrl = resourceUrl(npsListing?.claim?.normalizedValue?.reservationUrl);
        if (npsUrl) {
          if (!s.evidence.some(row => row.evidenceId === npsListing.evidenceId)) s.evidence.push(npsListing);
          s.resourceLinks.push({ resourceName: resource.name, destination: resource.destination, resourceKind: resource.kind,
            evidenceRef: npsListing.evidenceId, reservationUrl: npsUrl, listingUrl: npsUrl, linkKind: 'reservation',
            verification: 'nps_reservation_url', currentAvailability: null, price: null });
          continue;
        }
      }
      // One existing search/extract dependency, no retry or new model phase.
      const found = await read(s, 'tavily', 'local_business', entity, context, { webScope: { resource: {
        ...resource, ...(value?.facilityId ? { facilityId: value.facilityId } : {}),
      } } });
      const links = found.filter(row => row.claim?.status === 'verified_resource_link' && usableEvidence(row, now()));
      if (links.length) s.resourceLinks.push(...links.slice(0, 2).map(row => ({ ...row.claim.normalizedValue, evidenceRef: row.evidenceId })));
      else s.unresolved.push({ topic: 'local_business', resource: resource.name, destination: resource.destination,
        reasonCode: 'resource_link_unverified', reason: 'No exact resource page could be verified. Availability and price remain unknown.' });
    }
  }
  // Plain booking search links, built locally from the park catalog entity and
  // admitted trip state: no provider request, no price or availability. The row
  // is evidence so the guard accepts exactly these URLs in Things to Know.
  function travelSearchLinks(s, args, context) {
    const entityId = String(s.entity?.entityId || '');
    if (!entityId.startsWith('nps:park:')) {
      s.unresolved.push({ topic: 'travel_booking', reasonCode: 'booking_links_need_park', reason: 'Booking search links are available for National Park Service sites.' });
      return;
    }
    const links = buildTravelSearchLinks({
      park: { parkCode: entityId.slice('nps:park:'.length), displayName: s.entity.displayName,
        latitude: s.entity.latitude, longitude: s.entity.longitude },
      planningState: context.snapshot?.planningState || {}, requestedDates: args.dates, categories: args.booking,
      request: { formData: context.requestContext?.formData || null, userMessage: context.userMessage || '', statedStart: args.context?.start || null } });
    if (!links) return;
    const at = now();
    const evidenceId = `travel_search_links:${entityId}:${hashPayload(links).slice(0, 16)}`;
    s.travelSearchLinks = links;
    s.evidence = s.evidence.filter(row => row.source?.provider !== 'travel_search_links');
    s.evidence.push({ evidenceId, entityId, topic: 'travel_booking', evidenceType: 'fact',
      claim: { status: 'search_links', text: links.note, normalizedValue: links },
      source: { provider: 'travel_search_links', sourceClass: 'generated_search_link', url: null },
      observation: { observedAt: at.toISOString(), expiresAt: new Date(+at + 7 * 864e5).toISOString() },
      quality: { conflictStatus: 'none' } });
  }
  async function research(args, context, s) {
    s.request = args;
    // Legs disabled: ignore any `legs` argument entirely, exactly as before the capability.
    const allLegs = maxRouteLegs === 0 ? [] : normalizeLegs(args.legs);
    const measuredLegs = allLegs.slice(0, maxRouteLegs);
    const legMode = transferRouteMode(context.snapshot?.planningState?.transportation || {}, { requestedMode: args.travelMode }).mode;
    const started = Date.now(), phase = scopedSignal(context.signal, Math.max(1, phaseTimeoutMs - s.researchMs));
    const ctx = { ...context, signal: phase.signal };
    try {
      s.entity = await bounded(() => destinationResolver(args.destination, {signal: phase.signal}), phase.signal);
      const e = s.entity;
      // Catalog coordinates are admitted only from the injected/trusted resolver,
      // never from model request coordinates (the schema exposes none).
      if (e.sourceClass && Number.isFinite(e.latitude) && Number.isFinite(e.longitude)) {
        s.evidence.push(normalizeEvidenceLocation({ evidenceId: `catalog:${e.entityId}`, entityId: e.entityId, topic: 'destination_identity',
          claim: { identity: e.entityId, normalizedValue: { name: e.displayName, latitude: e.latitude, longitude: e.longitude,
            countryCode: e.country ? String(e.country).trim().toUpperCase() : 'US' } },
          source: { provider: 'nps', sourceClass: e.sourceClass, sourceId: e.entityId, url: e.sourceUrl },
          observation: { observedAt: now().toISOString(), expiresAt: new Date(+now() + 86400000).toISOString() } }));
      }
      // Every catalog anchor is an independent destination, not just search context.
      // Reuse trusted catalog identity without another provider request.
      for (const anchor of e.destinationAnchors || []) {
        if (anchor.source !== 'nps' || !anchor.sourceId?.startsWith('nps:park:')
          || !Number.isFinite(anchor.latitude) || !Number.isFinite(anchor.longitude)
          || s.evidence.some(row => row.topic === 'destination_identity' && row.claim?.identity === anchor.sourceId)) continue;
        const row = normalizeEvidenceLocation({ evidenceId: `catalog:${anchor.sourceId}`, entityId: anchor.sourceId,
          topic: 'destination_identity', claim: { identity: anchor.sourceId, normalizedValue: {
            name: anchor.name, identityAliases: [anchor.shortName, anchor.parkCode].filter(Boolean),
            latitude: anchor.latitude, longitude: anchor.longitude, countryCode: anchor.country,
          } }, source: { provider: 'nps', sourceClass: 'official_owner', sourceId: anchor.sourceId, url: anchor.sourceUrl },
          observation: { observedAt: now().toISOString(), expiresAt: new Date(+now() + 86400000).toISOString() } });
        if (validLocation(row.claim?.normalizedValue?.location)) s.evidence.push(row);
      }
      const requestedTopics = args.topics?.length ? args.topics : (args.resources?.length || args.booking?.length) ? [] : ['overview', 'activities', 'alerts_closures'];
      const topics = [...new Set([...requestedTopics, ...(args.constraints?.mobility ? ['accessibility'] : []), ...(args.constraints?.pets ? ['pet_policy'] : [])])].slice(0, 8);
      if (FEE_FREE_QUESTION.test(`${args.question} ${context.userMessage || ''}`) && !topics.includes('fee_free_dates')) topics.push('fee_free_dates');
      const dependent = topics.filter(t => ['weather_current', 'weather_forecast', 'climate_normals', 'astronomy'].includes(t));
      const locationReady = s.evidence.some(row => validLocation(row.claim?.normalizedValue?.location));
      await Promise.all([...topics.filter(t => locationReady || !dependent.includes(t)).map(t => fact(s, t, ctx)), ...(topics.length ? [parkAccess(s, ctx)] : [])]);
      // Traveler-requested places first so destination locality grounding cannot
      // starve their named-place budget or reorder their diagnostics.
      const requestedPlaces = requestedPlaceNames(args, measuredLegs);
      await resolveNamedPlaces(s, requestedPlaces, ctx);
      // Non-NPS destinations (place:query / place:known without catalog coords) resolve
      // as a locality through the same named_place path — no extra provider or model call.
      // Runs after the traveler's places, so it cannot steal their named-place budget.
      // It also runs when places were requested but none resolved to a location:
      // otherwise a city trip whose attractions miss the geocoder ("San Diego Zoo")
      // has no U.S. grounding at all and is rejected as us_geography_unsupported.
      // When the place provider itself failed, one more lookup would fail the same way.
      const requestedKeys = new Set(requestedPlaces.map(nameKey));
      const placeProviderFailed = requestedPlaces.length > 0 && !s.namedDiagnostics.some(d => requestedKeys.has(nameKey(d.inputName))
        && !['failed', 'unavailable', 'unsupported', 'cancelled', 'not_attempted'].includes(d.providerStatus));
      const anyRequestedPlaceLocated = requestedPlaces.some(name => validLocation(placeRow(s, name)?.claim?.normalizedValue?.location));
      const needsLocalityDestination = !anyRequestedPlaceLocated && !placeProviderFailed && !(args.resources?.length && !topics.length)
        && !s.evidence.some(row => row.topic === 'destination_identity')
        && e?.displayName
        && /^place:(query|known):/i.test(String(e.entityId || ''));
      if (needsLocalityDestination) {
        await resolveNamedPlaces(s, [e.displayName], ctx);
        const locality = placeRow(s, e.displayName);
        const value = locality?.claim?.normalizedValue;
        if (locality && validLocation(value?.location)) {
          const countryCode = normalizeCountryCode(value.countryCode || value.country || null);
          s.evidence.push(normalizeEvidenceLocation({
            evidenceId: `locality:${e.entityId}`,
            entityId: e.entityId,
            topic: 'destination_identity',
            claim: {
              identity: e.entityId,
              normalizedValue: {
                name: e.displayName,
                latitude: value.location.lat,
                longitude: value.location.lon,
                ...(countryCode ? { countryCode } : {}),
              },
            },
            source: {
              provider: locality.source?.provider || 'named_place',
              sourceClass: locality.source?.sourceClass || 'commercial_structured',
              sourceId: locality.claim?.identity || e.entityId,
              url: locality.source?.url || null,
            },
            observation: {
              observedAt: now().toISOString(),
              expiresAt: new Date(+now() + 86400000).toISOString(),
            },
          }));
        }
      }
      // Discovery records do not need coordinates merely to inform planning.
      // Ground only identities the model explicitly requested here; a newly
      // proposed stop is grounded later at finalization. This keeps multi-park
      // activity fan-out from multiplying geocoder work.
      const places = requestedPlaces.map(name => placeRow(s, name)).filter(Boolean);
      await groundCoordinates(s, places, ctx);
      // Planning-time travel evidence: only the legs the model asked for, through
      // the same routing path finalization uses (so a measured leg is reused there).
      if (measuredLegs.length && legMode) {
        await routes(s, measuredLegs.map(l => [placeRow(s, l.from), placeRow(s, l.to)]).filter(([a, b]) => a && b), ctx, legMode);
      }
      if (!locationReady) await Promise.all(dependent.map(t => fact(s, t, ctx)));
      await resourceLinks(s, args.resources, ctx);
      if (args.booking?.length) travelSearchLinks(s, args, context);
      // Transfer routing is finalized against the proposed stop order and activity groups.
      // Research order is not itinerary order.
    } catch { s.unresolved.push({ topic: 'destination_identity', status: 'unavailable', reason: 'The destination lookup did not finish.' }); }
    finally { s.researchMs += Date.now() - started; phase.dispose(); }
    const facts = []; let bytes = 0;
    const state = context.snapshot?.planningState || {};
    const armed = resolveHardConstraints({ priorValidation: state.validationConstraints, admittedState: state,
      turnConstraints: [args.constraints] });
    const activeRestrictions = serializeHardConstraints(armed);
    const eligibilityEvidence = s.evidence.filter(e => usableEvidence(e, now(), { authoritative: true }));
    // Keep resolved identities in the synthesis budget ahead of discovery prose.
    // Synthesis budget order: places the model asked to resolve, then official
    // access/safety facts, then other named places, then the rest. Access facts
    // must never be crowded out by discovery records.
    const requestedIds = new Set(requestedPlaceNames(args, measuredLegs)
      .map(name => placeRow(s, name)?.evidenceId).filter(Boolean));
    // Test-only opt-in: visibility does not promote a row into guard authority.
    // Only records the existing exact-name promotion path can ground without a
    // new coordinate lookup are discoverable here. No provider work occurs.
    const activeIds = new Set(s.evidence.map(e => e.evidenceId));
    const discoverable = reserveDiscovery ? [...s.reserve.values()].filter(e => !activeIds.has(e.evidenceId)
      && isOfficialRecord(e) && e.topic === 'activities' && e.claim?.normalizedValue?.name
      && validLocation(e.claim?.normalizedValue?.location) && usableEvidence(e, now(), { authoritative: true })) : [];
    const selectionPool = [...s.evidence, ...discoverable];
    const parkWideAccess = tripGuidanceFromRules(parkRules(s), transferDates(context.snapshot?.planningState?.dates));
    const requestedNameKeys = new Set(requestedPlaceNames(args, measuredLegs).map(nameKey));
    const accessRequested = /\b(shuttle|transit|transfer|access)\b/i.test(args.question || '');
    const deduplicatedSelection = deduplicateModelSelection(selectionPool);
    const selectionTier = e => {
      const name = e.claim?.normalizedValue?.name;
      const named = Boolean(name && usableEvidence(e, now(), { authoritative: true }));
      const requested = named && (requestedIds.has(e.evidenceId) || requestedNameKeys.has(nameKey(name)));
      const officialActivity = e.topic === 'activities' && e.source?.provider === 'nps';
      if (requested && officialActivity) return 0;
      if (accessRequested && e.topic === 'transit' && e.source?.provider === 'direct_official_page') return 1;
      if (OPERATIONAL_TOPICS.has(e.topic)) return 2;
      if (requested) return 3;
      if (officialActivity) return 4;
      return named ? 5 : 6;
    };
    const orderedEvidence=deduplicatedSelection.map((e,i)=>({e,i,t:selectionTier(e)})).sort((a,b)=>a.t-b.t||a.i-b.i).map(x=>x.e);
    for (const e of orderedEvidence) {
      if (e.source?.provider === 'travel_search_links') continue;
      const fact = {evidenceId:e.evidenceId, topic:e.topic, fact:e.claim?.text, value:modelEvidenceValue(e.claim?.normalizedValue),
        source:e.source?.url, authority:e.source?.sourceClass, observation:e.observation};
      if (activeRestrictions && e.claim?.normalizedValue?.name) {
        const assessment = assessPlaceEligibility(e, activeIds.has(e.evidenceId) ? eligibilityEvidence : [...eligibilityEvidence, e], { avoidExposure: armed.avoidExposure,
          planningState: { mobility: { ...state.mobility, ...armed.mobility }, travelers: state.travelers,
            preferences: { avoidExposure: armed.avoidExposure } } });
        fact.eligibility = { restrictions: activeRestrictions, status: assessment.status,
          reasonCodes: assessment.reasonCodes, evidence: assessment.records.map(r => ({ evidenceId: r.evidenceId,
            exposureLevel: r.claim?.normalizedValue?.exposureLevel ?? null })) };
      }
      const size = Buffer.byteLength(JSON.stringify(fact));
      if (facts.length >= 48 || bytes + size > 28000) continue;
      facts.push(fact); bytes += size;
    }
    const namedPlaceResolutions = requestedPlaceNames(args, measuredLegs).map(name => {
      const row=placeRow(s,name); return {requestedName:name,status:row?'resolved':'unresolved',evidenceRef:row?.evidenceId || null,canonicalPlaceId:row?.claim?.identity || null,mapEligible:validLocation(row?.claim?.normalizedValue?.location), alternatives:s.evidence.filter(e=>e.claim?.normalizedValue?.alternativeFor===name && validLocation(e.claim?.normalizedValue?.location)).map(e=>({name:e.claim.normalizedValue.name,canonicalPlaceId:e.claim.identity,evidenceRef:e.evidenceId,resolutionKind:'grounded_alternative'}))};
    });
    const accessBundle = { evidence: s.evidence.filter(row => usableEvidence(row, now(), { authoritative: true })) };
    const accessIndex = indexFactsByPlace({ facts: operationalFactsFromBundle(accessBundle), bundle: accessBundle });
    const operationalAccess = namedPlaceResolutions.filter(p => p.status === 'resolved').map(p => ({
      evidenceRef: p.evidenceRef, name: p.requestedName,
      ...resolveOperationalAccess([factsForStop({ name: p.requestedName, evidenceRef: p.evidenceRef }, accessIndex)], transferDates(context.snapshot?.planningState?.dates)),
    }));
    const travelTimes = allLegs.map((leg, index) => {
      const base = { from: leg.from, to: leg.to, mode: legMode || null };
      if (index >= maxRouteLegs) return { ...base, status: 'not_measured', reason: 'leg_limit_reached' };
      if (!legMode) return { ...base, status: 'unresolved', reason: 'no_usable_travel_mode' };
      const a = placeRow(s, leg.from), b = placeRow(s, leg.to);
      if (!a || !b) return { ...base, status: 'unresolved', reason: 'place_unresolved' };
      if (!validLocation(a.claim?.normalizedValue?.location) || !validLocation(b.claim?.normalizedValue?.location)) {
        return { ...base, status: 'unresolved', reason: 'location_unknown' };
      }
      const route = measuredRoute(s, a, b, legMode);
      if (route?.claim?.normalizedValue?.routeTiming?.seasonalRoadAccess) return { ...base, status: 'unresolved', reason: 'seasonal_road_access' };
      const seconds = route?.claim?.normalizedValue?.durationSeconds;
      if (!Number.isFinite(seconds) || seconds < 0) return { ...base, status: 'unresolved', reason: 'route_unavailable' };
      const meters = route.claim.normalizedValue.distanceMeters;
      return { ...base, status: 'measured', minutes: Math.round(seconds / 60),
        ...(route.claim.normalizedValue.routeTiming?.seasonalClosureApplies === true ? { seasonalClosureApplies: true } : {}),
        ...(Number.isFinite(meters) ? { miles: Math.round((meters / 1609.344) * 10) / 10 } : {}),
        evidenceId: route.evidenceId, provider: route.source?.provider || null, observedAt: route.observation?.observedAt || null };
    });
    const routeLegs = { requested: allLegs.length, measured: travelTimes.filter(t => t.status === 'measured').length,
      unresolved: travelTimes.filter(t => t.status === 'unresolved').length, notMeasured: travelTimes.filter(t => t.status === 'not_measured').length };
    const timingForModel = routeTimingForModel(routeTiming(s, context), {
      unverified: travelTimes.some(t => t.reason === 'seasonal_road_access'),
      applies: travelTimes.some(t => t.seasonalClosureApplies === true),
    });
    let modelContext = { facts, namedPlaceResolutions, operationalAccess,
      ...(allLegs.length ? { travelTimes, travelTimesNote: 'Measured only for the listed legs. An unresolved or not_measured leg has unknown time, not zero.' } : {}),
      ...(timingForModel ? { routeTiming: timingForModel } : {}),
      ...(args.resources?.length ? { resourceLinks: s.resourceLinks } : {}),
      ...(args.booking?.length && s.travelSearchLinks ? { travelSearchLinks: s.travelSearchLinks } : {}),
      parkWideAccess,
      omittedFactCount: selectionPool.length - facts.length, unresolved: s.unresolved,
      note: 'Unknown facts are not negative findings. Answer with what is available. No further research is needed.' };
    let reserveFactsDroppedForEnvelope = 0;
    if (reserveDiscovery) {
      // The 28 KB fact allowance is not the complete tool response. Keep a
      // separately measured ceiling for the whole research envelope. If it is
      // exceeded, remove reserve-derived facts from the tail; active evidence
      // and all validation inputs remain untouched.
      while (Buffer.byteLength(JSON.stringify(modelContext)) > modelContextCeilingBytes) {
        const index = facts.findLastIndex(fact => !activeIds.has(fact.evidenceId));
        if (index < 0) break;
        bytes -= Buffer.byteLength(JSON.stringify(facts[index]));
        facts.splice(index, 1);
        reserveFactsDroppedForEnvelope++;
        modelContext = { ...modelContext, facts, omittedFactCount: selectionPool.length - facts.length };
      }
    }
    const modelContextBytes = Buffer.byteLength(JSON.stringify(modelContext));
    return { namedPlaceResolutions, routeLegs, travelTimes, status: s.evidence.length ? 'fulfilled' : 'unresolved', evidence: structuredClone(s.evidence),
      namedPlaceDiagnostics: structuredClone(s.namedDiagnostics), unresolved: structuredClone(s.unresolved), providerOutcomes: structuredClone(s.attempts),
      providerAttemptCount: s.attempts.reduce((n, a) => n + (a.providerAttemptCount || 0), 0), durationMs: Date.now() - started,
      // Numeric accounting stays outside model context and guard authority.
      evidenceDelivery: { reserveDiscovery, activeRecords: s.evidence.length, reserveRecords: s.reserve.size,
        selectionCandidates: selectionPool.length, deduplicatedSelectionCandidates: deduplicatedSelection.length,
        discoverableReserveRecords: discoverable.length,
        deliveredReserveRecords: facts.filter(f => !activeIds.has(f.evidenceId)).length,
        reserveFactsDroppedForEnvelope, modelContextCeilingBytes,
        modelContextWithinCeiling: !reserveDiscovery || modelContextBytes <= modelContextCeilingBytes,
        factBytes: bytes, modelContextBytes,
        activeEvidenceBytes: Buffer.byteLength(JSON.stringify(s.evidence)),
        reserveEvidenceBytes: Buffer.byteLength(JSON.stringify([...s.reserve.values()])) },
      modelContext };

  }
  return { definitions: [toolDefinition], async execute(name, rawArgs, context) {
    const s = sessionFor(context.requestId);
    // One malformed resource or booking entry drops that entry, not the whole read:
    // a rejected read leaves the planner with no research at all.
    const dropped = [];
    const args = rawArgs && typeof rawArgs === 'object' ? { ...rawArgs } : rawArgs;
    if (Array.isArray(args?.resources)) {
      const kept = args.resources.filter(r => validResourceRequest(r)).slice(0, 3)
        .map(r => ({ name: r.name, destination: r.destination, kind: r.kind }));
      if (kept.length < args.resources.length) dropped.push({ topic: 'local_business', reasonCode: 'resource_request_dropped',
        reason: `${args.resources.length - kept.length} resource request(s) were not valid and were skipped.` });
      args.resources = kept;
    }
    if (Array.isArray(args?.booking)) {
      const kept = [...new Set(args.booking.filter(c => BOOKING_CATEGORIES.includes(c)))];
      if (kept.length < args.booking.length) dropped.push({ topic: 'travel_booking', reasonCode: 'booking_category_dropped',
        reason: 'Only flights, lodging and rental_car search links are available.' });
      args.booking = kept;
    }
    s.unresolved.push(...dropped);
    const invalid = name !== 'read_travel' ? 'unsupported_tool'
      : typeof args?.destination !== 'string' || !args.destination.trim() || args.destination.length > 2000 ? 'invalid_destination'
      : typeof args?.question !== 'string' || !args.question.trim() || args.question.length > 2000 ? 'invalid_question'
      : args.topics != null && (!Array.isArray(args.topics) || args.topics.some(t => typeof t !== 'string') || args.topics.length > 8) ? 'invalid_topics'
      : args.resources != null && !Array.isArray(args.resources) ? 'invalid_resources'
      : args.booking != null && !Array.isArray(args.booking) ? 'invalid_booking'
      : args.places != null && (!Array.isArray(args.places) || args.places.some(p => typeof p !== 'string' || p.length > 2000)) ? 'invalid_places'
      : args.legs != null && (!Array.isArray(args.legs) || args.legs.length > 24 || args.legs.some(l => !l || typeof l !== 'object'
        || typeof l.from !== 'string' || typeof l.to !== 'string' || l.from.length > 2000 || l.to.length > 2000)) ? 'invalid_legs' : null;
    if (invalid) return {status:'unsupported',evidence:[],unresolved:[{reasonCode:invalid,reason:`Travel request rejected: ${invalid}.`}],providerOutcomes:[]};
    return research(args, context, s);
  }, async finalizeProposal(proposal, context) {
    const s = sessionFor(context.requestId);
    const patch = proposal.plan_patch && applyPlanPatch({priorPlan: context.snapshot.plan, planPatch: proposal.plan_patch});
    const candidate = proposal.plan || patch?.plan;
    for (const row of context.evidence || []) if (!s.evidence.some(e => e.evidenceId === row.evidenceId)) s.evidence.push(row);
    if (!candidate?.days) return { evidence: s.evidence };
    const changedDays = patch?.touchedDayNumbers ? candidate.days.filter(d => patch.touchedDayNumbers.includes(d.dayNumber)) : candidate.days;
    // Accepted stops whose identity a patch left untouched keep it; only new or
    // re-identified stops are grounded. A transfer needs a fresh route only when
    // its stop pair has no accepted edge or one endpoint is newly identified.
    const prior = patch ? context.snapshot.plan : null;
    const changed = new Set(identityChangedStops(prior, changedDays));
    const acceptedEdges = acceptedEdgesByPair(prior);
    const routePairs = changedDays.flatMap(d => (d.stops || []).slice(1).map((stop, i) => {
      if ((d.activityGroups || []).some(g => g.stopIds?.includes(d.stops[i].id) && g.stopIds.includes(stop.id))) return null;
      if (!changed.has(d.stops[i]) && !changed.has(stop) && acceptedEdges.has(`${d.stops[i].id}->${stop.id}`)) return null;
      return [d.stops[i], stop];
    })).filter(Boolean);
    const toGround = [...new Set([...changed, ...routePairs.flat()])];
    // A correction round may repair specific identities, never reopen research.
    // Pinless plans still need destination locality grounding when no prior research ran.
    if (!s.request && !context.narrow && (!patch || toGround.length)) {
      const destination = candidate.parkName || context.snapshot.plan?.parkName || context.requestContext?.formData?.parkName;
      if (destination) {
        await research({
          destination,
          question: 'Ground the proposed trip places and current access.',
          topics: ['activities', 'alerts_closures'],
          places: [...changed].map(st => st.name),
        }, context, s);
      }
    }
    if (!toGround.length) {
      return {
        evidence: s.evidence,
        parkRules: parkRules(s),
        namedPlaceDiagnostics: s.namedDiagnostics,
        providerOutcomes: s.attempts,
        unresolved: s.unresolved,
        providerAttemptCount: 0,
      };
    }
    const all = s.evidence;
    const started = Date.now(), phase = scopedSignal(context.signal, Math.max(1, phaseTimeoutMs - s.researchMs));
    try {
      await resolveNamedPlaces(s, toGround.filter(st => !all.some(e=>e.evidenceId===st.evidenceRef)).map(st=>st.name), {...context,signal:phase.signal});
      const rows = toGround.map(stop => all.find(e=>e.evidenceId===stop.evidenceRef) || placeRow(s,stop.name)).filter(Boolean);
      await groundCoordinates(s, rows, { ...context, signal: phase.signal });
      const transport = { ...context.snapshot.planningState?.transportation };
      // Validated below by the memory guard; never used to persist by this phase.
      for (const u of proposal.memory_updates || []) if (u.field === 'transportation' && context.userMessage.includes(u.sourceQuote || '\u0000')) Object.assign(transport, u.value);
      const { mode } = transferRouteMode(transport, { requestedMode: s.request?.travelMode });
      const find = st => rows.find(r => r.evidenceId === st.evidenceRef) || placeRow(s,st.name);
      const pairs = routePairs.map(([a, b]) => [find(a), find(b)]);
      const bundle = { evidence: s.evidence.filter(row => usableEvidence(row, now(), { authoritative: true })) };
      const ops = indexFactsByPlace({ facts: operationalFactsFromBundle(bundle), bundle });
      await Promise.all(pairs.map(pair => {
        const access = resolveOperationalAccess(pair.map(row => row ? factsForStop({ name: row.claim?.normalizedValue?.name, evidenceRef: row.evidenceId }, ops) : []), transferDates(context.snapshot.planningState?.dates || s.request?.dates));
        const requiredMode = access.requiredMode;
        return routes(s, [pair], { ...context, signal: phase.signal }, requiredMode || mode);
      }));
    } finally { s.researchMs += Date.now() - started; phase.dispose(); }
    return { evidence: s.evidence, parkRules: parkRules(s), namedPlaceDiagnostics: s.namedDiagnostics, providerOutcomes: s.attempts, unresolved: s.unresolved, providerAttemptCount: s.attempts.reduce((n,a) => n + (a.providerAttemptCount || 0), 0) };
  }, dispose: requestId => sessions.delete(requestId) };
}
module.exports = { createSimpleTravelTools, READ_TOOL, planningLegsLimit, PRE_LEGS_READ_TOOL_DESCRIPTION };

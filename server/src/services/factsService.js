const axios = require('axios');
const { recordAuxiliaryCall } = require('./trailieTurnLedger');

const { getFeeFreeInfo } = require('./feeFreeDaysService');
const {
  resolveTripWeatherWindow,
  resolveWeatherMode,
  buildEstimatedWeatherFacts,
} = require('./weatherEstimateService');
const { isTravelRelated: isTravelRelatedQuery } = require('../utils/discoveryQuery');
const {
  classifyQueryRegex,
  resolveSearchCategory,
} = require('./webSearchClassifier');
const { summarizeWebResultsForTrailie } = require('./webSearchSummarizer');
const { rankAndFilterWebResults } = require('../utils/webSearchRelevance');
const { createFactSlotMeta } = require('../utils/trailieContextBuilder');
const {
  planTrailieFetches,
  shouldAppendGuestLiveUpsell,
  hasExplicitNonNpsDestinationSignal,
  getBlockedReason,
} = require('./trailieFetchPlanner');
const { fetchNpsRoadConditionsFacts, needsNpsRoadConditionsBlock } = require('./npsParkConditionsService');
const {
  isClosureCategory,
  isCautionCategory,
  isInformationCategory,
} = require('../utils/npsAlertUtils');
const {
  buildParkCanonicalFacts,
  makeWeatherFact,
  mergeCanonicalFactBundles,
  resolveCanonicalFactStatus,
  CACHE_STATUS,
  WEATHER_MODE,
  WEATHER_STATUS,
  RETRIEVAL_MODE,
} = require('../utils/canonicalFacts');

const OWM_KEY = process.env.OPENWEATHER_API_KEY; // server-side key ⚠️ not REACT_APP_*
const OWM_BASE = 'https://api.openweathermap.org/data/2.5/forecast';
// NPS data is now served through npsService (with bulk caches) — no direct API calls needed

// Web search configuration — supports Brave Search, Serper, or Tavily
const BRAVE_API_KEY = process.env.BRAVE_SEARCH_API_KEY;
const SERPER_API_KEY = process.env.SERPER_API_KEY;
const TAVILY_API_KEY = process.env.TAVILY_API_KEY;

// Web search cache + timeout tuning
const WEB_SEARCH_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const WEB_SEARCH_CACHE_MAX_SIZE = 200;
const PROVIDER_TIMEOUT_MS = 2500;
const PRIMARY_MIN_RESULTS = 3; // fall back to backups if primary returns fewer than this

/**
 * Simple LRU-ish TTL cache — evicts oldest when size exceeds max.
 */
class TTLCache {
  constructor(maxSize, ttl) {
    this.maxSize = maxSize;
    this.ttl = ttl;
    this.cache = new Map();
  }
  get(key) {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.timestamp > this.ttl) {
      this.cache.delete(key);
      return undefined;
    }
    // Bump recency
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }
  set(key, value) {
    if (this.cache.has(key)) this.cache.delete(key);
    this.cache.set(key, { value, timestamp: Date.now() });
    while (this.cache.size > this.maxSize) {
      const oldestKey = this.cache.keys().next().value;
      this.cache.delete(oldestKey);
    }
  }
}
const webSearchCache = new TTLCache(WEB_SEARCH_CACHE_MAX_SIZE, WEB_SEARCH_CACHE_TTL_MS);

/**
 * Per-category search strategy. Categories with `skip: true` are answered
 * from NPS/RIDB authoritative data — we don't run a web search at all.
 *
 * Freshness: 'pd' = past day, 'pw' = past week, 'pm' = past month, null = no filter
 */
const STRATEGY = {
  // SKIP — handled by NPS/RIDB facts already in the prompt
  'nps-covered':       { skip: true },
  'history-facts':     { skip: true },

  // LIVE — past-week freshness (pd often returns 0 for nps.gov pages indexed older than 24h)
  'operational-status': { primary: 'brave', domains: ['nps.gov'],                                    freshness: 'pw', n: 5 },
  'road-conditions':   { primary: 'brave',  domains: ['nps.gov', 'weather.gov'],                   freshness: 'pw', n: 5 },
  'wildfire-smoke':    { primary: 'brave',  domains: ['inciweb.nwcg.gov', 'nps.gov', 'airnow.gov'], freshness: 'pw', n: 5 },

  // RECENT — past-week freshness
  'trail-conditions':  { primary: 'brave',  domains: ['nps.gov', 'alltrails.com'],                 freshness: 'pw', n: 3 },
  'wildlife-seasonal': { primary: 'tavily', domains: ['nps.gov', 'nationalparkstraveler.org'],     freshness: 'pw', n: 3 },
  'events':            { primary: 'brave',  domains: [],                                            freshness: 'pw', n: 3 },

  // LOCAL — Serper Places, no freshness filter
  'local-business':    { primary: 'serper', domains: [],                                            freshness: null, n: 4 },

  // GENERAL — monthly freshness, open web (retrieval only; summary via OpenAI)
  'planning':          { primary: 'tavily', domains: [],                                            freshness: 'pm', n: 3 }
};

/**
 * Wrap a promise with a timeout. Returns { timedOut, value } — never rejects.
 * On timeout or error, value is null.
 */
function withTimeout(promise, ms, label) {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      console.warn(`[WebSearch] ${label} timed out after ${ms}ms`);
      resolve({ timedOut: true, value: null });
    }, ms);
    promise.then(
      (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ timedOut: false, value });
      },
      (error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        console.warn(`[WebSearch] ${label} failed: ${error.message}`);
        resolve({ timedOut: false, value: null });
      }
    );
  });
}

/**
 * Fetch weather facts for a specific location
 * @param {Object} params - { lat, lon, units }
 * @returns {Promise<string|null>} Formatted weather facts or null
 */
async function fetchWeatherFactBundle({ lat, lon, units = 'imperial', parkCode = null }) {
  if (!lat || !lon || !OWM_KEY) {
    console.log('⚠️ Weather facts skipped: missing coordinates or API key');
    return null;
  }

  try {
    const url = `${OWM_BASE}?lat=${lat}&lon=${lon}&units=${units}&appid=${OWM_KEY}`;
    const response = await axios.get(url, { timeout: 5000 });
    
    if (!response.data || !response.data.list) return null;

    const data = response.data;
    const location = data.city?.name || 'Current location';
    
    // Group by the DESTINATION's local calendar date. Using the server timezone
    // would push late-night intervals onto the wrong day.
    const hasTz = Number.isFinite(data.city?.timezone);
    const tzOffsetSeconds = hasTz ? data.city.timezone : 0;
    const timezoneSource = hasTz ? 'provider_offset' : 'utc_fallback';

    /** Destination-local calendar date (YYYY-MM-DD) for an epoch-seconds stamp. */
    const localDateKey = (dtSeconds) =>
      new Date((dtSeconds + tzOffsetSeconds) * 1000).toISOString().slice(0, 10);

    const dailyForecasts = {};

    data.list.forEach(item => {
      const date = localDateKey(item.dt);
      if (!dailyForecasts[date]) {
        dailyForecasts[date] = {
          temps: [],
          conditions: [],
          humidity: [],
          wind: []
        };
      }

      dailyForecasts[date].temps.push(item.main.temp);
      dailyForecasts[date].conditions.push(item.weather[0].description);
      dailyForecasts[date].humidity.push(item.main.humidity);
      dailyForecasts[date].wind.push(item.wind.speed * 2.237); // Convert m/s to mph
    });

    // Generate 3-day forecast summary
    const retrievedAt = new Date().toISOString();
    const canonicalFacts = [];
    const forecastDays = Object.keys(dailyForecasts).slice(0, 3);
    const forecastText = forecastDays.map(date => {
      const day = dailyForecasts[date];
      const maxTemp = Math.round(Math.max(...day.temps));
      const minTemp = Math.round(Math.min(...day.temps));
      const avgHumidity = Math.round(day.humidity.reduce((a, b) => a + b, 0) / day.humidity.length);
      const avgWind = Math.round(day.wind.reduce((a, b) => a + b, 0) / day.wind.length);
      
      // Get most common condition
      const conditionCounts = {};
      day.conditions.forEach(cond => {
        conditionCounts[cond] = (conditionCounts[cond] || 0) + 1;
      });
      const mostCommonCondition = Object.keys(conditionCounts).reduce((a, b) => 
        conditionCounts[a] > conditionCounts[b] ? a : b
      );
      
      // Weekday label from the destination-local date, not the server's.
      const dayName = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
        weekday: 'short',
        timeZone: 'UTC',
      });
      const line = `${dayName}: High ${maxTemp}°F, Low ${minTemp}°F, ${mostCommonCondition}, Humidity ${avgHumidity}%, Wind ${avgWind} mph`;

      // Local-day window converted back to absolute instants.
      const localMidnightUtcMs = Date.parse(`${date}T00:00:00Z`) - tzOffsetSeconds * 1000;
      const validFrom = new Date(localMidnightUtcMs).toISOString();
      const validTo = new Date(localMidnightUtcMs + 24 * 60 * 60 * 1000 - 1).toISOString();

      // /data/2.5/forecast is a FORECAST feed. Even the bucket covering today is
      // predicted, not observed, so it can never back "currently" wording.
      canonicalFacts.push(
        makeWeatherFact({
          source: 'openweather',
          weatherMode: WEATHER_MODE.FORECAST,
          status: WEATHER_STATUS.FORECAST,
          retrievalMode: RETRIEVAL_MODE.LIVE,
          text: `${location} — ${line}`,
          locationName: location,
          parkCode,
          latitude: lat,
          longitude: lon,
          validAt: null,
          validFrom,
          validTo,
          dayLabel: dayName,
          localDate: date,
          timezoneOffsetSeconds: tzOffsetSeconds,
          timezoneSource,
          retrievedAt,
          cacheStatus: CACHE_STATUS.LIVE,
        })
      );

      return line;
    }).join('\n');

    return {
      text: `Weather Forecast at ${location} (LIVE — next 3 days from today):\n${forecastText}\n(Source: OpenWeather 5-day forecast. Use ONLY for trips starting within the next few days — not for distant future dates.)`,
      canonicalFacts,
      meta: { source: 'OpenWeather', mode: 'live', retrievedAt },
    };
  } catch (error) {
    // A provider failure is not evidence of clear or safe conditions.
    console.error('Weather facts error:', error.message);
    return null;
  }
}

/**
 * Backward-compatible string API for live weather.
 * @returns {Promise<string|null>}
 */
async function fetchWeatherFacts({ lat, lon, units = 'imperial' }) {
  const bundle = await fetchWeatherFactBundle({ lat, lon, units });
  return bundle ? bundle.text : null;
}

/**
 * Live forecast or climate estimate depending on trip timing.
 * @returns {Promise<{ text: string|null, meta: { source: string, mode: string } }>}
 */
async function fetchWeatherForTrailie({
  lat,
  lon,
  tripDates = null,
  userMessage = '',
  locationName = 'this area',
  parkCode = null,
  timeZone = null,
}) {
  if (!lat || !lon) {
    return { text: null, meta: null };
  }

  const window = resolveTripWeatherWindow(tripDates, userMessage);
  const mode = window ? resolveWeatherMode(window, { timeZone }) : 'live';

  /** Climate estimates can only ever back historical/typical wording. */
  const asEstimateResult = () => {
    const estimate = buildEstimatedWeatherFacts({
      lat,
      lon,
      locationName,
      parkCode,
      tripDates,
      userMessage,
    });
    if (!estimate?.text) return null;

    const retrievedAt = new Date().toISOString();
    return {
      text: estimate.text,
      canonicalFacts: [
        makeWeatherFact({
          source: 'trailverse_climate_estimate',
          weatherMode: WEATHER_MODE.CLIMATE_ESTIMATE,
          status: WEATHER_STATUS.ESTIMATED,
          retrievalMode: RETRIEVAL_MODE.GENERATED,
          text: estimate.text,
          locationName,
          parkCode,
          latitude: lat,
          longitude: lon,
          validFrom: window?.start ? new Date(window.start).toISOString() : null,
          validTo: window?.end ? new Date(window.end).toISOString() : null,
          retrievedAt,
          cacheStatus: CACHE_STATUS.UNKNOWN,
        }),
      ],
      meta: { source: 'TrailVerseClimateEstimate', mode: 'estimate', ...estimate.meta },
    };
  };

  if (mode === 'estimate') {
    const estimateResult = asEstimateResult();
    if (estimateResult) return estimateResult;
  }

  const live = await fetchWeatherFactBundle({ lat, lon, parkCode });
  if (live) {
    return {
      text: live.text,
      canonicalFacts: live.canonicalFacts,
      meta: { source: 'OpenWeather', mode: 'live' },
    };
  }

  if (window) {
    const estimateResult = asEstimateResult();
    if (estimateResult) return estimateResult;
  }

  // No weather evidence at all — never synthesise "conditions are clear".
  return { text: null, canonicalFacts: [], meta: null };
}

/**
 * Fetch NPS facts for a specific park, returning both the prompt string and the
 * canonical facts built from the same source objects (before flattening).
 * @param {Object} params - { parkCode }
 * @returns {Promise<{text: string, canonicalFacts: Object[], meta: Object}|null>}
 */
async function fetchNPSFactBundle({ parkCode, parkName = null, userMessage = '' }) {
  if (!parkCode) {
    console.log('⚠️ NPS facts skipped: missing parkCode');
    return null;
  }

  try {
    const { getNpsService } = require('./npsService');
    const ridbService = require('./ridbService');

    // Fetch park details, alerts, campgrounds, visitor centers, and permits in parallel
    const [details, alerts, campgrounds, visitorCenters, permits] = await Promise.allSettled([
      getNpsService().getParkByCode(parkCode),
      getNpsService().getParkAlerts(parkCode),
      getNpsService().getParkCampgrounds(parkCode),
      getNpsService().getParkVisitorCenters(parkCode),
      ridbService.getPermitsForPark(parkCode)
    ]);

    const park = details.status === 'fulfilled' ? details.value : null;
    const parkAlerts = alerts.status === 'fulfilled' ? alerts.value : [];
    const parkCampgrounds = campgrounds.status === 'fulfilled' ? campgrounds.value : [];
    const parkVisitorCenters = visitorCenters.status === 'fulfilled' ? visitorCenters.value : [];
    const parkPermits = permits.status === 'fulfilled' ? permits.value : [];

    if (!park) {
      console.log(`⚠️ No park details found for ${parkCode}`);
      return null;
    }

    const facts = [];

    // Entrance fees
    if (park.entranceFees && park.entranceFees.length > 0) {
      const fees = park.entranceFees
        .slice(0, 3)
        .map(f => `- ${f.title}: $${f.cost}`)
        .join('\n');
      facts.push(`Entrance Fees:\n${fees}`);
    }

    // Activities
    if (park.activities && park.activities.length > 0) {
      const topActivities = park.activities.slice(0, 6).map(a => a.name).join(', ');
      facts.push(`Available Activities: ${topActivities}`);
    }

    // Alerts — NPS API uses "Park Closure", "Caution", "Information" (not always exact "Closure")
    const closures = parkAlerts.filter((a) => isClosureCategory(a.category)).slice(0, 5);
    const cautions = parkAlerts.filter((a) => isCautionCategory(a.category)).slice(0, 3);
    const infos = parkAlerts.filter((a) => isInformationCategory(a.category)).slice(0, 3);

    if (closures.length > 0) {
      facts.push('⚠️ ACTIVE CLOSURES:\n' + closures.map(a => `- ${a.title}`).join('\n'));
    }
    if (cautions.length > 0) {
      facts.push('Cautions:\n' + cautions.map(a => `- ${a.title}`).join('\n'));
    }
    if (infos.length > 0) {
      facts.push('Park Info:\n' + infos.map(a => `- ${a.title}`).join('\n'));
    }
    if (closures.length === 0 && cautions.length === 0 && infos.length === 0) {
      facts.push('Active Closures/Alerts: None reported');
    }

    // Campgrounds — top 5 by site count
    if (parkCampgrounds.length > 0) {
      const sorted = [...parkCampgrounds].sort((a, b) => {
        const aS = parseInt(a.campsites?.totalSites) || 0;
        const bS = parseInt(b.campsites?.totalSites) || 0;
        return bS - aS;
      });
      const cgLines = sorted.slice(0, 5).map(cg => {
        const info = cg.reservationInfo || 'See recreation.gov';
        const fee = cg.fees?.[0]?.cost ? `$${cg.fees[0].cost}/night` : '';
        const url = cg.reservationUrl ? ` — Book: ${cg.reservationUrl}` : '';
        return `- ${cg.name}${fee ? ` (${fee})` : ''}: ${info}${url}`;
      }).join('\n');
      facts.push(`Campgrounds (${parkCampgrounds.length} total, top 5):\n${cgLines}`);
    }

    // Visitor centers
    if (parkVisitorCenters.length > 0) {
      const vc = parkVisitorCenters[0];
      let vcText = `Main Visitor Center: ${vc.name}`;
      if (vc.description) {
        vcText += `\nHours: ${vc.description}`;
      }
      facts.push(vcText);
    }

    // Permits & reservations — from Recreation.gov (RIDB)
    // NOTE: RIDB lists facilities that may not be active every year.
    // Timed entry policies change annually (e.g. Yosemite, Arches dropped for 2026).
    if (parkPermits.length > 0) {
      const permitLines = parkPermits.slice(0, 8).map(p => {
        const isTimedEntry = (p.type || '').toLowerCase().includes('timed entry');
        if (isTimedEntry) {
          return `- ${p.name} [STATUS UNKNOWN — this is a Recreation.gov listing only, NOT confirmation that timed entry is currently required. Many parks dropped timed entry for 2026. Do NOT tell the user timed entry is required. Say "check Recreation.gov to see if timed entry is needed"]: ${p.reservationUrl}`;
        }
        return `- ${p.name}${p.type ? ` [${p.type}]` : ''}: ${p.reservationUrl}`;
      }).join('\n');
      facts.push(
        `Permits & Reservations (from Recreation.gov):\nIMPORTANT: Timed-entry listings below do NOT confirm the requirement is active — many parks (Yosemite, Arches, Glacier, Mt Rainier) dropped timed entry for 2026. Do NOT state timed entry is required. Instead say "check Recreation.gov to see if timed entry is currently needed" and link the URL.\nIf timed entry is NOT required: warn users this means NO crowd control — expect heavier traffic, packed trailheads and parking lots, arrive before 7am for popular spots, and consider visiting on weekdays.\n${permitLines}`
      );
    } else {
      facts.push('Permits: No permit requirements found on Recreation.gov for this park');
    }

    if (needsNpsRoadConditionsBlock(userMessage)) {
      const roadBlock = await fetchNpsRoadConditionsFacts({
        parkCode,
        parkName: parkName || park.fullName,
        userMessage,
        parkAlerts,
      });
      if (roadBlock) facts.push(roadBlock);
    }

    const retrievedAt = new Date().toISOString();
    const canonicalFacts = buildParkCanonicalFacts({
      parkCode,
      parkName: parkName || park.fullName || null,
      park,
      parkAlerts,
      parkPermits,
      parkCampgrounds,
      parkVisitorCenters,
      retrievedAt,
      // npsService serves these through its own caches; we cannot tell per call
      // whether this response was live, so claim nothing.
      cacheStatus: CACHE_STATUS.UNKNOWN,
      isClosureCategory,
      isCautionCategory,
      isInformationCategory,
    });

    return {
      text: facts.filter(Boolean).join('\n\n'),
      canonicalFacts,
      meta: { parkCode, parkName: parkName || park.fullName || null, retrievedAt },
    };
  } catch (error) {
    console.error('NPS facts error:', error.message);
    return null;
  }
}

/**
 * Backward-compatible string API — callers interpolate this directly into prompts.
 * @returns {Promise<string|null>} Formatted NPS facts or null
 */
async function fetchNPSFacts({ parkCode, parkName = null, userMessage = '' }) {
  const bundle = await fetchNPSFactBundle({ parkCode, parkName, userMessage });
  return bundle ? bundle.text : null;
}

/**
 * Build a smart search query from user message and park context
 * @param {string} userMessage - The user's message
 * @param {string} parkName - Park name for context
 * @returns {string} Optimized search query
 */
function buildSearchQuery(userMessage, parkName) {
  // Strip common filler words and keep the intent
  const cleaned = userMessage
    .replace(/\b(can you|please|tell me|i want to|i'd like to|what are|where are|how do i|show me)\b/gi, '')
    .trim();

  // If parkName is already in the message, use it as-is
  if (parkName && !cleaned.toLowerCase().includes(parkName.toLowerCase())) {
    return `${cleaned} near ${parkName}`.substring(0, 200);
  }
  return cleaned.substring(0, 200);
}

/**
 * Enrich a raw query with park context + category-specific augmentation.
 *
 * - Always prepends park name if missing (gives providers park context)
 * - For road-conditions / wildfire-smoke: appends current year
 * - For trail-conditions: appends "current conditions" if not already time-bound
 * - Strips conversational filler
 *
 * @param {string} rawQuery
 * @param {string} parkName
 * @param {string} category - classifyQuery() return value
 * @returns {string}
 */
function enrichQuery(rawQuery, parkName, category) {
  let q = rawQuery
    .replace(/\b(can you|please|tell me|i want to|i'd like to|what are|where are|how do i|show me|is there|are there)\b/gi, '')
    .trim();

  if (parkName && !q.toLowerCase().includes(parkName.toLowerCase())) {
    q = `${parkName} ${q}`;
  }

  const year = new Date().getFullYear();
  if (category === 'operational-status' || category === 'road-conditions' || category === 'wildfire-smoke') {
    if (!q.includes(String(year))) q = `${q} ${year}`;
  }
  if (category === 'operational-status' && !/nps|national park/i.test(q)) {
    q = `${q} NPS`;
  }
  if (category === 'trail-conditions') {
    if (!/current|latest|now|today/i.test(q)) q = `${q} current conditions`;
  }

  return q.substring(0, 250);
}

/**
 * Classify the user's query into a search strategy category.
 *
 * Order matters: SKIP buckets (nps-covered, history-facts) are checked first
 * so "permits" doesn't fall through to a broader category.
 *
 * @param {string} userMessage
 * @returns {string} One of the keys in STRATEGY
 */
/**
 * Topics TrailVerse does not answer from NPS live API — use web search (logged-in).
 */
function hasNonNpsTravelSignals(userMessage) {
  if (!userMessage) return false;
  const msg = userMessage.toLowerCase();

  if (/state\s+park/i.test(msg)) return true;
  if (/\b(vs\.?|versus|compare|between)\b/.test(msg)) return true;
  if (
    /(?:restaurant|food|\beat\b|dine|dining|cafe|coffee|\bbar\b|hotel|motel|lodge|lodging|cabin|airbnb|\bstay\b|accommodation|gas station|grocery|town|gateway|nearby|outfitter|gear shop|rental|shuttle service|tour company|guide service|booking|availability|price|cost|review|rating)/i.test(
      msg
    )
  ) {
    return true;
  }
  if (
    /(road condition|road closure|road open|road status|construction|detour|trail condition|trail report|muddy|washout|wildfire|smoke|air quality|haze|flood)/i.test(
      msg
    )
  ) {
    return true;
  }
  if (/(\bevents?\b|\bfestivals?\b|ranger program|wildflower|bloom|fall color|aurora|northern lights)/i.test(msg)) {
    return true;
  }
  if (/(operational|trail condition|wildfire|\bsmoke\b|air quality)/i.test(msg)) {
    return true;
  }
  if (
    /(best|which|where|suggest|recommend|options?|ideas?|looking for|trying to find|not sure|help me (pick|choose|decide)|or even|somewhere)/i.test(
      msg
    )
  ) {
    return true;
  }
  if (/\b(swim|swimming|beach|beaches|ocean|coast|coastal|lake|lakes|hot spring|relax|chill|romantic|couple|girlfriend|boyfriend|partner)\b/i.test(msg)) {
    return true;
  }
  if (/\b(current|currently|right now|today|tonight|this week|latest|open now|still closed)\b/i.test(msg)) {
    return true;
  }

  const category = classifyQueryRegex(userMessage);
  return !STRATEGY[category]?.skip;
}

/** Sync regex classification (tests / gating). */
function classifyQuery(userMessage) {
  return classifyQueryRegex(userMessage);
}

/**
 * Fetch web search results using Brave Search API.
 * @param {string} query
 * @param {Object} [options]
 * @param {number} [options.count=5]
 * @param {string|null} [options.freshness=null] - 'pd' | 'pw' | 'pm' | null
 * @param {string[]} [options.domains=[]] - site: allowlist appended to query
 */
function buildBraveQuery(query, domains, parkCode) {
  if (!domains?.length) return query;
  const code = parkCode ? String(parkCode).toLowerCase() : null;
  if (code && domains.includes('nps.gov')) {
    return `${query} site:nps.gov/${code}`;
  }
  if (domains.length === 1) return `${query} site:${domains[0]}`;
  return `${query} (${domains.map((d) => `site:${d}`).join(' OR ')})`;
}

async function searchBrave(query, { count = 5, freshness = null, domains = [], parkCode = null } = {}) {
  const q = buildBraveQuery(query, domains, parkCode);
  const baseParams = { q, count: Math.min(count, 20) };

  async function runSearch(params) {
    const response = await axios.get('https://api.search.brave.com/res/v1/web/search', {
      headers: { 'X-Subscription-Token': BRAVE_API_KEY, Accept: 'application/json' },
      params,
      timeout: 5000,
    });
    return response.data?.web?.results || [];
  }

  let raw = [];
  if (freshness) {
    raw = await runSearch({ ...baseParams, freshness });
    if (raw.length === 0) {
      console.log('[WebSearch] Brave freshness filter returned 0 — retrying without freshness');
      raw = await runSearch(baseParams);
    }
  } else {
    raw = await runSearch(baseParams);
  }

  // If multi-domain OR query still thin, retry primary domain only (usually nps.gov).
  if (raw.length < 2 && domains.length > 1) {
    const fallbackQ = buildBraveQuery(query, [domains[0]], parkCode);
    const fallbackParams = { q: fallbackQ, count: baseParams.count };
    const more = await runSearch(freshness ? { ...fallbackParams, freshness } : fallbackParams);
    if (more.length > raw.length) raw = more;
  }

  return raw.map((r) => ({
    title: r.title,
    snippet: r.description,
    url: r.url,
    source: 'brave',
  }));
}

/**
 * Fetch web search results using Serper API (Google).
 * @param {string} query
 * @param {Object} [options]
 * @param {number} [options.num=5]
 * @param {string[]} [options.domains=[]] - site: allowlist appended to query
 */
async function searchSerper(query, { num = 5, domains = [] } = {}) {
  let q = query;
  if (domains.length) {
    q = `${q} (${domains.map(d => `site:${d}`).join(' OR ')})`;
  }
  const response = await axios.post('https://google.serper.dev/search', {
    q,
    num
  }, {
    headers: { 'X-API-KEY': SERPER_API_KEY, 'Content-Type': 'application/json' },
    timeout: 5000
  });

  const organic = response.data?.organic || [];
  // Also grab Google's knowledge graph / places if present
  const places = response.data?.places || [];

  const results = organic.map(r => ({
    title: r.title,
    snippet: r.snippet,
    url: r.link,
    source: 'google'
  }));

  // Add place results (restaurants, hotels, etc.) — these are gold for local queries
  if (places.length > 0) {
    const placeResults = places.slice(0, 3).map(p => ({
      title: p.title,
      snippet: [p.address, p.rating ? `Rating: ${p.rating}/5` : null, p.phone].filter(Boolean).join(' · '),
      url: p.link || '',
      source: 'google-places'
    }));
    results.unshift(...placeResults);
  }

  return results;
}

/**
 * Fetch web search results using Tavily API (optimized for AI/RAG).
 * @param {string} query
 * @param {Object} [options]
 * @param {number} [options.count=5]
 * @param {string} [options.depth='basic'] - 'basic' | 'advanced'
 * @param {string[]} [options.domains=[]] - Tavily include_domains (native support)
 */
async function searchTavily(query, { count = 5, depth = 'basic', domains = [] } = {}) {
  const body = {
    api_key: TAVILY_API_KEY,
    query,
    max_results: count,
    search_depth: depth,
    include_answer: false
  };
  if (domains.length) body.include_domains = domains;

  const response = await axios.post('https://api.tavily.com/search', body, {
    timeout: 7000
  });

  const results = (response.data?.results || []).map(r => ({
    title: r.title,
    snippet: r.content?.substring(0, 250),
    url: r.url,
    source: 'tavily',
    score: r.score || 0
  }));

  return { results };
}

/**
 * Deduplicate results by URL domain + path, keeping the one with more info
 */
function deduplicateResults(results) {
  const seen = new Map();
  for (const r of results) {
    try {
      const key = new URL(r.url).hostname + new URL(r.url).pathname;
      const existing = seen.get(key);
      if (!existing || (r.snippet && r.snippet.length > (existing.snippet || '').length)) {
        seen.set(key, r);
      }
    } catch {
      seen.set(r.title, r);
    }
  }
  return Array.from(seen.values());
}

/**
 * Fetch live web search facts using the best provider for the query type.
 *
 * Strategy:
 *   - LOCAL queries (restaurants, hotels): Serper (Google Places) primary
 *   - REALTIME queries (closures, events): Brave (fresh index) primary
 *   - PLANNING queries (tips, itineraries): Tavily retrieval primary
 *   - Digest: OpenAI (TrailVerse) summarizes snippets — never third-party AI answers
 *
 * Each provider call is wrapped in a timeout so a slow provider can't block.
 * Backups only run if the primary returns fewer than PRIMARY_MIN_RESULTS — keeps
 * cost down while preserving reliability. Successful responses are cached in-memory
 * for WEB_SEARCH_CACHE_TTL_MS to cut repeat-query costs during busy sessions.
 */
async function fetchWebSearchFacts({ userMessage, parkName, parkCode }) {
  if (!BRAVE_API_KEY && !SERPER_API_KEY && !TAVILY_API_KEY) {
    console.log('[WebSearch] No search API key configured');
    return null;
  }

  const category = await resolveSearchCategory(userMessage);
  const strategy = STRATEGY[category] || STRATEGY.planning;

  // NPS-authoritative only — skip web. Mixed messages (permit + hotel) still search.
  if (strategy.skip && !hasNonNpsTravelSignals(userMessage)) {
    console.log(`[WebSearch] SKIP | category=${category} (NPS/RIDB only)`);
    return null;
  }

  const query = enrichQuery(userMessage, parkName, category);
  const { primary, domains, freshness, n } = strategy;

  // Cache lookup — key includes category + parkCode so same phrase for
  // different parks (or intents) doesn't collide.
  const cacheKey = `${category}:${parkCode || 'none'}:${query.toLowerCase().substring(0, 200)}`;
  const cached = webSearchCache.get(cacheKey);
  if (cached !== undefined) {
    console.log(`[WebSearch] cache HIT | category=${category} query="${query.substring(0, 60)}"`);
    return cached;
  }
  console.log(`[WebSearch] cache MISS | category=${category} query="${query.substring(0, 60)}"`);

  // Build a runner for a named provider (null if key missing).
  const makeRunner = (name) => {
    if (name === 'brave' && BRAVE_API_KEY) {
      return {
        name: 'brave',
        run: () => searchBrave(query, { count: n, freshness, domains, parkCode }).then(r => ({ results: r }))
      };
    }
    if (name === 'serper' && SERPER_API_KEY) {
      return {
        name: 'serper',
        run: () => searchSerper(query, { num: n, domains }).then(r => ({ results: r }))
      };
    }
    if (name === 'tavily' && TAVILY_API_KEY) {
      return {
        name: 'tavily',
        run: () => searchTavily(query, { count: n, domains }).then(r => ({ results: r.results }))
      };
    }
    return null;
  };

  // Ordered provider list: primary first, then the rest as backups.
  const ordered = [primary, 'tavily', 'brave', 'serper']
    .filter((v, i, a) => a.indexOf(v) === i)
    .map(makeRunner)
    .filter(Boolean);

  if (ordered.length === 0) return null;

  const allResults = [];
  const telemetry = [];

  // Run primary first with a hard timeout.
  const primaryRunner = ordered[0];
  const pStart = Date.now();
  const pRes = await withTimeout(primaryRunner.run(), PROVIDER_TIMEOUT_MS, primaryRunner.name);
  telemetry.push({
    provider: primaryRunner.name,
    primary: true,
    timedOut: pRes.timedOut,
    ms: Date.now() - pStart,
    n: pRes.value?.results?.length || 0
  });
  recordAuxiliaryCall({
    phase: 'web_search',
    provider: primaryRunner.name,
    model: null,
    durationMs: Date.now() - pStart,
    usage: null,
    status: pRes.timedOut ? 'timeout' : 'complete',
    errorCode: pRes.timedOut ? 'provider_timeout' : null,
  });
  if (pRes.value) {
    allResults.push(...pRes.value.results);
  }

  // Run backups only if the primary was too thin.
  if (allResults.length < PRIMARY_MIN_RESULTS && ordered.length > 1) {
    console.log(`[WebSearch] primary ${primaryRunner.name} returned ${allResults.length} — running backups`);
    const backupCalls = ordered.slice(1).map(p => {
      const start = Date.now();
      return withTimeout(p.run(), PROVIDER_TIMEOUT_MS, p.name).then(r => ({
        provider: p.name,
        ms: Date.now() - start,
        result: r
      }));
    });
    const backupResults = await Promise.allSettled(backupCalls);
    for (const br of backupResults) {
      if (br.status !== 'fulfilled') continue;
      const { provider, ms, result } = br.value;
      telemetry.push({
        provider,
        primary: false,
        timedOut: result.timedOut,
        ms,
        n: result.value?.results?.length || 0
      });
      recordAuxiliaryCall({
        phase: 'web_search',
        provider,
        model: null,
        durationMs: ms,
        usage: null,
        status: result.timedOut ? 'timeout' : 'complete',
        errorCode: result.timedOut ? 'provider_timeout' : null,
        fallback: true,
      });
      if (result.value) {
        allResults.push(...result.value.results);
      }
    }
  }

  // Dedup, relevance-rank, cap. 4 top results is plenty for the system prompt.
  const uniqueResults = deduplicateResults(allResults);
  const ranked = rankAndFilterWebResults(uniqueResults, {
    userMessage,
    parkName,
    parkCode,
    category,
  });
  const finalResults = ranked.slice(0, 4);

  let trailieDigest = null;
  if (finalResults.length > 0) {
    trailieDigest = await summarizeWebResultsForTrailie({
      userMessage,
      parkName,
      category,
      results: finalResults,
    });
  }

  console.log(
    `[WebSearch] done | category=${category} final=${finalResults.length} hasDigest=${!!trailieDigest} ` +
    `providers=${telemetry.map(t => `${t.provider}${t.primary ? '*' : ''}:${t.timedOut ? 'TO' : t.n}@${t.ms}ms`).join(' ')}`
  );

  if (finalResults.length === 0) {
    return null;
  }

  const formatted = formatWebResults(finalResults, trailieDigest, category);
  webSearchCache.set(cacheKey, formatted);
  return formatted;
}

/**
 * Format web search results for injection into the AI system prompt.
 * Groups Google Places separately for local-business readability.
 */
function formatWebResults(finalResults, trailieDigest, category) {
  let formatted = `Live Web Search Results (category: ${category})`;
  const providerList = [...new Set(finalResults.map(r => r.source))];
  if (providerList.length) {
    formatted += ` via ${providerList.join(' + ')}`;
  }
  formatted += ':\n';

  if (trailieDigest) {
    formatted += `\nTrailVerse Web Digest (from snippets only — permits ≠ closed unless a source says closed):\n${trailieDigest}\n`;
  }

  const places = finalResults.filter(r => r.source === 'google-places');
  const webResults = finalResults.filter(r => r.source !== 'google-places');

  if (places.length > 0) {
    formatted += '\nNearby Places:\n';
    formatted += places
      .map((p) => {
        const line = `- ${p.title}: ${p.snippet}`;
        return p.url ? `${line}\n   Link: ${p.url}` : line;
      })
      .join('\n');
    formatted += '\n';
  }

  if (webResults.length > 0) {
    formatted += '\nWeb Sources:\n';
    formatted += webResults
      .filter(r => r.title && r.snippet)
      .map((r, i) => `${i + 1}. ${r.title}\n   ${r.snippet}\n   Source: ${r.url}`)
      .join('\n\n');
  }

  formatted += '\n(From live web search — verify details with official sources)';
  formatted +=
    '\nWhen citing a hotel or restaurant from Nearby Places or Web Sources, link the business name to its Link/Source URL on first mention — e.g. [Jackson Lake Lodge](url). Do NOT link business names to TrailVerse /parks/ URLs.';
  return formatted;
}

/**
 * Determine if a message is travel/park related
 * @param {string} userMessage - The user's message
 * @returns {boolean} Whether the message is about travel or parks
 */
function isTravelRelated(userMessage) {
  return isTravelRelatedQuery(userMessage);
}

/**
 * Logged-in web search policy: NPS + catalog for park picks, compare, permits, and open/closed;
 * web search only for logistics that need live off-NPS sources (restaurants, hotels, roads, etc.).
 * Named non-NPS destinations (no parkCode) bypass itinerary/compare/operational gates.
 * @param {string} userMessage
 * @param {{ parkCode?: string|null }} [options]
 * @returns {boolean}
 */
/** @deprecated Use planTrailieFetches().shouldFetch.web */
function needsWebSearch(
  userMessage,
  { parkCode = null, conversationUserText = '', resolvedMetadata = {}, lat = null, lon = null } = {}
) {
  return planTrailieFetches({
    userMessage,
    parkCode,
    lat,
    lon,
    isAnonymous: false,
    conversationUserText,
    resolvedMetadata,
  }).shouldFetch.web;
}

/**
 * Guest signup CTA — only for live-web logistics (hotels, restaurants, roads).
 * Not for park discovery, compare, permits, or NPS-only questions.
 * @returns {{ append: boolean, variant?: 'local'|'road'|'trail'|'conditions' }}
 */
function shouldAppendAnonymousWebSearchUpsell(
  userMessage,
  { conversationUserText = '', resolvedMetadata = {} } = {}
) {
  const { fetchMessage } = planTrailieFetches({
    userMessage,
    parkCode: resolvedMetadata.parkCode || null,
    isAnonymous: true,
    conversationUserText,
    resolvedMetadata,
  });
  return shouldAppendGuestLiveUpsell(userMessage, { fetchMessage });
}

function needsAstroFacts(userMessage) {
  if (!userMessage) return false;
  return /\b(astrophotography|astro\s*photo|stargaz|milky\s*way|dark\s*sky|night\s*sky|moon\s*phase|new\s*moon|full\s*moon|meteor\s*shower|star\s*trail|aurora|celestial)\b/i.test(
    userMessage
  );
}

function moonSkyQuality(illumination) {
  if (illumination <= 10) return 'Excellent dark-sky conditions';
  if (illumination <= 35) return 'Good — some moon interference';
  if (illumination <= 60) return 'Moderate moon interference';
  if (illumination <= 85) return 'Poor for faint Milky Way detail';
  return 'Very poor — bright moon washes out deep-sky targets';
}

/**
 * Computed astronomical facts for stargazing / astrophotography questions.
 * @returns {string|null}
 */
function fetchAstroFacts({ lat, lon, tripDates = null, userMessage = '', locationName = 'this location' }) {
  if (!lat || !lon) return null;

  const { resolveAstroWindow } = require('../utils/tripDateParser');
  const astronomicalService = require('./astronomicalService');
  const window = resolveAstroWindow(tripDates, userMessage);
  if (!window) return null;

  const start = new Date(`${window.startDate}T12:00:00`);
  const end = new Date(`${window.endDate}T12:00:00`);
  const lines = [];
  lines.push(`Astronomical Data for ${locationName} (COMPUTED — authoritative for moon timing):`);
  lines.push(`Coordinates: ${lat.toFixed(4)}°N, ${Math.abs(lon).toFixed(4)}°W`);
  lines.push(`Window: ${window.label}`);

  let bestDay = null;
  let bestIllumination = 101;
  const dayLines = [];
  const cursor = new Date(start);

  while (cursor <= end) {
    const data = astronomicalService.getAstronomicalData(lat, lon, cursor, 0);
    const dayLabel = cursor.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const quality = moonSkyQuality(data.moonIllumination);
    dayLines.push(
      `${dayLabel}: ${data.moonPhase}, ${data.moonIllumination}% illuminated — ${quality}; Milky Way: ${data.milkyWayVisibility}`
    );
    if (data.moonIllumination < bestIllumination) {
      bestIllumination = data.moonIllumination;
      bestDay = dayLabel;
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  lines.push(...dayLines);
  if (bestDay) {
    lines.push(`Darkest night in this window: ${bestDay} (${bestIllumination}% moon).`);
  }

  const anchor = astronomicalService.getAstronomicalData(lat, lon, start, 0);
  if (anchor.nextNewMoon) {
    const nextNew = new Date(anchor.nextNewMoon);
    if (!Number.isNaN(nextNew.getTime())) {
      lines.push(
        `Next new moon after window start: ${nextNew.toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })}`
      );
    }
  }

  lines.push(
    'Use these computed moon values exactly. Do NOT substitute training-data moon calendars or guess new/full moon dates.'
  );
  return lines.join('\n');
}

/**
 * @deprecated Use planTrailieFetches().shouldFetch.weather
 */
function needsWeatherFacts() {
  return true;
}

/**
 * @deprecated Use planTrailieFetches().shouldFetch.nps
 */
function needsNPSFacts() {
  return true;
}

/**
 * Main function to fetch all relevant facts
 * @param {Object} params - { userMessage, parkCode, lat, lon, parkName, isAnonymous, tripDates }
 * @returns {Promise<Object>} { weatherFacts, npsFacts, webSearchFacts }
 */
async function fetchRelevantFacts({
  userMessage,
  parkCode,
  lat,
  lon,
  parkName,
  isAnonymous = false,
  tripDates = null,
  conversationUserText = '',
  resolvedMetadata = {},
  allExtractedParks = [],
}) {
  const results = {
    weatherFacts: null,
    npsFacts: null,
    webSearchFacts: null,
    astroFacts: null,
    feeFreeFacts: null,
    webSearchAttempted: false,
    webSearchUnavailable: false,
    // Structured evidence captured alongside the prompt strings above. The
    // prompt-facing text values never change; these travel to the reviewer.
    npsCanonicalFacts: [],
    weatherCanonicalFacts: [],
    canonicalFactBundle: null,
    canonicalFactStatus: null,
  };

  try {
    // Coordinate fallback: if we have a parkCode but no lat/lon, look up from parkExtractor
    if (parkCode && (!lat || !lon)) {
      const { PARK_NAME_TO_CODE } = require('../utils/parkExtractor');
      for (const [, entry] of PARK_NAME_TO_CODE) {
        if (entry.code === parkCode) {
          lat = lat || entry.lat;
          lon = lon || entry.lon;
          break;
        }
      }

      // Secondary fallback: dynamic map may have provided a parkCode that isn't
      // in the hardcoded map — fetch coordinates from NPS API directly
      if (!lat || !lon) {
        try {
          const { getNpsService } = require('./npsService');
          const parkDetails = await getNpsService().getParkByCode(parkCode);
          if (parkDetails) {
            lat = lat || parseFloat(parkDetails.latitude);
            lon = lon || parseFloat(parkDetails.longitude);
          }
        } catch (coordErr) {
          console.warn(`[Facts] Coordinate lookup failed for ${parkCode}: ${coordErr.message}`);
        }
      }
    }

    // Check for fee-free day overlap (sync, no API call) — uses raw user message
    results.feeFreeFacts = getFeeFreeInfo(userMessage, tripDates);

    const fetchPlan = planTrailieFetches({
      userMessage,
      parkCode,
      parkName,
      lat,
      lon,
      isAnonymous,
      conversationUserText,
      resolvedMetadata: { ...resolvedMetadata, parkName },
      allExtractedParks,
    });
    const fetchMessage = fetchPlan.fetchMessage || userMessage;

    const shouldFetchWeather = fetchPlan.shouldFetch.weather;
    const shouldFetchNPS = fetchPlan.shouldFetch.nps;
    const shouldFetchAstro = fetchPlan.shouldFetch.astro;
    const shouldFetchWeb = fetchPlan.shouldFetch.web;
    const shouldCheckFeeFree = fetchPlan.shouldFetch.feeFree;

    const fetchStartedAt = new Date().toISOString();

    console.log('[Facts] Fetch plan:', {
      authTier: fetchPlan.authTier,
      queryTypes: fetchPlan.queryTypes,
      shouldFetch: fetchPlan.shouldFetch,
      blocked: fetchPlan.reasonCodes,
      destinations: fetchPlan.destinations?.map((d) => d.name),
      fetchMessage: fetchMessage?.substring(0, 80),
    });

    // Fetch facts in parallel if needed
    const promises = [];

    if (shouldFetchWeather) {
      promises.push(
        fetchWeatherForTrailie({
          lat,
          lon,
          tripDates,
          userMessage: fetchMessage,
          locationName: parkName || 'this area',
          parkCode,
          timeZone: resolvedMetadata?.timeZone || null,
        })
          .then(({ text, canonicalFacts, meta }) => {
            results.weatherFacts = text;
            results.weatherCanonicalFacts = canonicalFacts || [];
            results.weatherMeta = meta;
          })
          .catch((err) => {
            console.error('[Facts] Weather fetch error:', err.message);
            results.weatherFacts = null;
            results.weatherCanonicalFacts = [];
            results.weatherMeta = null;
          })
      );
    }

    if (shouldFetchNPS) {
      promises.push(
        // fetchNPSFactBundle returns the SAME prompt string fetchNPSFacts did
        // (bundle.text), plus the canonical facts built from the same source
        // objects — so the reviewer sees real evidence without a second call.
        fetchNPSFactBundle({ parkCode, parkName, userMessage: fetchMessage })
          .then((bundle) => {
            results.npsFacts = bundle ? bundle.text : null;
            results.npsCanonicalFacts = bundle ? bundle.canonicalFacts || [] : [];
          })
          .catch((err) => {
            console.error('[Facts] NPS fetch error:', err.message);
            results.npsFacts = null;
            results.npsCanonicalFacts = [];
          })
      );
    }

    if (shouldFetchWeb) {
      results.webSearchAttempted = true;
      promises.push(
        fetchWebSearchFacts({ userMessage: fetchMessage, parkName, parkCode })
          .then((facts) => {
            results.webSearchFacts = facts;
          })
          .catch((err) => {
            console.error('[Facts] Web search error:', err.message);
            results.webSearchFacts = null;
          })
      );
    }

    if (shouldFetchAstro) {
      promises.push(
        Promise.resolve().then(() => {
          results.astroFacts = fetchAstroFacts({
            lat,
            lon,
            tripDates,
            userMessage: fetchMessage,
            locationName: parkName || 'this location',
          });
        })
      );
    }

    // Wait for all fact fetching to complete
    if (promises.length > 0) {
      await Promise.allSettled(promises);
    }

    if (results.webSearchAttempted && !results.webSearchFacts) {
      results.webSearchUnavailable = true;
      console.warn('[Facts] Web search was needed but returned no results (timeout, empty, or API keys missing)');
    }

    // Merge the canonical evidence gathered for the primary park (single-park
    // path). The multi-park path in the route re-merges per park and does not
    // rely on this bundle. Prompt-facing strings above are already final.
    results.canonicalFactBundle = mergeCanonicalFactBundles([
      { facts: results.npsCanonicalFacts },
      { facts: results.weatherCanonicalFacts },
    ]);
    results.npsRequested = shouldFetchNPS;
    results.weatherRequested = shouldFetchWeather;
    results.canonicalFactStatus = resolveCanonicalFactStatus([
      { requested: shouldFetchNPS, ok: results.npsCanonicalFacts.length > 0 },
      { requested: shouldFetchWeather, ok: results.weatherCanonicalFacts.length > 0 },
    ]);

    const fetchedAt = new Date().toISOString();
    results.fetchPlan = fetchPlan;
    results.factsMeta = {
      weather: createFactSlotMeta(shouldFetchWeather, results.weatherFacts, {
        source: results.weatherMeta?.source || 'OpenWeather',
        fetchedAt: results.weatherFacts ? fetchedAt : null,
        mode: results.weatherMeta?.mode || null,
      }),
      nps: createFactSlotMeta(shouldFetchNPS, results.npsFacts, {
        source: 'NPS',
        fetchedAt: results.npsFacts ? fetchedAt : null,
      }),
      webSearch: shouldFetchWeb
        ? createFactSlotMeta(true, results.webSearchFacts, {
            source: 'Brave|Serper|Tavily',
            fetchedAt: results.webSearchFacts ? fetchedAt : null,
            reason: results.webSearchFacts
              ? null
              : results.webSearchUnavailable
                ? 'web_search_unavailable'
                : 'no_results',
          })
        : createFactSlotMeta(false, null, {
            reason:
              getBlockedReason(fetchPlan, 'web') ||
              (isAnonymous ? 'guest_account_web_search_disabled' : 'web_not_needed'),
          }),
      feeFree: createFactSlotMeta(shouldCheckFeeFree, results.feeFreeFacts, {
        source: 'feeFreeDaysService',
        fetchedAt: results.feeFreeFacts ? fetchStartedAt : null,
        reason: shouldCheckFeeFree && !results.feeFreeFacts ? 'no_fee_free_overlap' : null,
      }),
      astro: createFactSlotMeta(shouldFetchAstro, results.astroFacts, {
        source: 'TrailVerseAstronomicalService',
        fetchedAt: results.astroFacts ? fetchedAt : null,
        reason: !shouldFetchAstro ? getBlockedReason(fetchPlan, 'astro') : null,
      }),
      fetchPlan: {
        status: 'available',
        source: 'trailieFetchPlanner',
        fetchedAt,
        reason: null,
        data: {
          authTier: fetchPlan.authTier,
          queryTypes: fetchPlan.queryTypes,
          confidence: fetchPlan.confidence,
          shouldFetch: fetchPlan.shouldFetch,
          blockedFetches: fetchPlan.blockedFetches,
          destinations: fetchPlan.destinations,
        },
        confidence: fetchPlan.confidence,
      },
    };

    console.log('[Facts] Results:', {
      hasWeather: !!results.weatherFacts,
      hasNPS: !!results.npsFacts,
      hasWebSearch: !!results.webSearchFacts,
      hasAstro: !!results.astroFacts,
      webSearchUnavailable: results.webSearchUnavailable,
      hasFeeFree: !!results.feeFreeFacts,
    });
    return results;
  } catch (error) {
    console.error('[Facts] fetchRelevantFacts error:', error.message);
    return results; // Return empty results on error
  }
}

// ── Candidate Parks (Fix A) ──

const { CITIES } = require('../utils/cityCoordinates');

/**
 * Haversine distance in miles between two lat/lon points
 */
function haversine(lat1, lon1, lat2, lon2) {
  const R = 3959; // Earth radius in miles
  const toRad = deg => deg * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Extract a US city from the user's message.
 * Looks for patterns like "from Chicago", "near Denver", "live in Boston", etc.
 * Multi-word city names are checked first (longest match wins).
 * Returns { name, lat, lon } or null.
 */
const CITY_DISPLAY_NAMES = {
  'st louis': 'St. Louis',
  'kansas city': 'Kansas City',
  'new york': 'New York',
  'los angeles': 'Los Angeles',
  'san francisco': 'San Francisco',
  'san diego': 'San Diego',
  'san antonio': 'San Antonio',
  'san jose': 'San Jose',
  'salt lake city': 'Salt Lake City',
  'oklahoma city': 'Oklahoma City',
};

function normalizeCityCandidate(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function displayNameForCityKey(cityKey) {
  if (CITY_DISPLAY_NAMES[cityKey]) return CITY_DISPLAY_NAMES[cityKey];
  return cityKey.replace(/\b\w/g, (c) => c.toUpperCase());
}

function extractUserCity(userMessage) {
  if (!userMessage) return null;
  // Normalize common abbreviation periods so "St. Louis" is not truncated at "St."
  const msg = userMessage
    .toLowerCase()
    .replace(/\b(st|mt|ft|pt)\.\s+/g, '$1 ');

  // Patterns that indicate a departure/home city
  const cityPatterns = [
    /\b(?:from|near|around|leaving|departing|starting\s+(?:from|in)|live\s+in|based\s+in|located\s+in|currently\s+in|coming\s+from|driving\s+from|flying\s+from|i'?m\s+in|i\s+am\s+in)\s+(.+?)(?:\s+area)?(?:[.,!?]|$)/gi,
    /\b(?:in\s+the)\s+(.+?)\s+area\b/gi,
  ];

  // Collect all candidate strings from regex matches
  const candidates = [];
  for (const pattern of cityPatterns) {
    let match;
    while ((match = pattern.exec(msg)) !== null) {
      candidates.push(match[1].trim());
    }
  }

  if (candidates.length === 0) return null;

  // Sort city dictionary keys by length descending (longest match first)
  const sortedCityKeys = Object.keys(CITIES).sort((a, b) => b.length - a.length);

  for (const candidate of candidates) {
    const normalizedCandidate = normalizeCityCandidate(candidate);
    // Try to match against known cities — longest match first
    for (const cityKey of sortedCityKeys) {
      if (
        normalizedCandidate === cityKey
        || normalizedCandidate.startsWith(`${cityKey} `)
        || candidate === cityKey
        || candidate.startsWith(cityKey)
      ) {
        const city = CITIES[cityKey];
        return {
          name: displayNameForCityKey(cityKey),
          lat: city.lat,
          lon: city.lon,
          state: city.state,
        };
      }
    }
  }

  return null;
}

/**
 * Get candidate NPS parks, optionally filtered by distance from a user city.
 * Returns tiered results (close/medium/far) when a city is detected,
 * or all candidates when no city is detected.
 */
async function getCandidateParks(userCity) {
  const { getNpsService } = require('./npsService');
  const allParks = await getNpsService().getAllParks();

  const relevantDesignations = [
    'National Park', 'National Park & Preserve',
    'National Seashore', 'National Lakeshore',
    'National Recreation Area', 'National Monument',
    'National Monument & Preserve',
  ];

  let candidates = allParks
    .filter(p => relevantDesignations.some(d =>
      (p.designation || '').toLowerCase() === d.toLowerCase()
    ))
    .map(p => ({
      name: p.fullName, code: p.parkCode, state: p.states,
      designation: p.designation,
      lat: parseFloat(p.latitude), lon: parseFloat(p.longitude),
    }))
    .filter(p => !isNaN(p.lat) && !isNaN(p.lon));

  if (userCity) {
    // Haversine distance, sorted by proximity
    candidates = candidates.map(p => ({
      ...p,
      distMi: Math.round(haversine(userCity.lat, userCity.lon, p.lat, p.lon)),
    }));
    candidates.sort((a, b) => a.distMi - b.distMi);

    const close = candidates.filter(p => p.distMi < 250);   // ~4hr drive
    const medium = candidates.filter(p => p.distMi >= 250 && p.distMi < 450); // ~7hr
    const far = candidates.filter(p => p.distMi >= 450 && p.distMi < 650);    // ~10hr
    return { close, medium, far, userCity: userCity.name };
  }

  // No city detected — return all candidates (ai.js will curate for prompt)
  return { all: candidates, userCity: null };
}

/**
 * Format candidate parks into a prompt block.
 * With a city: tiered by drive time. Without: grouped by region.
 */
function formatCandidateParksBlock(candidateResult) {
  if (!candidateResult) return '';

  const formatPark = (p) => {
    const shortDesig = (p.designation || '')
      .replace('National Park & Preserve', 'NP&P')
      .replace('National Park', 'NP')
      .replace('National Seashore', 'NS')
      .replace('National Lakeshore', 'NL')
      .replace('National Recreation Area', 'NRA')
      .replace('National Monument & Preserve', 'NM&P')
      .replace('National Monument', 'NM');
    const dist = p.distMi ? ` (~${p.distMi}mi)` : '';
    return `- ${p.name} [${shortDesig}] (${p.state}) — ${p.code}${dist}`;
  };

  if (candidateResult.userCity) {
    const { close, medium, far, userCity } = candidateResult;
    if (close.length === 0 && medium.length === 0 && far.length === 0) return '';

    let block = `\n--- CANDIDATE PARKS NEAR ${userCity.toUpperCase()} ---`;
    block += `\nChoose from these NPS sites when suggesting parks. Includes National Parks, Seashores, Lakeshores, Recreation Areas, and Monuments — NOT just the 64 National Parks. Sorted by approximate distance from user's location.`;
    block += `\nIMPORTANT: You MUST suggest at least 2-3 parks from this list, not just one. Include variety — different designations (NP, NL, NS, NRA) and different distance tiers when possible. Even if one park is the top pick, briefly mention 1-2 alternatives so the user has options.\n`;

    // Cap per tier to keep prompt under ~500 tokens
    if (close.length > 0) {
      block += `\nWITHIN ~4 HOURS:\n${close.slice(0, 8).map(formatPark).join('\n')}\n`;
    }
    if (medium.length > 0) {
      block += `\n~4-7 HOURS:\n${medium.slice(0, 6).map(formatPark).join('\n')}\n`;
    }
    if (far.length > 0) {
      block += `\n~7-10 HOURS:\n${far.slice(0, 4).map(formatPark).join('\n')}\n`;
    }
    block += `--- END CANDIDATE PARKS ---\n`;
    return block;
  }

  // No city — curate a representative list grouped by region
  const all = candidateResult.all || [];
  if (all.length === 0) return '';

  // Assign regions based on longitude/latitude
  const regionize = (p) => {
    if (p.state?.includes('AK')) return 'ALASKA';
    if (p.state?.includes('HI')) return 'HAWAII';
    if (p.lon < -115) return 'PACIFIC';
    if (p.lon < -104) return 'MOUNTAIN WEST';
    if (p.lon < -95 && p.lat > 40) return 'MIDWEST';
    if (p.lon < -95 && p.lat <= 40) return 'SOUTHWEST';
    if (p.lat > 39) return 'NORTHEAST';
    return 'SOUTHEAST';
  };

  const regionGroups = {};
  for (const p of all) {
    const region = regionize(p);
    if (!regionGroups[region]) regionGroups[region] = [];
    regionGroups[region].push(p);
  }

  // Curate: up to 6 per region, ensuring designation diversity
  const regionOrder = ['NORTHEAST', 'SOUTHEAST', 'MIDWEST', 'SOUTHWEST', 'MOUNTAIN WEST', 'PACIFIC', 'ALASKA', 'HAWAII'];
  let block = `\n--- CANDIDATE PARKS (from NPS database) ---`;
  block += `\nWhen suggesting parks, choose from this representative list of NPS sites.`;
  block += `\nThis includes National Parks, Seashores, Lakeshores, Recreation Areas, and Monuments — do NOT limit recommendations to just the 64 National Parks.`;
  block += `\nIMPORTANT: Suggest at least 2-3 parks from this list with variety in designations and regions. Even if one is the top pick, mention 1-2 alternatives.\n`;

  for (const region of regionOrder) {
    const parks = regionGroups[region];
    if (!parks || parks.length === 0) continue;

    // Ensure designation diversity: pick NPs first, then non-NP designations
    const nps = parks.filter(p => (p.designation || '').includes('National Park'));
    const nonNps = parks.filter(p => !(p.designation || '').includes('National Park'));
    const curated = [...nps.slice(0, 3), ...nonNps.slice(0, 3)].slice(0, 6);

    block += `\n${region}:\n${curated.map(formatPark).join('\n')}\n`;
  }

  block += `--- END CANDIDATE PARKS ---\n`;
  return block;
}

module.exports = {
  fetchWeatherFacts,
  fetchWeatherFactBundle,
  fetchWeatherForTrailie,
  fetchNPSFacts,
  fetchNPSFactBundle,
  fetchWebSearchFacts,
  fetchRelevantFacts,
  needsWeatherFacts,
  needsNPSFacts,
  needsWebSearch,
  needsAstroFacts,
  fetchAstroFacts,
  hasExplicitNonNpsDestinationSignal,
  shouldAppendAnonymousWebSearchUpsell,
  isTravelRelated,
  classifyQuery,
  resolveSearchCategory,
  extractUserCity,
  getCandidateParks,
  formatCandidateParksBlock,
  formatWebResults,
  planTrailieFetches,
};

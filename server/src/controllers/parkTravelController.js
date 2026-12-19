'use strict';

/**
 * Park travel helpers for the MCP tools get_booking_links and
 * get_live_conditions. Both are model-free: booking links reuse the planner's
 * link builder (utils/travelSearchLinks) and live conditions read official
 * pages through the evidence broker (services/parkLiveConditionsService).
 */

const NodeCache = require('node-cache');
const { safeCacheSet } = require('../utils/safeCacheSet');
const { getNpsService } = require('../services/npsService');
const { buildTravelSearchLinks, gatewayFor, CATEGORIES } = require('../utils/travelSearchLinks');
const { deriveTownSides } = require('../utils/gatewaySides');
const { getLiveConditions } = require('../services/parkLiveConditionsService');

const CODE_RE = /^[a-z0-9]{2,10}$/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function str(value, max = 80) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
}

function int(value, { min = 0, max = 20 } = {}) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** "July", "jul" or "7" -> "jul"; anything else -> null. */
function monthName(value) {
  const text = str(value, 20);
  if (!text) return null;
  const n = Number(text);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return MONTHS[n - 1];
  const short = text.toLowerCase().slice(0, 3);
  return MONTHS.includes(short) ? short : null;
}

/**
 * Trip details from the query string, shaped like the planner's admitted
 * planning state so tripContext() applies the same rules: no flights or rental
 * car for travelers driving their own vehicle, no hotel search when camping or
 * already booked, and a departure city only when the traveler gave one.
 */
function planningStateFromQuery(query = {}) {
  const mode = str(query.mode, 10)?.toLowerCase();
  const rental = str(query.rentalCar, 5)?.toLowerCase();
  const lodging = str(query.lodging, 20)?.toLowerCase();
  return {
    dates: {
      startDate: str(query.start, 10),
      endDate: str(query.end, 10),
      travelMonth: monthName(query.month),
    },
    travelers: {
      adults: int(query.adults, { min: 1 }),
      children: int(query.children),
    },
    transportation: {
      departureCity: str(query.from, 80),
      mode: mode === 'drive' ? 'drive' : mode === 'fly' ? 'fly' : null,
      rentalCar: rental === 'yes' ? true : rental === 'no' ? false : null,
    },
    lodging: {
      booked: lodging === 'booked',
      type: lodging === 'camping' ? 'camping' : null,
    },
  };
}

// @route GET /api/parks/:parkCode/booking-links
exports.getParkBookingLinks = async (req, res, next) => {
  try {
    const code = String(req.params.parkCode || '').toLowerCase();
    if (!CODE_RE.test(code)) return res.status(400).json({ success: false, error: 'Invalid park code' });
    const park = await getNpsService().getParkByCode(code);
    if (!park) return res.status(404).json({ success: false, error: 'Unknown park code' });
    const requested = String(req.query.categories || '').split(',').map(c => c.trim()).filter(c => CATEGORIES.includes(c));
    const categories = requested.length ? requested : CATEGORIES;
    const parkInfo = {
      parkCode: code,
      displayName: park.fullName || park.name,
      latitude: park.latitude === '' || park.latitude == null ? null : Number(park.latitude),
      longitude: park.longitude === '' || park.longitude == null ? null : Number(park.longitude),
    };
    // Which side of the park each lodging town is on, from NPS entrance records
    // that name the town (utils/gatewaySides). Towns no entrance names get none.
    let townSides = {};
    if (categories.includes('lodging')) {
      const gateway = gatewayFor(parkInfo);
      if (gateway?.towns?.length) {
        const { places } = await parkPlaces(code);
        townSides = deriveTownSides({ park: parkInfo, towns: gateway.towns, places });
      }
    }
    const links = buildTravelSearchLinks({
      park: parkInfo,
      planningState: planningStateFromQuery(req.query),
      categories,
      townSides,
    });
    if (!links) return res.status(404).json({ success: false, error: 'No gateway airports or towns are known for this park' });
    return res.status(200).json({ success: true, data: { parkCode: code, ...links } });
  } catch (error) {
    return next(error);
  }
};

// @route GET /api/parks/:parkCode/live-conditions?q=&topics=
// Each call can spend web search credits, so only the trusted MCP server
// (X-TrailVerse-MCP-Key) may call it; the public website does not use it yet.
exports.getParkLiveConditions = async (req, res, next) => {
  try {
    if (!req.isTrustedMcp) return res.status(403).json({ success: false, error: 'Not available' });
    const topics = String(req.query.topics || '').split(',').map(t => t.trim()).filter(Boolean);
    const data = await getLiveConditions({
      parkCode: req.params.parkCode,
      question: typeof req.query.q === 'string' ? req.query.q : '',
      topics: topics.length ? topics : null,
    });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    if (error?.status === 400 || error?.status === 404) {
      return res.status(error.status).json({ success: false, error: error.message });
    }
    return next(error);
  }
};

// @route GET /api/parks/:parkCode/things-to-do
// Every NPS things-to-do record for the park, read per park (the bulk list
// behind /activities can stop short for some parks). NPS data only.
// With ?include=places the response also carries the park's NPS places
// (named lakes, trailheads, viewpoints), which hold the named trails that the
// things-to-do list often lacks. Places are slimmed to what a listing needs.
const PLACES_DEADLINE_MS = 12000;
const PLACE_BODY_LIMIT = 1500;

function plainText(html, limit) {
  const text = String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/\s+/g, ' ').trim();
  return limit && text.length > limit ? text.slice(0, limit) : text;
}

function slimPlace(place) {
  if (!place || typeof place !== 'object' || !place.title) return null;
  if (String(place.isOpenToPublic) === '0' || String(place.isOpenToPublic).toLowerCase() === 'false') return null;
  return {
    id: place.id || null,
    title: plainText(place.title, 200),
    url: typeof place.url === 'string' && place.url ? place.url : null,
    listingDescription: plainText(place.listingDescription, 600),
    bodyText: plainText(place.bodyText, PLACE_BODY_LIMIT),
    tags: Array.isArray(place.tags) ? place.tags.slice(0, 20).map(t => String(t)) : [],
    amenities: Array.isArray(place.amenities) ? place.amenities.slice(0, 20).map(a => String(a)) : [],
    latitude: place.latitude === '' || place.latitude == null || !Number.isFinite(Number(place.latitude))
      ? null : Number(place.latitude),
    longitude: place.longitude === '' || place.longitude == null || !Number.isFinite(Number(place.longitude))
      ? null : Number(place.longitude),
    relatedParks: Array.isArray(place.relatedParks)
      ? place.relatedParks.map(p => ({ parkCode: p?.parkCode, fullName: p?.fullName })) : [],
  };
}

// Slimmed places per park, kept a day: NPS edits places rarely, and an MCP call
// should not page through the NPS places API every time.
const placesCache = new NodeCache({ stdTTL: 24 * 60 * 60, checkperiod: 600, maxKeys: 200, useClones: false });

async function parkPlaces(code) {
  const hit = placesCache.get(code);
  if (hit) return hit;
  let timer;
  const deadline = new Promise(resolve => { timer = setTimeout(() => resolve(null), PLACES_DEADLINE_MS); });
  timer.unref?.();
  try {
    const evidence = await Promise.race([getNpsService().getParkPlacesEvidence(code), deadline]);
    if (!evidence) return { places: [], placesComplete: false };
    const raw = Array.isArray(evidence?.data?.places) ? evidence.data.places : [];
    const result = { places: raw.map(slimPlace).filter(Boolean), placesComplete: evidence.isComplete === true };
    // A full cache must never cost the caller the places just read.
    if (result.placesComplete) safeCacheSet(placesCache, code, result);
    return result;
  } catch (error) {
    console.warn(`⚠️ Places for ${code} failed (${error.message})`);
    return { places: [], placesComplete: false };
  } finally {
    clearTimeout(timer);
  }
}

exports.getParkThingsToDo = async (req, res, next) => {
  try {
    const code = String(req.params.parkCode || '').toLowerCase();
    if (!CODE_RE.test(code)) return res.status(400).json({ success: false, error: 'Invalid park code' });
    const withPlaces = String(req.query?.include || '').split(',').map(v => v.trim()).includes('places');
    const [data, places] = await Promise.all([
      getNpsService().getParkThingsToDoComplete(code),
      withPlaces ? parkPlaces(code) : null,
    ]);
    return res.status(200).json({ success: true, data: Array.isArray(data) ? data : [], ...(places || {}) });
  } catch (error) {
    return next(error);
  }
};

exports._test = { planningStateFromQuery, monthName, slimPlace, plainText, placesCache };

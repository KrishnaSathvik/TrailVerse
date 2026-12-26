'use strict';

const { recreationGovListingUrl } = require('../../utils/recreationGovUrls');
const { RETIRED_FACILITY_IDS } = require('../../config/retiredRecreationFacilities');
const { RIDB_EVIDENCE_EXTRACTOR_VERSION } = require('../../utils/evidenceContractVersions');

const RIDB_API_BASE = 'https://ridb.recreation.gov/api/v1';
const FACILITY_PAGE_SIZE = 50;
const MAX_FACILITY_PAGES = 6;
const SUPPORTED_TOPICS = Object.freeze(new Set(['campgrounds', 'permits_reservations']));
const CAMPGROUND_TYPES = Object.freeze(new Set(['campground', 'camping', 'group campground']));
const PERMIT_TYPES = Object.freeze(new Set(['permit', 'timed entry', 'ticket facility', 'tour ticket']));

function parkCodeFor(requirement) {
  const match = /^nps:park:([a-z0-9_-]+)$/i.exec(requirement?.entity?.entityId || '');
  return match ? match[1].toLowerCase() : null;
}

function normalizedName(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ');
}

function chooseRecArea(records, displayName) {
  const target = normalizedName(displayName);
  const matches = records.filter(record => target && normalizedName(record.RecAreaName) === target);
  return matches.length === 1 ? matches[0] : null;
}

function defaultRidbClient() {
  return {
    async getRecAreaFacilities({ displayName }, { signal } = {}) {
      const apiKey = (process.env.RIDB_API_KEY || '').trim().replace(/^['"]|['"]$/g, '');
      if (!apiKey) {
        throw Object.assign(new Error('RIDB API key is not configured'), { code: 'ridb_not_configured' });
      }
      const axios = require('axios');
      const headers = { apikey: apiKey };
      const search = await axios.get(`${RIDB_API_BASE}/recareas`, {
        params: { query: displayName, limit: 10 }, headers, timeout: 10000, signal,
      });
      const recArea = chooseRecArea(search.data?.RECDATA || [], displayName);
      if (!recArea?.RecAreaID) return { recArea: null, facilities: [], observedAt: new Date().toISOString() };
      // RIDB returns at most 50 facilities a page. Large parks list more than
      // that (Yosemite's campgrounds fell past the first page), so read on
      // until RIDB's own total is reached, up to MAX_FACILITY_PAGES pages.
      const facilities = [];
      for (let page = 0; page < MAX_FACILITY_PAGES; page++) {
        const response = await axios.get(`${RIDB_API_BASE}/recareas/${recArea.RecAreaID}/facilities`, {
          params: { limit: FACILITY_PAGE_SIZE, offset: page * FACILITY_PAGE_SIZE }, headers, timeout: 10000, signal,
        });
        const records = response.data?.RECDATA || [];
        facilities.push(...records);
        const total = Number(response.data?.METADATA?.RESULTS?.TOTAL_COUNT);
        if (records.length < FACILITY_PAGE_SIZE || (Number.isFinite(total) && facilities.length >= total)) break;
      }
      return {
        recArea,
        facilities,
        observedAt: new Date().toISOString(),
      };
    },
  };
}

// The Recreation.gov page for a listing RIDB itself returned, chosen from its
// verified facility ID and type with the same rules park details uses. RIDB
// often leaves FacilityReservationURL empty. A listing RIDB marks as not
// reservable gets no booking page, and a campground needs RIDB to mark it
// reservable before its ID becomes a booking link.
function listingIdUrl(facility) {
  if (facility.Reservable === false) return null;
  const type = normalizedName(facility.FacilityTypeDescription);
  if (CAMPGROUND_TYPES.has(type)) {
    return facility.Reservable === true
      ? recreationGovListingUrl({ ...facility, FacilityTypeDescription: 'Campground' }, { permitFallback: false })
      : null;
  }
  // Timed-entry programs are seasonal and get retired while RIDB keeps the
  // record (Arches' timed-entry ID now lands on the park's general page), so
  // a timed-entry listing is linked only when RIDB returns its own URL.
  if (type === 'timed entry') return null;
  return PERMIT_TYPES.has(type) ? recreationGovListingUrl(facility, { permitFallback: false }) : null;
}

function reservationUrlFor(facility) {
  return safeResourceUrl(facility.FacilityReservationURL) || listingIdUrl(facility);
}

function sourceUrl(facility) {
  return reservationUrlFor(facility) || safeResourceUrl(facility.FacilityURL);
}

function safeResourceUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

function baseCandidate({ parkCode, topic, evidenceType, claim, sourceId, url, observedAt }) {
  const entityId = `nps:park:${parkCode}`;
  return {
    entityId,
    topic,
    evidenceType,
    claim,
    scope: {
      geographicEntityIds: [entityId], validFrom: null, validThrough: null,
      audience: 'public', locale: 'en-US',
    },
    source: {
      provider: 'ridb', sourceClass: 'official_structured', sourceId: String(sourceId),
      url: url || null, title: null, publishedAt: null, sourceUpdatedAt: null,
    },
    observedAt,
    quality: { authorityClass: 'official_structured', scopeMatch: 'exact', conflictStatus: 'none' },
    provenance: { extractionMethod: 'structured_adapter', extractorVersion: RIDB_EVIDENCE_EXTRACTOR_VERSION },
  };
}

function normalizeRidb(raw, request, observedAt) {
  const parkCode = request.parameters.parkCode;
  const parkId = `nps:park:${parkCode}`;
  const recArea = raw?.recArea;
  if (!recArea?.RecAreaID || !chooseRecArea([recArea], request.parameters.displayName)) return [];
  const recAreaId = `ridb:rec_area:${recArea.RecAreaID}`;
  const candidates = [baseCandidate({
    parkCode,
    topic: 'campgrounds',
    evidenceType: 'relationship',
    claim: {
      identity: `ridb-rec-area:${parkId}:${recAreaId}`,
      text: `${recArea.RecAreaName || request.parameters.displayName} recreation area`,
      normalizedValue: { relationship: 'represented_by_rec_area', recAreaId, name: recArea.RecAreaName || null },
      unit: null, status: null, subjectId: parkId, objectId: recAreaId, qualifiers: [],
    },
    sourceId: recArea.RecAreaID,
    url: safeResourceUrl(recArea.RecAreaURL),
    observedAt,
  })];

  for (const facility of raw.facilities || []) {
    if (RETIRED_FACILITY_IDS.has(String(facility.FacilityID))) continue;
    if (facility.FacilityID == null) continue;
    const facilityId = `ridb:facility:${facility.FacilityID}`;
    const type = normalizedName(facility.FacilityTypeDescription);
    const common = {
      facilityId,
      recAreaId,
      name: facility.FacilityName || null,
      facilityType: facility.FacilityTypeDescription || null,
      reservationUrl: reservationUrlFor(facility),
      listingUrl: sourceUrl(facility),
      linkSource: safeResourceUrl(facility.FacilityReservationURL) ? 'provider_url'
        : listingIdUrl(facility) ? 'listing_id' : null,
      currentAvailability: null,
    };
    candidates.push(baseCandidate({
      parkCode,
      topic: 'campgrounds',
      evidenceType: 'relationship',
      claim: {
        identity: `ridb-rec-area-facility:${recAreaId}:${facilityId}`,
        text: `${facility.FacilityName || 'Facility'} belongs to ${recArea.RecAreaName || 'the recreation area'}`,
        normalizedValue: { relationship: 'contains_facility', ...common },
        unit: null, status: null, subjectId: facilityId, objectId: recAreaId, qualifiers: [],
      },
      sourceId: facility.FacilityID, url: sourceUrl(facility), observedAt,
    }));
    if (CAMPGROUND_TYPES.has(type)) {
      candidates.push(baseCandidate({
        parkCode,
        topic: 'campgrounds',
        evidenceType: 'fact',
        claim: {
          identity: `ridb-facility:${facility.FacilityID}`,
          text: listingDescription(facility),
          normalizedValue: common,
          unit: null, status: 'listing_only', subjectId: facilityId, objectId: recAreaId,
          qualifiers: ['listing_existence_only', 'availability_unknown'],
        },
        sourceId: facility.FacilityID, url: sourceUrl(facility), observedAt,
      }));
    }
    if (PERMIT_TYPES.has(type)) {
      candidates.push(baseCandidate({
        parkCode,
        topic: 'permits_reservations',
        evidenceType: 'fact',
        claim: {
          identity: `ridb-permit-listing:${facility.FacilityID}`,
          text: listingDescription(facility),
          normalizedValue: { ...common, listingExists: true, currentAvailability: null },
          unit: null, status: 'listing_only', subjectId: parkId, objectId: facilityId,
          qualifiers: ['listing_existence_only', 'availability_unknown', 'owning_agency_rules_control'],
        },
        sourceId: facility.FacilityID, url: sourceUrl(facility), observedAt,
      }));
    }
  }
  return candidates;
}

/**
 * RIDB facility descriptions are copies that can lag the live Recreation.gov
 * page. Half Dome's showed a daily-lottery window the page no longer uses, so
 * a clock time read from a description could make a traveler miss a lottery.
 * Keep the description, minus any sentence that states a clock time; the
 * listing page linked with the row holds the current windows and deadlines.
 */
const CLOCK_TIME = /\b(?:\d{1,2}(?::\d{2})?\s*(?:a\.?\s?m\.?|p\.?\s?m\.?)(?![a-z])|midnight|noon|\d{1,2}:\d{2})/i;
function listingDescription(facility) {
  const plain = String(facility.FacilityDescription || '')
    .replace(/<(?:br|\/p|\/li|\/h\d)[^>]*>/gi, '. ').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/\b([ap])\.\s?m\./gi, '$1m')
    .replace(/\s+/g, ' ').trim();
  if (!plain) return facility.FacilityName || null;
  const kept = plain.split(/(?<=[.!?])\s+/).filter(sentence => !CLOCK_TIME.test(sentence));
  const text = kept.join(' ').replace(/(?:\.\s*){2,}/g, '. ').trim();
  const removed = kept.length < plain.split(/(?<=[.!?])\s+/).length;
  return `${text || facility.FacilityName || ''}${removed ? ' (Application windows, release times and deadlines: see the current listing page.)' : ''}`.trim() || null;
}

function createRidbEvidenceProvider({ ridbClient = null, now = () => new Date() } = {}) {
  const client = () => ridbClient || defaultRidbClient();
  return {
    id: 'ridb',
    supports(requirement) {
      return SUPPORTED_TOPICS.has(requirement?.topic) && Boolean(parkCodeFor(requirement));
    },
    estimateCost() {
      return { costStatus: 'known', costUsd: 0, providerAttemptLimit: 1 };
    },
    buildRequest(requirement) {
      const parkCode = parkCodeFor(requirement);
      if (!parkCode || !SUPPORTED_TOPICS.has(requirement?.topic)) {
        throw new TypeError('Unsupported RIDB evidence requirement');
      }
      const displayName = String(requirement.entity?.displayName || '').trim();
      return {
        provider: 'ridb',
        operation: 'rec_area_facilities',
        parameters: { parkCode, displayName },
        dedupeKey: `ridb|rec-area-facilities|${parkCode}`,
        publicCanonicalRequest: { provider: 'ridb', operation: 'rec_area_facilities', parkCode, displayName },
      };
    },
    async fetch(request, { signal } = {}) {
      if (signal?.aborted) throw Object.assign(new Error('RIDB evidence fetch cancelled'), { code: 'ABORT_ERR' });
      const raw = await client().getRecAreaFacilities(request.parameters, { signal });
      return {
        raw,
        metadata: { observedAt: raw?.observedAt || now().toISOString() },
        completeness: { isComplete: false, topics: [], emptyMeans: 'unknown' },
        providerAttempts: 1,
      };
    },
    normalize(raw, request, metadata = {}) {
      return normalizeRidb(raw, request, metadata.observedAt || now().toISOString());
    },
    classifyError(error) {
      const status = error?.response?.status;
      if (error?.code === 'ridb_not_configured' || status === 401 || status === 403) {
        return { code: 'provider_not_configured', retryable: false };
      }
      if (status === 429) return { code: 'provider_rate_limited', retryable: false };
      if (error?.code === 'ABORT_ERR' || error?.code === 'ERR_CANCELED') return { code: 'provider_cancelled', retryable: false };
      if (['ETIMEDOUT', 'ECONNABORTED'].includes(error?.code)) return { code: 'provider_timeout', retryable: true };
      return { code: 'provider_unavailable', retryable: status >= 500 || !status };
    },
  };
}

module.exports = {
  SUPPORTED_TOPICS,
  createRidbEvidenceProvider,
  listingDescription,
};

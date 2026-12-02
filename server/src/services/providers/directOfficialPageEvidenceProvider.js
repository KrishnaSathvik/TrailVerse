'use strict';

const { recordExternalProviderHttpRequest } = require('../../config/providerTestPolicy');
const { classifyWebError, defaultStageRaw, hash, officialFollowUrl, officialHostKind } = require('./webEvidenceProviderShared');
const { verifyWebDestinationRelevance } = require('../webDestinationRelevance');
const { officialPageOperationalFacts } = require('../../utils/operationalFactExtraction');
const { officialPageParkRules } = require('../../utils/parkWideAccess');
const { scrapePage, NOT_CONFIGURED } = require('../contextDev/contextDevClient');
const { officialPageReaderUsesContextDev } = require('../contextDev/contextDevConfig');

const OFFICIAL_DOMAINS = Object.freeze(new Set([
  'nps.gov', 'www.nps.gov', 'weather.gov', 'www.weather.gov',
  'airnow.gov', 'www.airnow.gov', 'inciweb.wildfire.gov',
  'recreation.gov', 'www.recreation.gov',
]));

function officialUrl(value, relationship = null) {
  return officialFollowUrl(value, relationship);
}

/**
 * Context.dev reads the page in a real browser and returns main-content
 * Markdown (PDFs included), so a rule far down a long page is no longer lost
 * to nav boilerplate + the 8000-char cut. Glacier's directions page (Nov 2026)
 * states its 21 ft Going-to-the-Sun limit at char ~13,400 of the regex-stripped
 * text — past the cut — but at ~3,800 of the main-content Markdown.
 */
const CONTEXT_DEV_TEXT_LIMIT = 40000;
// The 2026-12-01 reader audit: with the same 40k cut, direct nps.gov text gave the
// extractors the same rule counts as Context.dev on HTML (the 8k cut was the loss).
const DIRECT_TEXT_LIMIT = 40000;
// How long a page read may wait for a shared Context.dev slot before using the
// direct reader instead. Far below the 8 s provider deadline.
const CONTEXT_DEV_QUEUE_MS = 1500;

/** What was actually read; travels with the evidence and into telemetry. */
function pageRead(reader, fullChars, keptChars, extra = {}) {
  return { reader, truncated: fullChars > keptChars, textChars: fullChars, keptChars, ...extra };
}

function contextDevClient({ queueTimeoutMs = CONTEXT_DEV_QUEUE_MS } = {}) { return { name: 'context_dev', async fetchPage(url, { signal } = {}) {
  const page = await scrapePage(url, { signal, timeoutMs: 7000, queueTimeoutMs });
  const full = String(page.text);
  const text = full.slice(0, CONTEXT_DEV_TEXT_LIMIT);
  return {
    url: page.url,
    title: page.title,
    text,
    status: page.status,
    reader: 'context_dev',
    creditsUsed: page.creditsUsed,
    pageRead: pageRead('context_dev', full.length, text.length),
  };
} }; }

/** Why a primary read was not used, in a small fixed vocabulary. */
function fallbackReason(error) {
  const status = error?.response?.status;
  if (error?.code === 'context_dev_queue_timeout') return 'queue_timeout';
  if (status === 429) return 'rate_limited';
  if (error?.code === NOT_CONFIGURED) return 'not_configured';
  if (error?.code === 'ECONNABORTED' || /timeout/i.test(String(error?.code || error?.message || ''))) return 'timeout';
  if (error?.code === 'official_page_unreadable_pdf') return 'pdf_unreadable';
  if (error?.code === 'official_page_empty') return 'empty_content';
  if (Number.isInteger(status)) return `http_${status}`;
  return 'error';
}

/**
 * Use `primary`; on ANY failure use `fallback`, so a reader choice can never make
 * an official page unreachable. The page records which reader served it and why
 * the primary was not used. The test-mode live-provider tripwire and caller
 * cancellation propagate instead of falling back.
 */
function readerWithFallback(primary, fallback) { return { async fetchPage(url, options = {}) {
  try {
    return await primary.fetchPage(url, options);
  } catch (error) {
    if (error?.code === 'live_provider_forbidden_in_test' || options.signal?.aborted) throw error;
    const page = await fallback.fetchPage(url, options);
    return { ...page, pageRead: { ...(page.pageRead || { reader: page.reader || 'unknown' }),
      fallbackFrom: primary.name || 'context_dev', fallbackReason: fallbackReason(error) } };
  }
} }; }

const isPdfUrl = (url) => { try { return /\.pdf$/i.test(new URL(url).pathname); } catch { return false; } };

/**
 * Context.dev enabled: HTML is read directly first (same coverage, ~30× faster, no
 * shared-slot contention) with Context.dev as the fallback; PDFs, which the direct
 * reader cannot parse, go to Context.dev first.
 */
function routedReader(direct, contextDev) {
  const htmlFirst = readerWithFallback(direct, contextDev);
  const pdfFirst = readerWithFallback(contextDev, direct);
  return { async fetchPage(url, options = {}) {
    return (isPdfUrl(url) ? pdfFirst : htmlFirst).fetchPage(url, options);
  } };
}

function defaultClient() {
  return officialPageReaderUsesContextDev()
    ? routedReader(axiosClient(), contextDevClient())
    : axiosClient();
}

function axiosClient() { return { name: 'direct', async fetchPage(url, { signal } = {}) {
  recordExternalProviderHttpRequest('direct_official_page'); const axios = require('axios');
  const response = await axios.get(url, { timeout: 7000, signal, maxContentLength: 512000, responseType: 'text' });
  const finalUrl = response.request?.res?.responseUrl || url;
  // Binary PDF bytes are not page text; never let them become "content".
  const contentType = String(response.headers?.['content-type'] || '');
  if (/application\/pdf/i.test(contentType) || isPdfUrl(finalUrl)) {
    throw Object.assign(new Error('Direct reader cannot read PDFs'), { code: 'official_page_unreadable_pdf' });
  }
  const html = String(response.data || '');
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, ' ').trim() || null;
  // Stripped text up to DIRECT_TEXT_LIMIT so rules far down a long page still reach
  // the extractors. Stored claim text is separately capped; truncation is recorded.
  const full = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!full) throw Object.assign(new Error('Official page has no readable text'), { code: 'official_page_empty' });
  const text = full.slice(0, DIRECT_TEXT_LIMIT);
  return { url: finalUrl, title, text, status: response.status, reader: 'axios', pageRead: pageRead('direct', full.length, text.length) };
} }; }

function createDirectOfficialPageEvidenceProvider({ officialPageClient = null, stageRaw = defaultStageRaw, now = () => new Date() } = {}) {
  const client = () => officialPageClient || defaultClient();
  return {
    id: 'direct_official_page',
    supports(requirement) { return Boolean(requirement?.topic && officialUrl(requirement?.webScope?.sourceUrl, requirement?.webScope?.officialRelationship)); },
    estimateCost: () => ({ costStatus: 'known', costUsd: 0, providerAttemptLimit: 1 }),
    buildRequest(requirement) {
      const relationship = requirement?.webScope?.officialRelationship || null;
      const url = officialUrl(requirement?.webScope?.sourceUrl, relationship);
      if (!url) throw new TypeError('Direct official page requires an allowlisted HTTPS URL');
      const pageHash = hash(url.toString());
      // The dedupeKey must include the entity + topic that appear in `parameters`
      // (and drive per-topic normalization). One official page commonly serves
      // several topics (roads, events, alerts); without these, two topics on the
      // same page share a dedupeKey but differ in fingerprint → the broker throws
      // evidence_refresh_dedupe_collision. Mirrors the brave/serper query-hash rule.
      return { provider: 'direct_official_page', operation: 'fetch',
        parameters: { entityId: requirement.entity.entityId, topic: requirement.topic, evidenceType: requirement.evidenceTypes?.[0] || 'fact', sourceUrl: url.toString(), pageHash, requestedDestination: requirement.entity, officialRelationship: relationship },
        dedupeKey: `direct_official_page|fetch|${requirement.entity.entityId}|${requirement.topic}|${pageHash}`,
        publicCanonicalRequest: { provider: 'direct_official_page', operation: 'fetch', entityId: requirement.entity.entityId, topic: requirement.topic, sourceUrl: url.toString() } };
    },
    async fetch(request, { signal } = {}) {
      const raw = await client().fetchPage(request.parameters.sourceUrl, { signal });
      const finalUrl = officialUrl(raw?.url, request.parameters.officialRelationship); if (!finalUrl) throw Object.assign(new Error('Official page redirected outside allowlist'), { code: 'official_page_redirect_rejected' });
      const staged = await stageRaw({ provider: 'direct_official_page', operation: 'fetch', sourceUrl: finalUrl.toString(), payload: { title: raw.title, text: raw.text, ...(raw.reader === 'context_dev' ? { reader: 'context_dev' } : {}) }, httpStatus: raw.status, now: now() });
      return { raw: { ...raw, url: finalUrl.toString(), _rawPayloadHash: staged?.rawPayloadHash || null }, metadata: { fetchedAt: now().toISOString() }, completeness: { isComplete: false, topics: [], emptyMeans: 'unknown' }, providerAttempts: 1 };
    },
    normalize(raw, request, metadata) {
      if (!raw?.text || !officialUrl(raw.url, request.parameters.officialRelationship)) return [];
      const relevance = verifyWebDestinationRelevance({
        requested: request.parameters.requestedDestination || { entityId: request.parameters.entityId },
        url: raw.url, title: raw.title, text: raw.text,
        officialRelationship: request.parameters.officialRelationship,
      });
      if (!relevance.accepted) return [];
      const hostKind = officialHostKind(new URL(raw.url).hostname, request.parameters.officialRelationship);
      const isOwner = hostKind === 'park_policy'
        && new URL(raw.url).hostname.toLowerCase().endsWith('nps.gov')
        && request.parameters.entityId.startsWith('nps:');
      const sourceClass = isOwner
        ? 'official_owner'
        : hostKind === 'official_state_park' ? 'official_owner'
          : ['reservation_mechanism', 'official_transit', 'official_concessionaire', 'official_operator'].includes(hostKind)
            ? 'official_operator'
            : 'government_partner';
      const qualifiers = ['direct_source_page', hostKind].filter(Boolean);
      // P0-5 — an official owner's page may state a machine-comparable vehicle
      // size limit ("longer than 21 feet ... prohibited"). Parse it HERE, at
      // normalization, so the structured fact freezes into the bundle exactly
      // like the NPS-structured producer's facts — the fit layer never reads
      // page prose. Owner pages only; a partner page is not the rule's author.
      const operationalFacts = isOwner
        ? officialPageOperationalFacts({
          title: raw.title,
          text: raw.text,
          url: raw.url,
          parkCode: (request.parameters.entityId.match(/^nps:park:([a-z0-9_-]+)/i) || [])[1] || '',
          observedAt: metadata.fetchedAt,
        })
        : [];
      // Park-wide rules (shuttle seasons, shuttle-only access, timed entry) belong
      // to the trip, not a stop. Owner pages only, read from the page's own text.
      const parkRules = isOwner
        ? officialPageParkRules({
          title: raw.title, text: raw.text, url: raw.url,
          parkCode: (request.parameters.entityId.match(/^nps:park:([a-z0-9_-]+)/i) || [])[1] || '',
          parkName: request.parameters.requestedDestination?.displayName || null,
          observedAt: metadata.fetchedAt,
        })
        : [];
      return [{
        entityId: request.parameters.entityId, topic: request.parameters.topic, evidenceType: request.parameters.evidenceType,
        claim: { identity: `official-page:${hash(raw.url)}`, text: String(raw.text).slice(0, 4000), normalizedValue: { sourceUrl: raw.url, title: raw.title || null, ...(operationalFacts.length ? { operationalFacts } : {}), ...(parkRules.length ? { parkRules } : {}),
          // What was read: which reader, whether the page was cut, and any fallback.
          ...(raw.pageRead ? { pageRead: raw.pageRead } : {}) }, unit: null, status: 'official_page_content', subjectId: request.parameters.entityId, objectId: raw.url, qualifiers, polarity: 'positive' },
        scope: { geographicEntityIds: [request.parameters.entityId], validFrom: null, validThrough: null, audience: 'public', locale: 'en-US' },
        source: { provider: 'direct_official_page', sourceClass, sourceId: raw.url, url: raw.url, title: raw.title || null, publishedAt: null, sourceUpdatedAt: null },
        observedAt: metadata.fetchedAt,
        quality: { authorityClass: sourceClass, scopeMatch: relevance.scopeMatch, relationshipConfidence: relevance.relationshipConfidence, conflictStatus: 'none' },
        provenance: { extractionMethod: raw.reader === 'context_dev' ? 'direct_official_page_context_dev' : 'direct_official_page', extractorVersion: 'web-evidence-v1', rawPayloadHash: raw._rawPayloadHash || null },
        retention: { class: 'public_stable_1y', licenseClass: 'government_public', storeClaimText: true, deleteAfter: null },
      }];
    },
    classifyError(error) {
      if (error?.code === 'official_page_redirect_rejected') return { code: error.code, retryable: false };
      return classifyWebError(error, 'official_page_not_configured');
    },
  };
}

module.exports = { OFFICIAL_DOMAINS, CONTEXT_DEV_TEXT_LIMIT, DIRECT_TEXT_LIMIT, createDirectOfficialPageEvidenceProvider, readerWithFallback, routedReader, fallbackReason };

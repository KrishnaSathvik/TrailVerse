'use strict';

/**
 * Live park conditions from the park's own pages, for the MCP
 * get_live_conditions tool (and the find_events fallback).
 *
 * Same machinery Trailie's planner uses, without a model call:
 *   1. discovery search per topic through the evidence broker (Brave today;
 *      Context.dev when TRAILIE_WEB_SEARCH_PROVIDER=contextdev routes it),
 *   2. only official pages are followed (officialFollowUrl: nps.gov,
 *      recreation.gov and the other allowlisted operators),
 *   3. each page is read with the official-page reader and must pass the same
 *      destination-relevance check the planner applies,
 *   4. the answer is passages copied from those pages, each with its URL and
 *      the time it was read. Nothing is summarized or inferred here.
 *
 * Search snippets never become findings: they only locate the official page.
 */

const NodeCache = require('node-cache');
const { hashPayload } = require('../utils/canonicalResponse');

const CONDITION_TOPICS = Object.freeze(['roads', 'parking', 'trail_conditions', 'vehicle_restrictions', 'alerts_closures']);
const ALLOWED_TOPICS = Object.freeze(new Set([...CONDITION_TOPICS, 'events']));
const MAX_TOPICS = 3;
const MAX_PAGES_PER_TOPIC = 2;
const MAX_PAGES = 4;
const MAX_SENTENCES = 5;
const EXCERPT_LIMIT = 900;
const DEFAULT_DEADLINE_MS = 20000;
const CACHE_SECONDS = 10 * 60;

const TOPIC_WORDS = Object.freeze({
  roads: ['road', 'roads', 'highway', 'pass', 'drive', 'open', 'opens', 'opened', 'closed', 'closes', 'closure',
    'closures', 'plow', 'plowing', 'snow', 'chains', 'traction', 'seasonal', 'reopen', 'construction', 'gate'],
  parking: ['parking', 'lot', 'lots', 'full', 'fills', 'capacity', 'shuttle', 'shuttles', 'arrive', 'early',
    'reservation', 'timed', 'entry'],
  trail_conditions: ['trail', 'trails', 'trailhead', 'open', 'closed', 'closure', 'snow', 'ice', 'icy',
    'microspikes', 'conditions', 'washout', 'damage'],
  vehicle_restrictions: ['vehicle', 'vehicles', 'length', 'feet', 'ft', 'rv', 'rvs', 'trailer', 'trailers',
    'prohibited', 'restricted', 'restriction', 'width', 'height', 'combined'],
  alerts_closures: ['closed', 'closure', 'closures', 'alert', 'warning', 'open', 'reopen', 'hazard', 'danger'],
  events: ['program', 'programs', 'ranger', 'talk', 'walk', 'tour', 'event', 'events', 'schedule',
    'calendar', 'join', 'meet', 'astronomy', 'junior', 'daily'],
});

// Question words routed to the topic that answers them; nothing matched reads roads and parking.
const TOPIC_TRIGGERS = Object.freeze([
  ['parking', /\b(park(ing)?\s+(lot|area)s?|parking|lots?\s+full|shuttles?)\b/i],
  ['trail_conditions', /\b(trails?|trailheads?|hikes?|hiking)\b/i],
  ['vehicle_restrictions', /\b(rvs?|trailers?|vehicle\s+(length|size)|motorhomes?|length\s+limit)\b/i],
  ['roads', /\b(roads?|highway|pass|drive|driving|route|plow(ed|ing)?|chains)\b/i],
  ['events', /\b(events?|ranger\s+programs?|programs?|talks?|tours?)\b/i],
]);

const STOPWORDS = new Set(['what', 'when', 'where', 'which', 'with', 'this', 'that', 'there', 'their', 'they',
  'about', 'from', 'into', 'have', 'does', 'will', 'would', 'could', 'should', 'right', 'today', 'tomorrow',
  'currently', 'current', 'still', 'park', 'parks', 'national', 'open', 'closed', 'status', 'conditions',
  'check', 'know', 'tell', 'need', 'going', 'visit', 'trip', 'week', 'weekend', 'now', 'any', 'are', 'the',
  'and', 'for', 'can', 'how', 'its', 'our', 'you', 'your', 'near', 'during', 'this', 'next']);

const responseCache = new NodeCache({ stdTTL: CACHE_SECONDS, checkperiod: 120, maxKeys: 500, useClones: true });

function normalizeQuestion(value) {
  return typeof value === 'string' ? value.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 300) : '';
}

// A road named with the word "trail" (Trail Ridge Road, Natchez Trace is fine)
// asks about a road, not trails: the name is taken out before the trail trigger
// is tested, so "Is Trail Ridge Road open?" reads roads only.
const ROAD_NAMED_TRAIL = new RegExp(
  '\\btrails?(?:\\s+(?!(?:to|the|a|near|by|along|off|from|on|at|beside|across|over|and|or)\\b)[a-z\'-]+){0,2}'
  + '\\s+(?:road|rd|highway|hwy|parkway|pkwy|drive|pass)\\b', 'gi');

function pickTopics(question, requested) {
  const fromRequest = (Array.isArray(requested) ? requested : [])
    .map(t => String(t || '').trim().toLowerCase()).filter(t => ALLOWED_TOPICS.has(t));
  if (fromRequest.length) return [...new Set(fromRequest)].slice(0, MAX_TOPICS);
  const text = String(question || '');
  const withoutRoadNames = text.replace(ROAD_NAMED_TRAIL, ' road ');
  // Topics in the order the question raises them, so the asked-about topic leads.
  const picked = TOPIC_TRIGGERS.map(([topic, re]) => {
    const subject = topic === 'trail_conditions' ? withoutRoadNames : text;
    const m = new RegExp(re.source, re.flags.replace('g', '')).exec(subject);
    return m ? { topic, at: m.index } : null;
  }).filter(Boolean).sort((a, b) => a.at - b.at).map(p => p.topic);
  return (picked.length ? [...new Set(picked)] : ['roads', 'parking']).slice(0, MAX_TOPICS);
}

/** Distinctive words from the question ("Trail Ridge Road" -> trail, ridge, road). */
function questionTerms(question, parkName) {
  const parkWords = new Set(String(parkName || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  return [...new Set(String(question || '').toLowerCase().split(/[^a-z0-9]+/)
    .filter(w => w.length >= 3 && !STOPWORDS.has(w) && !parkWords.has(w)))].slice(0, 12);
}

// Site chrome on official park pages, read as flat text: the .gov banner, the
// skip links and menus before the content, and the footer after it. Removed
// before sentences are picked so a quote holds only the page's own content.
const CONTENT_START_MARKERS = [
  /\bCalendar Fees Contact Us\b/g, // NPS park navigation bar, just before the page title
  /\bExiting nps\.gov Cancel\b/g,
];
const CONTENT_END_MARKERS = [/\bPark footer\b/, /\bLast updated:/, /\bContact Info Mailing Address\b/];
const CHROME_PHRASES = [
  /\bAn official website of the United States government\b.*?\bsecure websites\./gi,
  /\bSkip to (?:global NPS navigation|this park navigation|the main content|main content|this park information section|the footer section|footer)\b/gi,
  /\b(?:Search This Site All NPS|Open Menu Close Menu|Explore This Park Explore the National Park Service|Navigate to Navigation)\b/gi,
  /\bDuration: \d+ minutes?(?:, \d+ seconds?)?/gi,
];

function cleanPageText(text) {
  let body = String(text || '').replace(/\s+/g, ' ');
  // Content starts after the last navigation marker found near the top.
  let start = 0;
  for (const marker of CONTENT_START_MARKERS) {
    for (const m of body.slice(0, 3000).matchAll(marker)) start = Math.max(start, m.index + m[0].length);
  }
  body = body.slice(start);
  let end = body.length;
  for (const marker of CONTENT_END_MARKERS) {
    const m = marker.exec(body);
    if (m && m.index > 0) end = Math.min(end, m.index);
  }
  body = body.slice(0, end);
  for (const phrase of CHROME_PHRASES) body = body.replace(phrase, ' ');
  return body.replace(/\s+/g, ' ').trim();
}

// Abbreviations a sentence does not end on ("U.S. Hwy 34", "St. George").
const NO_BREAK_AFTER = /(?:\bU\.S\.|\bSt\.|\bMt\.|\bHwy\.|\bNo\.|\bRd\.|\ba\.m\.|\bp\.m\.|\be\.g\.|\bi\.e\.|\bapprox\.)$/i;

// A sentence that only points elsewhere ("See the latest trail conditions report
// here!", "Learn about road conditions and updates") says nothing about current
// conditions. Hub pages made of such pointers yield no passage.
const POINTER_SENTENCE = [
  /\b(?:see|view|check|read|find)\s+(?:the\s+)?(?:latest|current|most recent)\b[^.!?]*\b(?:here|below|page|report)\b/i,
  /\blearn (?:more )?about [a-z ,]*(?:conditions|closures|status)(?: and updates)?\b/i,
  /\bclick here\b/i,
];

function isPointerSentence(sentence) {
  return POINTER_SENTENCE.some(re => re.test(sentence));
}

function splitSentences(text) {
  const parts = cleanPageText(text).split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/);
  const sentences = [];
  for (const part of parts) {
    if (sentences.length && NO_BREAK_AFTER.test(sentences[sentences.length - 1])) sentences[sentences.length - 1] += ` ${part}`;
    else sentences.push(part);
  }
  return sentences.map(s => s.trim())
    .filter(s => s.length >= 25 && s.length <= 500 && !looksLikeMenu(s) && !isPointerSentence(s));
}

/** A run of capitalized link labels with almost no ordinary words is a menu, not a sentence. */
function looksLikeMenu(sentence) {
  const words = sentence.split(' ').filter(w => /[A-Za-z]/.test(w));
  if (words.length < 8) return false;
  const capitalized = words.filter(w => /^[A-Z]/.test(w)).length;
  return capitalized / words.length >= 0.75;
}

const wordRe = word => new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');

/**
 * The page's own sentences that speak to the question, in page order. A
 * sentence counts only if it names a question word or two topic words, so
 * navigation menus and boilerplate do not qualify.
 */
function extractPassages(text, { terms = [], topic } = {}) {
  const topicWords = TOPIC_WORDS[topic] || [];
  const termRes = terms.map(wordRe);
  const topicRes = topicWords.map(wordRe);
  const scored = splitSentences(text).map((sentence, index) => {
    const termHits = termRes.filter(re => re.test(sentence)).length;
    const topicHits = topicRes.filter(re => re.test(sentence)).length;
    const score = termHits * 3 + topicHits;
    return { sentence, index, score, qualifies: termHits > 0 || topicHits >= 2 };
  }).filter(s => s.qualifies);
  const seen = new Set();
  const best = scored.sort((a, b) => b.score - a.score || a.index - b.index)
    .filter(s => { const key = s.sentence.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; })
    .slice(0, MAX_SENTENCES)
    .sort((a, b) => a.index - b.index);
  let out = '';
  for (const { sentence } of best) {
    const next = out ? `${out} … ${sentence}` : sentence;
    if (next.length > EXCERPT_LIMIT) break;
    out = next;
  }
  return out;
}

function defaultDeps() {
  const { createEvidenceBrokerRuntime } = require('./evidenceBrokerRuntime');
  const { createEvidenceReader } = require('./trailieSimpleTools');
  const { createDirectOfficialPageEvidenceProvider } = require('./providers/directOfficialPageEvidenceProvider');
  const { getNpsService } = require('./npsService');
  return {
    reader: createEvidenceReader({ broker: createEvidenceBrokerRuntime() }),
    pageProvider: createDirectOfficialPageEvidenceProvider(),
    getPark: code => getNpsService().getParkByCode(code),
  };
}

/**
 * One key per page however it was reached: NPS serves the same page from
 * www.nps.gov and home.nps.gov, so the host is dropped for nps.gov and only
 * "www." for other hosts. Query and fragment never name a different page here.
 */
function pageKey(url) {
  try {
    const u = url instanceof URL ? url : new URL(String(url));
    const host = u.hostname.toLowerCase();
    const site = host === 'nps.gov' || host.endsWith('.nps.gov') ? 'nps.gov' : host.replace(/^www\./, '');
    return `${site}${u.pathname.toLowerCase().replace(/\/+$/, '').replace(/\/index\.html?$/, '')}`;
  } catch {
    return String(url || '').toLowerCase();
  }
}

/**
 * How directly a passage answers the question: the question's own word pairs
 * ("trail ridge", "ridge road") count most, then its single words. Used only to
 * order findings and to drop ones that never mention what was asked about.
 */
function relevance(excerpt, terms) {
  const text = String(excerpt || '');
  const pairs = terms.slice(1).map((t, i) => `${terms[i]} ${t}`);
  const pairHits = pairs.filter(p => wordRe(p).test(text)).length;
  const termHits = terms.filter(t => wordRe(t).test(text)).length;
  return { pairHits, termHits, score: pairHits * 3 + termHits };
}

function orderFindings(findings, { terms = [], topics = [] } = {}) {
  const rated = findings.map((f, index) => ({ f, index, ...relevance(f.excerpt, terms),
    topicRank: Math.max(0, topics.indexOf(f.topic)) }));
  // When some passage names the thing asked about, passages that mention none of
  // the question's words are other topics' boilerplate: leave them out.
  const named = rated.some(r => r.pairHits > 0);
  return rated
    .filter(r => !named || r.termHits > 0)
    .sort((a, b) => b.score - a.score || a.topicRank - b.topicRank || a.index - b.index)
    .map(r => r.f);
}

function hostRank(url) {
  const host = url.hostname.toLowerCase();
  if (host === 'www.nps.gov' || host.endsWith('.nps.gov') || host === 'nps.gov') return 0;
  if (host.endsWith('recreation.gov')) return 1;
  return 2;
}

async function discover({ reader, topic, entity, question, requestId, signal, routeProvider }) {
  const provider = routeProvider('brave', topic);
  let result;
  try {
    result = await reader.execute('read_travel', { provider, topic, entity, query: question || entity.displayName },
      { requestId, signal, userMessage: question || '', evidence: [] });
  } catch {
    result = { status: 'unavailable', evidence: [] };
  }
  const { officialFollowUrl } = require('./providers/webEvidenceProviderShared');
  const urls = [];
  for (const row of result?.evidence || []) {
    const url = officialFollowUrl(row?.source?.url || row?.claim?.normalizedValue?.url);
    if (url && !urls.some(u => pageKey(u) === pageKey(url))) urls.push(url);
  }
  urls.sort((a, b) => hostRank(a) - hostRank(b));
  return { topic, provider, status: result?.status || 'unavailable', urls: urls.slice(0, MAX_PAGES_PER_TOPIC) };
}

async function readPage({ pageProvider, topic, entity, url, signal }) {
  const requirement = { topic, entity, evidenceTypes: ['fact'], webScope: { sourceUrl: url } };
  const request = pageProvider.buildRequest(requirement);
  const fetched = await pageProvider.fetch(request, { signal });
  const candidates = pageProvider.normalize(fetched.raw, request, fetched.metadata) || [];
  if (!candidates.length) return null; // the page did not pass the destination check
  const candidate = candidates[0];
  return {
    url: fetched.raw.url,
    title: fetched.raw.title || null,
    text: fetched.raw.text,
    authority: candidate.source?.sourceClass || candidate.quality?.authorityClass || null,
    observedAt: candidate.observedAt || fetched.metadata?.fetchedAt || new Date().toISOString(),
  };
}

/**
 * @returns {Promise<{park, question, topics, checkedAt, findings, searched, cached}>}
 */
async function getLiveConditions({ parkCode, question = '', topics = null, deps = null, now = () => new Date(),
  deadlineMs = DEFAULT_DEADLINE_MS, useCache = true } = {}) {
  const code = String(parkCode || '').trim().toLowerCase();
  if (!/^[a-z0-9]{2,10}$/.test(code)) {
    const error = new Error('Invalid park code'); error.status = 400; throw error;
  }
  const q = normalizeQuestion(question);
  const chosen = pickTopics(q, topics);
  const cacheKey = `${code}|${chosen.join(',')}|${hashPayload(q.toLowerCase()).slice(0, 16)}`;
  if (useCache) {
    const hit = responseCache.get(cacheKey);
    if (hit) return { ...hit, cached: true };
  }

  const d = deps || defaultDeps();
  const park = await d.getPark(code);
  if (!park) { const error = new Error('Unknown park code'); error.status = 404; throw error; }
  const parkName = park.fullName || park.name || code;
  const entity = {
    entityId: `nps:park:${code}`, displayName: parkName, sourceUrl: park.url || null,
    latitude: park.latitude == null || park.latitude === '' ? null : Number(park.latitude),
    longitude: park.longitude == null || park.longitude === '' ? null : Number(park.longitude),
  };
  const routeProvider = d.routeProvider || require('./contextDev/contextDevConfig').routeWebSearchProvider;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadlineMs);
  timer.unref?.();
  const requestId = `live-conditions:${code}:${Date.now()}`;
  const searched = [];
  const findings = [];
  try {
    const discovered = await Promise.all(chosen.map(topic => discover({
      reader: d.reader, topic, entity, question: q, requestId, signal: controller.signal, routeProvider,
    })));
    const terms = questionTerms(q, parkName);
    const reads = [];
    const seenUrls = new Set();
    for (const found of discovered) {
      searched.push({ topic: found.topic, provider: found.provider, status: found.status, officialPages: found.urls.length });
      for (const url of found.urls) {
        const key = pageKey(url);
        if (seenUrls.has(key) || reads.length >= MAX_PAGES) continue;
        seenUrls.add(key);
        reads.push({ topic: found.topic, url: url.toString() });
      }
    }
    const pages = await Promise.all(reads.map(async ({ topic, url }) => {
      try {
        const page = await readPage({ pageProvider: d.pageProvider, topic, entity, url, signal: controller.signal });
        return page ? { topic, ...page } : null;
      } catch {
        return null;
      }
    }));
    const readKeys = new Set();
    const raw = [];
    for (const page of pages.filter(Boolean)) {
      // A redirect can land two searched URLs on one page.
      const key = pageKey(page.url);
      if (readKeys.has(key)) continue;
      const excerpt = extractPassages(page.text, { terms, topic: page.topic });
      if (!excerpt) continue;
      readKeys.add(key);
      raw.push({ topic: page.topic, title: page.title, url: page.url, authority: page.authority,
        excerpt, observedAt: page.observedAt });
    }
    findings.push(...orderFindings(raw, { terms, topics: chosen }));
  } finally {
    clearTimeout(timer);
  }

  const result = {
    park: { parkCode: code, name: parkName },
    question: q || null,
    topics: chosen,
    checkedAt: now().toISOString(),
    findings,
    searched,
    note: 'Passages are copied from official pages as read at observedAt. A topic with no finding is unknown, not open or closed.',
  };
  // Only cache an answer that found something: an empty read may be a slow page.
  if (useCache && findings.length) responseCache.set(cacheKey, result);
  return { ...result, cached: false };
}

function resetLiveConditionsCacheForTests() { responseCache.flushAll(); }

module.exports = {
  ALLOWED_TOPICS,
  CONDITION_TOPICS,
  cleanPageText,
  extractPassages,
  getLiveConditions,
  isPointerSentence,
  orderFindings,
  pageKey,
  pickTopics,
  questionTerms,
  resetLiveConditionsCacheForTests,
};

'use strict';

function validateOvernightLimit(plan, lodging = {}) {
  const limit = lodging.maxHotelChanges;
  if (!Number.isInteger(limit) || limit < 0 || !plan?.days?.length) return [];
  const nights = plan.days.slice(0, -1);
  if (plan.days.at(-1).overnightLocation) nights.push(plan.days.at(-1));
  const bases = nights.map(day => String(day.overnightLocation || '').trim().toLowerCase().replace(/\s+/g, ' '));
  if (bases.some(base => !base)) return ['overnight_bases_incomplete'];
  const changes = bases.reduce((count, base, index) => count + (index > 0 && base !== bases[index - 1] ? 1 : 0), 0);
  return changes > limit ? ['hotel_change_limit_exceeded'] : [];
}

function resourceUrl(value) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

function evidenceUrls(value, urls = new Set()) {
  if (!value || typeof value !== 'object') return urls;
  for (const [key, child] of Object.entries(value)) {
    if (/url$/i.test(key) && typeof child === 'string') {
      const url = resourceUrl(child);
      if (url) urls.add(url);
    } else if (child && typeof child === 'object' && key !== 'sourceDetails') evidenceUrls(child, urls);
  }
  return urls;
}

function validateGuidanceLinks(sections = [], evidence = [], priorSections = []) {
  const urls = evidenceUrls(evidence);
  for (const section of sections) {
    if (priorSections.some(prior => JSON.stringify(prior) === JSON.stringify(section))) continue;
    const markdown = String(section.markdown || '');
    const links = [...markdown.matchAll(/\[[^\]]*\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map(match => match[1]);
    links.push(...[...markdown.matchAll(/^\s{0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?/gm)].map(match => match[1]));
    links.push(...[...markdown.matchAll(/<((?:https?:\/\/)[^\s<>]+)>/gi)].map(match => match[1]));
    for (const link of links) if (!resourceUrl(link) || !urls.has(resourceUrl(link))) return ['guidance_link_unsupported'];
  }
  return [];
}

// ── Unsupported guidance-link sanitization ───────────────────────────────────
// A link the model wrote but no retrieved evidence returned is never shown as a
// source. The guard cannot verify free prose, so a link is removed without another
// model round ONLY when its whole sentence is a pure pointer that stands on its own
// once the link is gone ("Check the trail status reports before you go."). The
// sentence must match a fixed pointer template (whitelist, not a list of bad
// phrasings), and the link label may carry no claim, number or URL. Everything else
// keeps the existing guidance_link_unsupported rejection. Never adds or substitutes a URL.
const INLINE_LINK = /\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const TARGET = '\u0001', OTHER = '\u0002';
const LINKS = `(?:${OTHER}(?:,\\s*|\\s+and\\s+|\\s+or\\s+))*(?:the\\s+)?(?:park'?s\\s+|official\\s+|nps\\s+)?${TARGET}(?:\\s+(?:page|site|website|pages))?(?:(?:,\\s*|\\s+and\\s+|\\s+or\\s+)${OTHER})*`;
const LEAD = '(?:(?:before|prior to)\\s+(?:you go|you leave|you head out|your trip|your visit|setting out|heading out|hiking|driving|starting out)\\s*,?\\s+)?(?:please\\s+)?(?:always\\s+)?';
const TAIL = '(?:\\s+(?:before (?:you go|you leave|you head out|your trip|your visit|setting out|heading out|hiking|driving|starting out)|for (?:the\\s+)?(?:latest\\s+|current\\s+)?(?:updates|conditions|alerts|information|details|status)|the morning of your (?:hike|drive|visit)))?';
const POINTER_SENTENCE = new RegExp(`^(?:${LEAD}(?:check|see|visit|review|consult|monitor|look at|refer to|read)\\s+${LINKS}${TAIL}`
  + `|(?:learn more|more (?:information|info|details))\\s*(?::|on|at|from)?\\s*${LINKS}`
  + `|for (?:more |the latest |current )?(?:information|details|updates|conditions),?\\s+(?:see|check|visit)\\s+${LINKS})$`, 'i');
// The label is shown as plain text, so it must name a page, not state anything.
const LABEL_CLAIM = /\d|https?:|www\.|\b[\w-]+\.(?:gov|com|org|net|us|edu|io)\b|\b(?:is|are|was|were|closed|open|opens|reopens?|required|requires?|must|reserve|book|buy|purchase|apply|according|verified|confirmed|checked)\b/i;

/** The sentence holding the link at [start, end): that link → TARGET, other links → OTHER. */
function pointerSentence(markdown, start, end) {
  const before = markdown.slice(0, start);
  const boundary = Math.max(before.lastIndexOf('\n'), ...['. ', '! ', '? '].map(t => before.lastIndexOf(t) + 1));
  const after = markdown.slice(end);
  const stop = after.search(/[.!?](?:\s|$)|\n/);
  const head = before.slice(Math.max(0, boundary)), tail = stop < 0 ? after : after.slice(0, stop);
  const others = text => text.replace(INLINE_LINK, OTHER);
  // Bullets and emphasis are layout, not wording. Clauses joined by ; : or a dash stay in
  // the sentence, so a claim after them fails the template.
  return (others(head) + TARGET + others(tail)).replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').replace(/[*_]/g, '').trim();
}

/**
 * Returns { sections, removed } where `removed` lists { section, host } for each
 * unsupported inline link that was reduced to its plain label. Sections copied
 * unchanged from the prior plan are left alone, as in validateGuidanceLinks.
 * A link that may not be removed is kept, so validateGuidanceLinks still rejects it.
 */
function sanitizeUnsupportedGuidanceLinks(sections = [], evidence = [], priorSections = []) {
  const urls = evidenceUrls(evidence);
  const removed = [];
  const next = (sections || []).map((section, index) => {
    if (!section?.markdown || priorSections.some(prior => JSON.stringify(prior) === JSON.stringify(section))) return section;
    const markdown = String(section.markdown);
    const markdownOut = markdown.replace(INLINE_LINK, (match, label, href, offset) => {
      const url = resourceUrl(href);
      if (url && urls.has(url)) return match;
      const text = label.trim();
      if (!url || !text || LABEL_CLAIM.test(text)) return match;
      if (!POINTER_SENTENCE.test(pointerSentence(markdown, offset, offset + match.length))) return match;
      removed.push({ section: index, host: new URL(url).hostname.toLowerCase() });
      return text;
    });
    return markdownOut === markdown ? section : { ...section, markdown: markdownOut };
  });
  return { sections: next, removed };
}

// Booking-help replies are conversational, so they do not pass the mutation
// guard. Remove unsupported hyperlinks without another model round.
function stripUnverifiedLinks(markdown, evidence = [], priorSections = []) {
  const urls = evidenceUrls(evidence);
  for (const section of priorSections) {
    for (const match of String(section.markdown || '').matchAll(/\[[^\]]*\]\(\s*<?([^\s)>]+)>?\s*\)/g)) {
      const url = resourceUrl(match[1]); if (url) urls.add(url);
    }
  }
  const supported = href => urls.has(resourceUrl(href));
  return String(markdown || '')
    .replace(/\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g,
      (match, label, href) => supported(href) ? match : `${label} (link not confirmed)`)
    .replace(/^\s{0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?.*$/gm, (match, href) => supported(href) ? match : '')
    .replace(/<((?:https?:\/\/)[^\s<>]+)>/gi, (match, href) => supported(href) ? match : '(link not confirmed)')
    .replace(/https?:\/\/[^\s<>\)\]\"]+/gi, href => {
      const clean = href.replace(/[.,;!]+$/, '');
      return supported(clean) ? href : '(link not confirmed)';
    });
}

const ALERTS_LABEL = /\b(alerts?|closures?|conditions)\b/i;
const NPS_PARK_HOME = /^https:\/\/www\.nps\.gov\/([a-z]{4})\/(?:index\.htm)?$/i;

// A park homepage is not an alerts page. Point an alerts-labelled link at a
// returned alerts/conditions page for the same park, otherwise label it as
// what it is. Deterministic: no repair round.
function normalizeGuidanceLinkLabels(sections = [], evidence = [], priorSections = []) {
  const urls = [...evidenceUrls(evidence)];
  return sections.map(section => {
    if (!section?.markdown || priorSections.some(prior => JSON.stringify(prior) === JSON.stringify(section))) return section;
    const markdown = String(section.markdown).replace(/\[([^\]]*)\]\(\s*<?([^\s)>]+)>?\s*\)/g, (match, label, href) => {
      const park = resourceUrl(href)?.match(NPS_PARK_HOME)?.[1]?.toLowerCase();
      if (!park || !ALERTS_LABEL.test(label)) return match;
      const alerts = urls.find(url => new RegExp(`^https://www\\.nps\\.gov/${park}/.*(alerts|conditions)`, 'i').test(url));
      return alerts ? `[${label}](${alerts})` : `[the official NPS park page](${href})`;
    });
    return markdown === section.markdown ? section : { ...section, markdown };
  });
}

module.exports = { stripUnverifiedLinks, validateOvernightLimit, validateGuidanceLinks, normalizeGuidanceLinkLabels, sanitizeUnsupportedGuidanceLinks };

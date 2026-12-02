'use strict';
const lexical = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/['’‘`]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const vague = name => /^(?:a|an|some|any)\s/i.test(name) || /\b(?:near|nearby|somewhere|nice|shorter|scenic area)\b/i.test(name);
const component = (place, type) => place.address_components?.find(c => c.types?.includes(type));
function trustedAnchors(provenance = {}) {
  return (provenance.destinationAnchors || []).filter(a => a.source === 'nps' && a.parkCode && a.name && a.sourceId === `nps:park:${a.parkCode}` && a.country === 'US');
}
// Standard name abbreviations, never as the final word ("Main St" stays a street).
const ABBREVIATIONS = Object.freeze({ st: 'saint', mt: 'mount', ft: 'fort' });
const expandAbbreviations = value => value.split(' ')
  .map((word, index, words) => (index < words.length - 1 && ABBREVIATIONS[word]) || word).join(' ');

/**
 * "Port Angeles, Washington" → { base: "Port Angeles", region: "wa" } when the text
 * after the last comma (optionally followed by ", USA") is a US state name or code.
 */
function stateQualified(requested) {
  const withoutCountry = String(requested || '').replace(/\s*,\s*(?:usa|us|united states)\s*$/i, '');
  const match = withoutCountry.match(/^(.*\S)\s*,\s*([^,]+?)\s*$/);
  if (!match) return null;
  const { normalizeRegionList } = require('../geocodePlaceService');
  const region = normalizeRegionList(match[2])[0];
  return region?.code ? { base: match[1], region: region.code } : null;
}

function matchName(requested, candidate, anchors, { requireGeography = true } = {}) {
  const a = lexical(requested), b = lexical(candidate.name);
  if (!a || vague(requested)) return { type: 'none', anchor: null };
  if (a === b) return { type: requested === candidate.name ? 'exact' : 'normalized_exact', anchor: null };
  // A leading definite article is an orthographic variant, not a different
  // attraction. All remaining words, geography and uniqueness still apply.
  if (a.replace(/^the /, '') === b.replace(/^the /, '')) return { type: 'normalized_exact', anchor: null };
  // Orthographic variant of the same name ("St. Mary Falls" / "Saint Mary Falls").
  // Not a relationship rule: a trailhead is never its trail by name (docs/trailie-architecture.md).
  if (expandAbbreviations(a) === expandAbbreviations(b)) return { type: 'abbreviation_equivalent', anchor: null };
  // "Port Angeles, Washington": the state qualifier must be the candidate's own state
  // (provider address component). Before details are fetched (requireGeography:false)
  // the base name alone nominates the candidate; the verified match comes after.
  const qualified = stateQualified(requested);
  if (qualified) {
    const inner = matchName(qualified.base, candidate, anchors, { requireGeography });
    if (inner.type !== 'none') {
      const state = component(candidate, 'administrative_area_level_1')?.short_name;
      const country = component(candidate, 'country')?.short_name;
      const stateOk = String(state || '').toLowerCase() === qualified.region && (!country || country === 'US');
      if (stateOk || (!requireGeography && !state)) return { type: 'state_qualified', anchor: inner.anchor };
    }
  }
  for (const anchor of anchors) {
    const full = lexical(anchor.name), short = lexical(anchor.shortName);
    // Only whole verified qualifiers at an edge, never arbitrary token deletion.
    const unqualified = value => {
      for (const qualifier of [full, short].filter(Boolean)) {
        if (value.startsWith(qualifier + ' ')) return value.slice(qualifier.length + 1);
        if (value.endsWith(' ' + qualifier)) return value.slice(0, -qualifier.length - 1);
      }
      return value;
    };
    const requestedBase = unqualified(a), candidateBase = unqualified(b);
    if (!requestedBase || requestedBase !== candidateBase || (requestedBase === a && candidateBase === b)) continue;
    const country = component(candidate, 'country')?.short_name;
    const state = component(candidate, 'administrative_area_level_1')?.short_name;
    const geography = candidate.officialParkCode === anchor.parkCode
      || (country === anchor.country && anchor.states?.includes(state));
    if (!requireGeography || geography) return { type: 'contextual_exact', anchor: anchor.sourceId };
  }
  return { type:'none', anchor:null };
}
module.exports = { lexical, vague, component, trustedAnchors, matchName, stateQualified };

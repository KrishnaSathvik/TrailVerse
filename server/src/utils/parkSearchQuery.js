/**
 * Token-based park search for GET /api/parks/search?q=
 * Operates on CanonicalPark records (see catalog/canonicalPark.js).
 */
const {
  buildSearchHaystack,
  buildIdentityHaystack,
  buildSiteKindHaystack,
} = require('../catalog/canonicalPark');
const {
  STOP_WORDS,
  TOKEN_ALIASES,
  tokenizeParkSearchQuery,
  haystackMatchesToken,
  singularForm,
} = require('../catalog/searchTokens');
const { parkHaystackMatchesWaterToken } = require('../catalog/coastGeography');

// A word found in what the site is (name, NPS designation, NPS topic) counts
// more than one its description only mentions, so the Civil War battlefields
// NPS tags "Battlefields" outrank a birthplace whose text mentions the war.
const IDENTITY_BONUS = 0.5;
// A whole NPS topic named in the query ("civil war", "battlefields",
// "volcanoes", "lighthouses", "presidents") counts most: NPS tagged the site
// with exactly that subject.
const TOPIC_PHRASE_BONUS = 2;
// A query word in the site's own name or NPS designation counts more again:
// among the many sites NPS tags "Volcanoes" or "Presidents", Capulin Volcano
// and Lincoln Home are that thing, where Capitol Reef or Pinnacles only touch it.
const SITE_KIND_BONUS = 1;
// NPS names its battlefield parks National Battlefield, Battlefield Park,
// Battlefield Site or National Military Park, so in a designation "military"
// means a battlefield (Gettysburg, Chickamauga, Shiloh).
const DESIGNATION_ALIASES = { battlefield: ['military'] };

function siteKindMatchesToken(siteKind, token) {
  if (haystackMatchesToken(siteKind, token)) return true;
  return (DESIGNATION_ALIASES[singularForm(token)] || [])
    .some((alias) => haystackMatchesToken(siteKind, alias));
}

function singularWords(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP_WORDS.has(w))
    .map(singularForm);
}

/** NPS topic names as word sequences; "Caves, Caverns and Karst" is three. */
function topicPhrases(park) {
  return (park.topics || [])
    .flatMap((topic) => String(topic).split(/,|\band\b/i))
    .map(singularWords)
    .filter((words) => words.length > 0);
}

function containsSequence(words, phrase) {
  for (let i = 0; i + phrase.length <= words.length; i += 1) {
    if (phrase.every((w, j) => words[i + j] === w)) return true;
  }
  return false;
}

/** How many whole NPS topics of the park the query names. */
function topicPhraseMatches(park, queryTokens) {
  const words = queryTokens.map(singularForm);
  if (!words.length) return 0;
  return topicPhrases(park).filter((phrase) => containsSequence(words, phrase)).length;
}

function scoreParkForTokens(park, queryTokens) {
  const haystack = buildSearchHaystack(park);
  const identity = buildIdentityHaystack(park);
  const siteKind = buildSiteKindHaystack(park);
  const tokenScore = queryTokens.reduce((total, token) => {
    if (!parkHaystackMatchesWaterToken(park, haystack, token, haystackMatchesToken)) return total;
    return total + 1
      + (haystackMatchesToken(identity, token) ? IDENTITY_BONUS : 0)
      + (siteKindMatchesToken(siteKind, token) ? SITE_KIND_BONUS : 0);
  }, 0);
  return tokenScore + TOPIC_PHRASE_BONUS * topicPhraseMatches(park, queryTokens);
}

const KEYWORD_WEIGHT = 1;
const TRAIT_WEIGHT = 2.5;
const NAME_PREFIX_WEIGHT = 12;
const MIN_TRAIT_ONLY_SCORE = 0.35;

const {
  buildTraitIntentFromQuery,
  scoreTraitIntent,
  applyIntentAdjustments,
  summarizePrimaryIntents,
} = require('../catalog/queryTraitIntent');
const { buildMatchExplanation } = require('../catalog/matchExplanation');
const { applyDiscoveryQueryFilters } = require('../catalog/discoverySearchPolicy');
const {
  tokenizeNameSearchQuery,
  scoreParkNamePrefix,
  parkNameMatchesAllTokens,
} = require('../catalog/parkNameSearch');

/**
 * Hybrid rank: keyword token overlap + trait intent fit.
 * Falls back to phrase match when no tokens remain.
 */
function attachSearchMatch(park, traitIntent, queryTokens, query) {
  const primaryIntents = query ? summarizePrimaryIntents(query) : [];
  const explanation = buildMatchExplanation(
    park,
    traitIntent,
    queryTokens,
    primaryIntents,
    query
  );
  park.searchMatch = explanation;
  return park;
}

/**
 * Force editorial pins to the top even when below search score threshold.
 * @param {import('../catalog/canonicalPark').CanonicalPark[]} rankedParks
 * @param {import('../catalog/canonicalPark').CanonicalPark[]} catalog
 * @param {string[]} pinnedCodes NPS park codes in display order
 * @param {string} q
 */
function applyPinnedParksToResults(rankedParks, catalog, pinnedCodes, q) {
  if (!pinnedCodes?.length) return rankedParks;

  const queryTokens = tokenizeParkSearchQuery(q);
  const traitIntent = buildTraitIntentFromQuery(q);
  const normalizedPinned = pinnedCodes.map((c) => c.toLowerCase());
  const pinnedSet = new Set(normalizedPinned);
  const byId = new Map(rankedParks.map((p) => [p.id.toLowerCase(), p]));

  const pinned = [];
  for (const code of normalizedPinned) {
    const existing = byId.get(code);
    if (existing) {
      pinned.push(existing);
      continue;
    }
    const park = catalog.find((p) => p.id.toLowerCase() === code);
    if (park) {
      pinned.push(
        attachSearchMatch({ ...park, traits: { ...park.traits } }, traitIntent, queryTokens, q)
      );
    }
  }

  const rest = rankedParks.filter((p) => !pinnedSet.has(p.id.toLowerCase()));
  // Editorial pins outrank relevance on purpose: give them scores above every
  // other result, in pin order, so a client that sorts by searchScore keeps them.
  const top = rest.reduce((max, p) => Math.max(max, typeof p.searchScore === 'number' ? p.searchScore : 0), 0);
  pinned.forEach((park, i) => {
    park.searchScore = top + (pinned.length - i);
  });
  return [...pinned, ...rest];
}

function rankParksByHybridSearch(parks, traitIntent, queryTokens, query) {
  const nameTokens = tokenizeNameSearchQuery(query);
  const hasTraitIntent = Object.keys(traitIntent || {}).length > 0;

  const scored = parks.map((park) => {
    const keywordScore = scoreParkForTokens(park, queryTokens);
    const traitScore = scoreTraitIntent(park, traitIntent);
    const namePrefixScore = scoreParkNamePrefix(park, nameTokens);
    const identity = queryTokens.length > 0 ? buildIdentityHaystack(park) : '';
    const haystack = queryTokens.length > 0 ? buildSearchHaystack(park) : '';
    // NPS's own record says what the query asks for: every query word is in its
    // text, and at least one is in what the site is (its name, designation or
    // NPS topics), as with Yellowstone (topic "Volcanoes") for "volcanoes" or
    // Truman's home (topic "Presidents") for "presidents homes".
    const topicMatch = queryTokens.length > 0 && (
      topicPhraseMatches(park, queryTokens) > 0
      || (queryTokens.every((token) => haystackMatchesToken(haystack, token))
        && queryTokens.some((token) => haystackMatchesToken(identity, token))));
    return { park, keywordScore, traitScore, namePrefixScore, topicMatch };
  });
  // A query that is a park name ("grand te") lists the parks so named. A topic
  // query no park name fully matches ("civil war battlefields") also lists the
  // parks whose NPS description or activities carry its words, and a name that
  // shares only one of its words no longer outranks them.
  const fullNameMatch = nameTokens.length > 0
    && scored.some(({ namePrefixScore }) => namePrefixScore >= nameTokens.length * 2);
  const nameWeight = fullNameMatch || nameTokens.length === 0 ? NAME_PREFIX_WEIGHT : KEYWORD_WEIGHT;

  return scored
    .map((row) => {
      let total =
        row.keywordScore * KEYWORD_WEIGHT +
        row.traitScore * TRAIT_WEIGHT +
        row.namePrefixScore * nameWeight;
      total = applyIntentAdjustments(total, row.park, traitIntent, query);
      return { ...row, total };
    })
    .filter(({ keywordScore, traitScore, namePrefixScore, topicMatch }) => {
      if (namePrefixScore > 0 || topicMatch) return true;
      if (hasTraitIntent) {
        return keywordScore > 0 || traitScore >= MIN_TRAIT_ONLY_SCORE;
      }
      if (nameTokens.length > 0 && fullNameMatch) {
        return false;
      }
      return keywordScore > 0 || traitScore >= MIN_TRAIT_ONLY_SCORE;
    })
    .sort((a, b) => b.total - a.total)
    .map(({ park, total }) => {
      // The relevance score goes out with each park, so a client that reorders
      // results (the MCP server) can keep the order between sites that differ
      // in relevance and only break ties.
      park.searchScore = Math.round(total * 100) / 100;
      return attachSearchMatch(park, traitIntent, queryTokens, query);
    });
}

function filterParksBySearchQuery(parks, q) {
  const scopedParks = applyDiscoveryQueryFilters(parks, q);
  const query = q.toLowerCase().trim();
  const queryTokens = tokenizeParkSearchQuery(q);
  const traitIntent = buildTraitIntentFromQuery(q);

  if (queryTokens.length === 0) {
    if (Object.keys(traitIntent).length > 0) {
      return rankParksByHybridSearch(scopedParks, traitIntent, queryTokens, q);
    }
    return scopedParks
      .filter((park) => {
        const haystack = buildSearchHaystack(park);
        return haystack.includes(query);
      })
      .map((park) => attachSearchMatch(park, traitIntent, queryTokens, q));
  }

  return rankParksByHybridSearch(scopedParks, traitIntent, queryTokens, q);
}

module.exports = {
  STOP_WORDS,
  TOKEN_ALIASES,
  tokenizeParkSearchQuery,
  haystackMatchesToken,
  scoreParkForTokens,
  attachSearchMatch,
  applyPinnedParksToResults,
  filterParksBySearchQuery,
};

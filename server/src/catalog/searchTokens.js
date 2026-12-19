const STOP_WORDS = new Set([
  'best', 'parks', 'park', 'for', 'with', 'and', 'the', 'a', 'an',
  'to', 'in', 'near', 'of', 'me', 'my', 'i', 'want', 'vibes', 'vibe',
  'some', 'any', 'looking', 'place', 'places', 'national', 'good', 'great',
  'first', 'time', 'visitor', 'visitors', 'quiet', 'beginner', 'beginners',
  'crowded', 'less', 'color', 'colors', 'leaves', 'leaf',
  'allowed', 'pets', 'pet', 'visitors', 'visitor', 'trips', 'trip',
]);

const TOKEN_ALIASES = {
  photography: ['photo', 'photos', 'photograph', 'scenic', 'viewpoint', 'views'],
  couples: ['romantic', 'scenic', 'peaceful'],
  romantic: ['couples', 'scenic'],
  hiking: ['hike', 'trail', 'trails'],
  waterfalls: ['waterfall', 'falls', 'cascade'],
  camping: ['campground', 'camp'],
  family: ['kids', 'children', 'kid'],
  winter: ['snow', 'ski', 'cold'],
  ocean: ['coast', 'coastal', 'beach', 'seashore', 'shore', 'island'],
  beach: ['coast', 'coastal', 'seashore', 'shore', 'ocean'],
  peaceful: ['calm', 'relax', 'relaxing'],
  relax: ['peaceful', 'quiet', 'calm'],
  fall: ['foliage', 'autumn'],
  foliage: ['fall', 'autumn'],
  autumn: ['fall', 'foliage'],
  astro: ['stargazing', 'astrophotography', 'night'],
  stargazing: ['astro', 'astrophotography', 'night'],
  families: ['family', 'kids', 'children'],
  kids: ['family', 'children', 'families'],
  dogs: ['pets', 'pet'],
  pets: ['dogs', 'dog'],
  wildlife: ['animals', 'bison', 'bear', 'bears', 'elk', 'moose'],
  viewing: ['watching'],
  accessible: ['accessibility', 'wheelchair', 'mobility'],
  accessibility: ['accessible', 'wheelchair'],
  // NPS designations and topics name these subjects in other words.
  battlefield: ['battle', 'battles', 'battleground'],
  cave: ['cavern', 'caverns', 'karst'],
  volcano: ['volcanic', 'volcanoes', 'caldera', 'lava'],
  lighthouse: ['lighthouses'],
  president: ['presidents', 'presidential'],
};

function tokenizeParkSearchQuery(q) {
  if (!q || typeof q !== 'string') return [];
  return q
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
}

/**
 * The singular of an English plural, so "caves" finds Mammoth Cave and
 * "beaches" finds a park that says "beach". Words that only look plural
 * (glass, canyonlands) keep their form.
 * @param {string} word
 * @returns {string}
 */
function singularForm(word) {
  if (!word || word.length <= 3 || word.endsWith('ss') || word.endsWith('us') || word.endsWith('is')) return word;
  if (/(ches|shes|xes|sses|zes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('s')) return word.slice(0, -1);
  return word;
}

/**
 * The singular forms a word may have. "Volcanoes" drops "es" (volcano) where
 * "canoes" drops "s" (canoe), so a word ending in "oes" gets both.
 */
function singularForms(word) {
  const forms = [singularForm(word)];
  if (word && word.length > 5 && word.endsWith('oes')) forms.push(word.slice(0, -2));
  return [...new Set(forms)];
}

function sameWord(a, b) {
  const formsA = singularForms(a);
  return singularForms(b).some((f) => formsA.includes(f));
}

function haystackMatchesToken(haystack, token) {
  if (!token) return false;
  const singulars = singularForms(token);
  const needles = [...new Set([
    token,
    ...singulars,
    ...(TOKEN_ALIASES[token] || []),
    ...singulars.flatMap((s) => TOKEN_ALIASES[s] || []),
  ])];
  const words = haystack.split(/[^a-z0-9]+/).filter(Boolean);

  return needles.some((needle) =>
    words.some((word) => {
      if (word === needle) return true;
      // Long tokens (e.g. acadia) must match whole words — avoids "acadian" false positives —
      // but a plural and its singular are the same word.
      if (needle.length >= 5) return sameWord(word, needle);
      return word.startsWith(needle);
    })
  );
}

module.exports = {
  STOP_WORDS,
  TOKEN_ALIASES,
  tokenizeParkSearchQuery,
  haystackMatchesToken,
  singularForm,
  singularForms,
};

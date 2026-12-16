'use strict';

// A planner sometimes passes stay notes or several places as one place name
// ("Fishing Bridge RV Park June 20–23; Old Faithful Inn June 23–24"). No source
// can resolve that string, and a traveler-required place hidden inside it can never
// be represented. This only removes calendar qualifiers and splits on list
// separators; it never rewrites, shortens or guesses the place names themselves.

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DAY = '\\d{1,2}(?:st|nd|rd|th)?';
const TO = '\\s*(?:[-–—]|to|through|thru|until)\\s*';
const YEAR = '(?:,?\\s*\\d{4})?';
const DATE = [
  `${MONTH}\\s+${DAY}(?:${TO}(?:${MONTH}\\s+)?${DAY})?${YEAR}`,
  `\\d{4}-\\d{2}-\\d{2}(?:${TO}\\d{4}-\\d{2}-\\d{2})?`,
  `\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?(?:${TO}\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?)?`,
].join('|');
const NIGHTS = '\\d{1,2}\\s+nights?';
const LEAD_IN = '(?:(?:from|on|for|nights?(?:\\s+of)?|check[-\\s]?in)\\s+)?';
const QUALIFIER = `${LEAD_IN}(?:${DATE}|${NIGHTS})(?:\\s*\\(\\s*${NIGHTS}\\s*\\))?`;
const TRAILING = new RegExp(`(?:\\s*[,:(–—-]\\s*|\\s+)${QUALIFIER}\\s*\\)?\\s*$`, 'i');
const BRACKETED = new RegExp(`\\s*\\(\\s*${QUALIFIER}\\s*\\)\\s*$`, 'i');
const LEADING = new RegExp(`^\\s*${QUALIFIER}\\s*[:,–—-]\\s*`, 'i');

function withoutStayQualifier(text) {
  let value = String(text || '').trim();
  for (let i = 0; i < 3; i += 1) {
    const next = value.replace(BRACKETED, '').replace(TRAILING, '').replace(LEADING, '').trim();
    if (next === value) break;
    value = next;
  }
  return value.replace(/[\s,:;–—-]+$/, '').trim();
}

/** The separately resolvable place names in one requested name. */
function placeNameParts(name) {
  if (typeof name !== 'string' || !name.trim()) return [];
  const parts = name.split(/\s*(?:;|\n|\s\|\s)\s*/)
    .map(withoutStayQualifier)
    .filter(part => /\p{L}/u.test(part) && part.length >= 2);
  return parts.length ? parts : [name.trim()];
}

module.exports = { placeNameParts };

import parkCrowdFacts from '@/data/parkCrowdFacts.json';
import {
  getReservationFacts,
  filterStaleTimedEntryPermits,
  hasReservationInventory,
} from '@/lib/parkReservationFacts';

/** A dated event that is over ("Founder's Day 06/27/2026") is nothing to book any more. */
function isOver(name = '', today = new Date()) {
  const date = name.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  return Boolean(date) && new Date(Number(date[3]), Number(date[1]) - 1, Number(date[2]) + 1) <= today;
}

/** Guides and outfitters need these, not someone planning a trip. */
const isCommercial = (name) => /\bcommercial use(rs?)?\b/i.test(name);

/** "Angels Landing: Fall (…)" and its other seasons are one thing to book: "Angels Landing". */
function withoutRepeats(names) {
  const heading = (name) => name.split(':')[0].trim();
  const shared = (name) => names.filter((other) => heading(other) === heading(name)).length > 1;
  return [...new Set(names.map((name) => (shared(name) ? heading(name) : name)))];
}

/** Two capitalized words in a row that the note also has, such as "Half Dome" or "Old Rag". */
function isNamedIn(note, name) {
  const words = name.replace(/\u2019/g, "'").match(/[\p{L}'.]+/gu) || [];
  return words.some((word, i) => /^\p{Lu}/u.test(word) && /^\p{Lu}/u.test(words[i + 1] || '')
    && note.includes(`${word} ${words[i + 1]}`));
}

/** Up to two things to book. When the park's own note names one, that is the one to list. */
function bookingNames(items, note = '') {
  const names = withoutRepeats(items.map((item) => item.name).filter((name) => name && !isOver(name) && !isCommercial(name)));
  const named = names.filter((name) => isNamedIn(note.replace(/\u2019/g, "'"), name));
  return (named.length > 0 ? named : names).slice(0, 2).join(' and ');
}

/** The crowd calendar's own reservation note, then what the Permits tab lists today. */
function formatCalendarNoteAnswer(note, permits) {
  const names = bookingNames(permits, note);
  return names ? `${note} The Permits tab has booking links for ${names}.` : note;
}

function formatBookingsAnswer(shortName, items, onPermitsTab) {
  const open = items.filter((item) => !isOver(item.name) && !isCommercial(item.name));
  if (open.length > 0) {
    const names = bookingNames(open);
    return `Some things at ${shortName} need a booking${names ? `, such as ${names}` : ''}.${onPermitsTab ? ' The Permits tab has the links.' : ''}`;
  }
  return `Nothing to book is listed for ${shortName} right now.`;
}

/**
 * @param {{
 *   shortName: string;
 *   parkCode: string;
 *   permits?: { name?: string; type?: string; category?: string }[];
 * }} input
 */
export function buildPermitFaqAnswer({ shortName, parkCode, permits = [] }) {
  const code = (parkCode || '').toLowerCase();
  const crowd = parkCrowdFacts[code];
  const facts = getReservationFacts(code);

  const livePermits = filterStaleTimedEntryPermits(permits, facts);
  if (crowd) return formatCalendarNoteAnswer(crowd.reservations, livePermits);
  if (livePermits.length > 0) return formatBookingsAnswer(shortName, livePermits, true);
  return formatBookingsAnswer(shortName, hasReservationInventory(facts) ? facts.liveItems : [], false);
}

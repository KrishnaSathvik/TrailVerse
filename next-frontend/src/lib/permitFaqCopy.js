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

function bookingNames(items) {
  return items.map((item) => item.name).filter((name) => name && !isOver(name)).slice(0, 2).join(' and ');
}

/** The crowd calendar's own reservation note, then what the Permits tab lists today. */
function formatCalendarNoteAnswer(note, permits) {
  const names = bookingNames(permits);
  return names ? `${note} The Permits tab has booking links for ${names}.` : note;
}

function formatBookingsAnswer(shortName, items, onPermitsTab) {
  const open = items.filter((item) => !isOver(item.name));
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

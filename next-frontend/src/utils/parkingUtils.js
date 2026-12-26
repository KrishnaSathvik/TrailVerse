/**
 * NPS parking lot liveStatus helpers — occupancy expires; stale data must not show as live.
 */

export function parseNpsDateTime(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\.0+$/, '').replace(' ', 'T');
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** True when NPS expiration is in the future (or missing but signal looks current). */
export function isParkingLiveStatusFresh(liveStatus, now = new Date()) {
  if (!liveStatus) return false;

  const expiration = parseNpsDateTime(liveStatus.expirationDate);
  if (expiration) {
    return expiration.getTime() > now.getTime();
  }

  const occupancy = String(liveStatus.occupancy || '').trim();
  const description = String(liveStatus.description || '').trim();

  if (!occupancy && !description) return false;
  if (liveStatus.isActive === false && !occupancy) return false;

  return Boolean(occupancy);
}

/**
 * @returns {{
 *   showBadge: boolean,
 *   badgeLabel?: string,
 *   badgeTone?: 'closed' | 'light' | 'moderate' | 'full' | 'default',
 *   isClosed: boolean,
 *   note: string | null,
 *   noteIsStale: boolean,
 *   waitMinutes: number | null,
 * }}
 */
export function getParkingLiveStatusDisplay(liveStatus, now = new Date()) {
  if (!liveStatus) {
    return {
      showBadge: false,
      isClosed: false,
      note: null,
      noteIsStale: false,
      waitMinutes: null,
    };
  }

  const fresh = isParkingLiveStatusFresh(liveStatus, now);
  const occupancy = String(liveStatus.occupancy || '').trim();
  const description = String(liveStatus.description || '').trim();
  const waitMinutes = Number(liveStatus.estimatedWaitTimeInMinutes);

  if (!fresh) {
    return {
      showBadge: false,
      isClosed: false,
      note: description || null,
      noteIsStale: Boolean(description),
      waitMinutes: null,
    };
  }

  const occLower = occupancy.toLowerCase();
  const isClosed = occLower === 'closed' || liveStatus.isActive === false;

  let badgeTone = 'default';
  if (occLower === 'closed') badgeTone = 'closed';
  else if (occLower === 'light') badgeTone = 'light';
  else if (occLower === 'moderate') badgeTone = 'moderate';
  else if (occLower === 'full' || occLower === 'busy') badgeTone = 'full';

  return {
    showBadge: Boolean(occupancy),
    badgeLabel: occupancy,
    badgeTone,
    isClosed,
    note: description || null,
    noteIsStale: false,
    waitMinutes: waitMinutes > 0 ? waitMinutes : null,
  };
}

/** What it costs to park. Some lots carry the park's entrance fee or a $0, which say nothing about parking. */
export function formatParkingFee(fee) {
  if (!(Number(fee?.cost) > 0) || /entrance/i.test(fee.title || '')) return null;
  const cost = `$${fee.cost}`;
  if (fee.title?.trim()) return `${fee.title.trim()} — ${cost}`;
  return cost;
}

/** Short summary for compare table cells. */
export function summarizeCompareParking(parkingLots) {
  const count = Array.isArray(parkingLots) ? parkingLots.length : 0;
  return count > 0 ? `${count} parking area${count === 1 ? '' : 's'}` : null;
}

'use strict';

/**
 * Which side of a park a gateway town is on, worked out from NPS data only:
 * the park's own coordinates and the NPS places records for its entrances.
 *
 * A town gets a side only when an NPS entrance record names it (in the
 * entrance's title or text) and that entrance has coordinates. The side is the
 * compass direction (north, east, south or west) from the park's center to that entrance. When no entrance
 * names the town, when the entrances that name it point different ways, or when
 * an entrance sits too close to the park's center to give a direction, the town
 * gets no side. Nothing here is written by hand per park.
 */

// Four directions only: "southwest" read oddly for towns visitors call west
// (Grand Lake), and a park's sides are what a traveler compares.
const COMPASS = ['north', 'east', 'south', 'west'];
const MIN_DISTANCE_KM = 3;

function num(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function escapeRe(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Compass direction and rough distance from one point to another. */
function direction(from, to) {
  const dLat = to.lat - from.lat;
  const dLon = (to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180);
  const km = Math.sqrt(dLat * dLat + dLon * dLon) * 111;
  const bearing = (Math.atan2(dLon, dLat) * 180 / Math.PI + 360) % 360;
  return { side: COMPASS[Math.round(bearing / 90) % 4], km };
}

/** NPS places that are park entrances, by NPS's own name for them. */
function entrancePlaces(places) {
  return (Array.isArray(places) ? places : []).filter(p => p && typeof p.title === 'string'
    && /\bentrance\b/i.test(p.title) && num(p.latitude) !== null && num(p.longitude) !== null);
}

/**
 * @param {{ park: {latitude, longitude}, towns: string[], places: object[] }} input
 * @returns {Record<string, {side: string, note: string, entrance: string}>}
 */
function deriveTownSides({ park, towns, places } = {}) {
  const center = { lat: num(park?.latitude), lon: num(park?.longitude) };
  if (center.lat === null || center.lon === null) return {};
  const entrances = entrancePlaces(places);
  const out = {};
  for (const town of Array.isArray(towns) ? towns : []) {
    const name = String(town || '').split(',')[0].trim();
    if (name.length < 3) continue;
    const re = new RegExp(`\\b${escapeRe(name)}\\b`, 'i');
    const named = entrances.filter(e => re.test([e.title, e.listingDescription, e.bodyText].filter(Boolean).join(' ')));
    const found = named.map(e => ({ entrance: e.title, ...direction(center, { lat: num(e.latitude), lon: num(e.longitude) }) }))
      .filter(d => d.km >= MIN_DISTANCE_KM);
    const sides = [...new Set(found.map(d => d.side))];
    if (sides.length !== 1) continue;
    const side = sides[0];
    out[town] = { side, entrance: found[0].entrance,
      note: `${side[0].toUpperCase()}${side.slice(1)} side, by the park's ${found[0].entrance}` };
  }
  return out;
}

module.exports = { deriveTownSides, direction, entrancePlaces };

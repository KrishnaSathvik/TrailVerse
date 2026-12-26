'use strict';

/**
 * Plain booking search links (no affiliate codes, no paid APIs, no inventory).
 * Built here from the park catalog and the traveler's details: no web search,
 * no Brave, no Context.dev and no provider API is called.
 *
 * A link opens a search on the provider's own site with the traveler's known
 * details filled in. It never states a price, availability or confirmation.
 * Formats checked in a browser on 2026-12-16:
 *   Google Flights  /travel/flights?q=Flights to BZN from Chicago on 2027-07-12 through 2027-07-18 for 2 adults
 *                   fills origin, destination, both dates and passenger count; without an
 *                   origin Google uses the visitor's own location, without dates its defaults.
 *   Booking.com     searchresults.html?ss=&checkin=&checkout=&group_adults=&group_children=&no_rooms=1
 *   Airbnb          /s/homes?query=&checkin=&checkout=&adults=&children= (checked 2026-12-18:
 *                   opens "Homes in Springdale, May 10 - 13, 2027, 3 guests")
 *   KAYAK cars      /cars/BZN/2027-07-12/2027-07-18 (needs both dates)
 *   Expedia cars    /carsearch?locn=ITO (undated: the airport is filled, dates left to the traveler)
 */

const { PARK_GATEWAYS } = require('../data/parkGateways');
const { getNearestAirports } = require('./airportCoordinates');

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const IATA = /^[A-Z]{3}$/;
const CATEGORIES = ['flights', 'lodging', 'rental_car'];
const MAX_FLIGHT_AIRPORTS = 3;
const MAX_LODGING_TOWNS = 3;

function validIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? value : null;
}

function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const MAX_TRIP_SPAN_DAYS = 21;
function spanDays(start, end) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 864e5) + 1;
}
function wholeMonth(start, end) {
  return start.slice(8) === '01' && start.slice(0, 7) === end.slice(0, 7) && addDays(end, 1).slice(8) === '01';
}

function count(value, { min = 0, max = 20 } = {}) {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** Only a place the traveler named: letters, spaces and a few separators. */
function cleanPlace(value) {
  if (typeof value !== 'string') return null;
  const text = value.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (text.length < 2 || text.length > 80 || !/^[\p{L}\p{N} .,'()&-]+$/u.test(text)) return null;
  return text;
}

function passengerPhrase({ adults, children }) {
  if (!adults && !children) return '';
  const parts = [];
  if (adults) parts.push(`${adults} adult${adults === 1 ? '' : 's'}`);
  if (children) parts.push(`${children} child${children === 1 ? '' : 'ren'}`);
  return ` for ${parts.join(' and ')}`;
}

function flightSearchUrl({ to, from = null, departDate = null, returnDate = null, adults = null, children = null }) {
  if (!IATA.test(to || '')) return null;
  let q = `Flights to ${to}`;
  if (from) q += ` from ${from}`;
  if (departDate) q += ` on ${departDate}`;
  if (departDate && returnDate) q += ` through ${returnDate}`;
  q += passengerPhrase({ adults, children });
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}&hl=en&curr=USD`;
}

function hotelSearchUrl({ place, checkin = null, checkout = null, adults = null, children = null }) {
  if (!cleanPlace(place)) return null;
  const params = new URLSearchParams({ ss: `${place}, United States` });
  if (checkin && checkout) { params.set('checkin', checkin); params.set('checkout', checkout); }
  if (adults) params.set('group_adults', String(adults));
  if (children) params.set('group_children', String(children));
  params.set('no_rooms', '1');
  params.set('lang', 'en-us');
  return `https://www.booking.com/searchresults.html?${params.toString().replace(/\+/g, '%20')}`;
}

function airbnbSearchUrl({ place, checkin = null, checkout = null, adults = null, children = null }) {
  if (!cleanPlace(place)) return null;
  const params = new URLSearchParams({ query: `${place}, United States` });
  if (checkin && checkout) { params.set('checkin', checkin); params.set('checkout', checkout); }
  if (adults) params.set('adults', String(adults));
  if (children) params.set('children', String(children));
  return `https://www.airbnb.com/s/homes?${params.toString().replace(/\+/g, '%20')}`;
}

function carSearchUrl({ airport, pickup = null, dropoff = null }) {
  if (!IATA.test(airport || '')) return null;
  if (pickup && dropoff) return `https://www.kayak.com/cars/${airport}/${pickup}/${dropoff}`;
  return `https://www.expedia.com/carsearch?locn=${airport}`;
}

/** Trip dates, travelers and travel mode from admitted planning state only. */
function tripContext(planningState = {}, requestedDates = null, { formData = null, userMessage = '', statedStart = null } = {}) {
  const dates = planningState.dates || {};
  // This turn's dates first, so a date change asked for now is not searched
  // with the saved trip's old dates; then the admitted trip dates.
  let placeholderMonth = null;
  const usable = (from, to, { capSpan }) => {
    const first = validIsoDate(from);
    if (!first) return null;
    const last = validIsoDate(to);
    if (last && last < first) return null;
    // A month-only trip can arrive as the whole month (Sep 1 to Sep 30): that is
    // a placeholder, not travel dates, though its month still counts for season.
    if (last && wholeMonth(first, last)) { placeholderMonth = placeholderMonth ?? Number(first.slice(5, 7)); return null; }
    // A long span the planner passed is a placeholder too; admitted dates the
    // traveler gave are kept whatever their length.
    if (last && capSpan && spanDays(first, last) > MAX_TRIP_SPAN_DAYS) return null;
    return { start: first, end: last };
  };
  const days = count(dates.durationDays, { min: 1, max: 60 });
  const admittedStart = validIsoDate(dates.startDate);
  const admittedEnd = validIsoDate(dates.endDate) || (admittedStart && days ? addDays(admittedStart, Math.max(days - 1, 1)) : null);
  const chosen = usable(requestedDates?.startDate, requestedDates?.endDate, { capSpan: true })
    || usable(admittedStart, admittedEnd, { capSpan: false });
  const start = chosen?.start || null;
  // A start-only date this turn that matches the saved trip keeps the saved end.
  const end = chosen?.end || (start && start === admittedStart && admittedEnd && admittedEnd >= start ? admittedEnd : null)
    || (start && days ? addDays(start, Math.max(days - 1, 1)) : null);
  const travelers = planningState.travelers || {};
  const total = count(travelers.count, { min: 1 });
  const children = count(travelers.children) ?? count(travelers.childrenCount)
    ?? (travelers.hasChildren === false ? 0 : null) ?? count(formData?.children) ?? (formData?.hasKids === false ? 0 : null)
    ?? statedTravelers(userMessage).children;
  const counted = total != null && total - (children || 0) >= 1 ? total - (children || 0) : null;
  // Structured request fields (the website form, ChatGPT's adults/children) fill
  // what this turn's memory has not admitted yet.
  const form = formData && typeof formData === 'object' ? formData : {};
  const formChildren = count(form.children) ?? (form.hasKids === false ? 0 : null);
  const formAdults = count(form.adults, { min: 1 })
    ?? (form.hasKids === false ? count(form.groupSize, { min: 1 }) : null);
  // Last: a count the traveler wrote in this message ("for 2 adults"), before
  // this turn's memory has admitted it.
  const stated = statedTravelers(userMessage);
  const adults = count(travelers.adults, { min: 1 }) ?? counted ?? formAdults ?? stated.adults;
  const transport = planningState.transportation || {};
  const mode = String(transport.mode || '').toLowerCase();
  const lodging = planningState.lodging || {};
  const monthName = String(dates.travelMonth || '').trim().toLowerCase().slice(0, 3);
  const monthIndex = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(monthName);
  return {
    startDate: start, endDate: end, travelMonth: start ? Number(start.slice(5, 7)) : monthIndex >= 0 ? monthIndex + 1 : placeholderMonth, adults, children: children || null,
    // Departure city only as the traveler said it; never a guessed home airport.
    from: cleanPlace(transport.departureCity) || statedDeparture(statedStart, userMessage),
    drivingOwnVehicle: /^(drive|driving|road_trip|car|own_vehicle)$/.test(mode),
    flying: mode === 'fly' || mode === 'flying',
    rentalCar: transport.rentalCar === true ? true : transport.rentalCar === false ? false : null,
    lodgingBooked: lodging.booked === true,
    lodgingType: String(lodging.type || '').toLowerCase() || null,
    baseTown: cleanPlace(lodging.baseTown),
  };
}

const COUNT_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
/** Adult and child counts the traveler wrote as a number before "adults" or "kids"; nothing is inferred. */
function statedTravelers(userMessage) {
  const text = typeof userMessage === 'string' ? userMessage.toLowerCase() : '';
  const find = pattern => {
    const values = [...text.matchAll(pattern)].map(m => COUNT_WORDS[m[1]] ?? Number(m[1])).filter(n => Number.isInteger(n) && n >= 1 && n <= 20);
    return new Set(values).size === 1 ? values[0] : null;
  };
  const num = '(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)';
  return {
    adults: find(new RegExp(`\\b${num}\\s+adults?\\b`, 'g')),
    children: find(new RegExp(`\\b${num}\\s+(?:kids?|children|child)\\b`, 'g')),
  };
}

/** A departure place the planner passed, kept only when the traveler's own message names it. */
function statedDeparture(place, userMessage) {
  const clean = cleanPlace(place);
  if (!clean || typeof userMessage !== 'string') return null;
  const words = value => ` ${value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  return words(userMessage).includes(words(clean.split(',')[0])) ? clean : null;
}

function inSeason(airport, month) {
  return !Array.isArray(airport.months) || month == null || airport.months.includes(month);
}

/**
 * Lodging towns to search, main gateway first. When NPS entrance data says which
 * side of the park a town is on (utils/gatewaySides), a town on a side not yet listed comes before a
 * second town on the same side, so a park with gateways on opposite sides
 * (Glacier, Yellowstone) never offers three towns on one side only.
 */
function lodgingTowns(gateway, townSides = {}) {
  const towns = Array.isArray(gateway?.towns) ? gateway.towns : [];
  const sides = townSides || {};
  if (!Object.keys(sides).length) return towns.slice(0, MAX_LODGING_TOWNS);
  const seen = new Set();
  const first = [];
  const rest = [];
  for (const town of towns) {
    const side = sides[town]?.side;
    if (side && !seen.has(side)) { seen.add(side); first.push(town); } else rest.push(town);
  }
  const picked = new Set([...first, ...rest].slice(0, MAX_LODGING_TOWNS));
  return towns.filter(town => picked.has(town)); // keep the catalog's order
}

/**
 * Gateway knowledge for a park. Curated entry first; any other national park
 * from the catalog falls back to the nearest large airports by straight-line
 * distance and a lodging search near the park.
 */
function gatewayFor({ parkCode, displayName, latitude, longitude }) {
  const curated = PARK_GATEWAYS[String(parkCode || '').toLowerCase()];
  if (curated) return { ...curated, source: 'curated_gateways' };
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const airports = getNearestAirports(latitude, longitude, 3).map((airport, index) => ({
    code: airport.code, name: airport.name.replace(/\s*\([A-Z]{3}\)$/, ''), role: index === 0 ? 'primary' : 'alternative',
    note: 'Among the nearest large airports by straight-line distance; check which has flights that suit you',
  }));
  return { airports, towns: cleanPlace(displayName) ? [displayName] : [], access: 'drive', rentalCar: true,
    source: 'nearest_airports' };
}

/**
 * Build the search links a traveler can use for this trip. `categories` is what the
 * planner asked for; the trip context removes what does not apply (no flights or
 * rental car for travelers driving their own vehicle, no hotel search when lodging
 * is already booked or the traveler is camping).
 */
function buildTravelSearchLinks({ park, planningState = {}, requestedDates = null, categories = CATEGORIES, request = {},
  townSides = {} }) {
  const gateway = park ? gatewayFor(park) : null;
  if (!gateway) return null;
  const trip = tripContext(planningState, requestedDates, request);
  const wanted = new Set(categories.filter(c => CATEGORIES.includes(c)));
  const month = trip.travelMonth;
  const skipped = [];
  const airports = gateway.airports.filter(airport => {
    if (inSeason(airport, month)) return true;
    skipped.push({ code: airport.code, reason: 'no_seasonal_service_for_travel_month' });
    return false;
  });
  const result = {
    park: park.displayName || null,
    access: gateway.access,
    ...(gateway.note ? { accessNote: gateway.note } : {}),
    gatewaySource: gateway.source,
    tripDetailsUsed: {
      dates: trip.startDate ? { start: trip.startDate, end: trip.endDate } : null,
      // A month the traveler gave without dates: shown so they know it was read.
      // It picks seasonal airports; the searches themselves have no dates.
      month: trip.startDate ? null : (trip.travelMonth || null),
      adults: trip.adults, children: trip.children,
      departureCity: trip.from,
    },
    flights: [], lodging: [], rentalCars: [], omitted: [],
    note: 'Plain search links with the known trip details filled in. They show no prices, availability or bookings; the traveler checks those on the site.',
  };
  if (wanted.has('flights')) {
    if (trip.drivingOwnVehicle) result.omitted.push({ category: 'flights', reason: 'traveler_driving_own_vehicle' });
    else {
      for (const airport of airports.slice(0, MAX_FLIGHT_AIRPORTS)) {
        result.flights.push({ airportCode: airport.code, airportName: airport.name, role: airport.role, note: airport.note,
          ...(airport.months ? { seasonalService: true } : {}),
          searchUrl: flightSearchUrl({ to: airport.code, from: trip.from, departDate: trip.startDate, returnDate: trip.endDate,
            adults: trip.adults, children: trip.children }) });
      }
      if (!trip.from) result.flights.forEach(f => { f.departureCity = 'not_given'; });
    }
  }
  if (wanted.has('lodging')) {
    if (trip.lodgingBooked) result.omitted.push({ category: 'lodging', reason: 'lodging_already_booked' });
    else if (/camp/.test(trip.lodgingType || '')) result.omitted.push({ category: 'lodging', reason: 'traveler_camping' });
    else {
      const towns = trip.baseTown ? [trip.baseTown] : lodgingTowns(gateway, townSides);
      const checkout = trip.startDate && trip.endDate && trip.endDate > trip.startDate ? trip.endDate : null;
      for (const town of towns) {
        const stay = { place: town, checkin: checkout ? trip.startDate : null, checkout,
          adults: trip.adults, children: trip.children };
        const url = hotelSearchUrl(stay);
        // Same town, same filled-in details: a hotel search and a vacation-rental search.
        const airbnbUrl = airbnbSearchUrl(stay);
        const side = trip.baseTown ? null : townSides?.[town];
        if (url) result.lodging.push({ place: town, ...(trip.baseTown ? { travelerChoice: true } : {}),
          ...(side?.note ? { side: side.note } : {}), searchUrl: url,
          ...(airbnbUrl ? { airbnbSearchUrl: airbnbUrl } : {}) });
      }
    }
  }
  if (wanted.has('rental_car')) {
    const reason = trip.drivingOwnVehicle ? 'traveler_driving_own_vehicle'
      : trip.rentalCar === false ? 'traveler_said_no_rental_car'
        : gateway.rentalCar === false && trip.rentalCar !== true ? 'not_needed_for_this_park' : null;
    if (reason) result.omitted.push({ category: 'rental_car', reason });
    else {
      // One car search for each airport offered for flights, so an airport
      // suggested for one side of a park (Great Falls for Glacier's east side)
      // has a car search too. An airport with no rental cars (Merced) gets none.
      for (const airport of airports.slice(0, MAX_FLIGHT_AIRPORTS).filter(a => a.rentalCar !== false)) {
        result.rentalCars.push({ airportCode: airport.code, airportName: airport.name,
          searchUrl: carSearchUrl({ airport: airport.code, pickup: trip.startDate, dropoff: trip.endDate }) });
      }
    }
  }
  if (skipped.length && wanted.has('flights')) result.omitted.push(...skipped.map(s => ({ category: 'flights', airportCode: s.code, reason: s.reason })));
  return result;
}

module.exports = { CATEGORIES, buildTravelSearchLinks, gatewayFor, lodgingTowns, tripContext, flightSearchUrl, hotelSearchUrl, airbnbSearchUrl, carSearchUrl };

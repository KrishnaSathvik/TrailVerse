'use strict';
const parkCatalog = require('../../../../next-frontend/src/data/park-slugs.json');
const { isNationalParkRecord } = require('../nationalParks');
const { PARK_GATEWAYS } = require('../../data/parkGateways');
const { buildTravelSearchLinks, flightSearchUrl, hotelSearchUrl, carSearchUrl, tripContext, gatewayFor } = require('../travelSearchLinks');

const nationalParks = parkCatalog.filter(isNationalParkRecord);
const dated = {
  dates: { startDate: '2027-07-12', endDate: '2027-07-17', durationDays: 6 },
  travelers: { adults: 2, children: 1 },
  transportation: { mode: 'fly', departureCity: 'Chicago' },
};

describe('park catalog coverage', () => {
  test('the catalog, not a hardcoded count, decides which parks get links', () => {
    expect(nationalParks.length).toBeGreaterThan(60);
    for (const park of nationalParks) {
      const links = buildTravelSearchLinks({ park: { parkCode: park.parkCode, displayName: park.fullName } });
      expect(links).not.toBeNull();
      expect(links.flights.length + links.lodging.length).toBeGreaterThan(0);
    }
  });

  test('every curated gateway belongs to a national park in the catalog and is well formed', () => {
    const codes = new Set(nationalParks.map(p => p.parkCode));
    for (const [code, gateway] of Object.entries(PARK_GATEWAYS)) {
      expect(codes.has(code)).toBe(true);
      expect(gateway.airports.length).toBeGreaterThan(0);
      for (const airport of gateway.airports) {
        expect(airport.code).toMatch(/^[A-Z]{3}$/);
        expect(['primary', 'alternative', 'regional']).toContain(airport.role);
        expect(airport.note).not.toMatch(/\b\d+(\.\d+)?\s*(hours?|hrs?|minutes?|min)\b/i);
      }
      expect(gateway.towns.length).toBeGreaterThan(0);
      expect(['drive', 'boat', 'fly_in', 'island', 'urban']).toContain(gateway.access);
      expect(typeof gateway.rentalCar).toBe('boolean');
    }
  });

  test('a newly designated park with no curated entry falls back to the nearest large airports', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'newp', displayName: 'Newpark National Park', latitude: 36.1, longitude: -112.1 } });
    expect(links.gatewaySource).toBe('nearest_airports');
    expect(links.flights).toHaveLength(3);
    expect(links.flights[0].note).toMatch(/straight-line/);
    expect(links.lodging[0].place).toBe('Newpark National Park');
  });

  test('a park with neither a curated entry nor coordinates gets no links', () => {
    expect(gatewayFor({ parkCode: 'none', displayName: 'Nowhere' })).toBeNull();
  });
});

describe('link formats', () => {
  test('Google Flights carries destination, origin, dates and passengers only when known', () => {
    expect(flightSearchUrl({ to: 'BZN', from: 'Chicago', departDate: '2027-07-12', returnDate: '2027-07-18', adults: 2, children: 1 }))
      .toBe('https://www.google.com/travel/flights?q=Flights%20to%20BZN%20from%20Chicago%20on%202027-07-12%20through%202027-07-18%20for%202%20adults%20and%201%20child&hl=en&curr=USD');
    expect(flightSearchUrl({ to: 'EYW' })).toBe('https://www.google.com/travel/flights?q=Flights%20to%20EYW&hl=en&curr=USD');
    expect(flightSearchUrl({ to: 'bzn' })).toBeNull();
  });
  test('Booking.com carries dates only as a pair, and travelers when known', () => {
    expect(hotelSearchUrl({ place: 'Springdale, Utah', checkin: '2027-05-10', checkout: '2027-05-13', adults: 2 }))
      .toBe('https://www.booking.com/searchresults.html?ss=Springdale%2C%20Utah%2C%20United%20States&checkin=2027-05-10&checkout=2027-05-13&group_adults=2&no_rooms=1&lang=en-us');
    expect(hotelSearchUrl({ place: 'Springdale, Utah', checkin: '2027-05-10' })).not.toMatch(/checkin/);
    expect(hotelSearchUrl({ place: '<script>' })).toBeNull();
  });
  test('rental car searches use KAYAK with both dates and Expedia without', () => {
    expect(carSearchUrl({ airport: 'BZN', pickup: '2027-07-12', dropoff: '2027-07-18' })).toBe('https://www.kayak.com/cars/BZN/2027-07-12/2027-07-18');
    expect(carSearchUrl({ airport: 'ITO' })).toBe('https://www.expedia.com/carsearch?locn=ITO');
  });
});

describe('trip context', () => {
  test('never assumes a departure city: a derived home airport alone is not used', () => {
    expect(tripContext({ transportation: { departureAirportCode: 'ORD', airport: 'ORD' } }).from).toBeNull();
    const links = buildTravelSearchLinks({ park: { parkCode: 'yell', displayName: 'Yellowstone' }, planningState: { transportation: { departureAirportCode: 'ORD' } } });
    expect(links.flights.every(f => !/from/.test(decodeURIComponent(f.searchUrl)))).toBe(true);
    expect(links.flights[0].departureCity).toBe('not_given');
  });
  test('undated trips get no invented dates', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'havo', displayName: 'Hawaii Volcanoes' } });
    const all = [...links.flights, ...links.lodging, ...links.rentalCars].map(l => decodeURIComponent(l.searchUrl)).join(' ');
    expect(all).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(links.rentalCars[0].searchUrl).toBe('https://www.expedia.com/carsearch?locn=ITO');
    expect(links.tripDetailsUsed.dates).toBeNull();
  });
  test('a start date and trip length give the end date; travelers fill every search', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'zion', displayName: 'Zion' },
      planningState: { dates: { startDate: '2027-05-10', durationDays: 3 }, travelers: { count: 4, childrenCount: 2 } } });
    expect(links.tripDetailsUsed).toMatchObject({ dates: { start: '2027-05-10', end: '2027-05-12' }, adults: 2, children: 2 });
    expect(links.lodging[0].searchUrl).toContain('checkin=2027-05-10&checkout=2027-05-12&group_adults=2&group_children=2');
    expect(links.rentalCars[0].searchUrl).toBe('https://www.kayak.com/cars/LAS/2027-05-10/2027-05-12');
  });
  test('Yellowstone in July uses the traveler details and keeps the summer-only West Yellowstone airport', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'yell', displayName: 'Yellowstone' }, planningState: dated });
    expect(links.flights.map(f => f.airportCode)).toEqual(['BZN', 'JAC', 'WYS']);
    expect(decodeURIComponent(links.flights[0].searchUrl)).toContain('Flights to BZN from Chicago on 2027-07-12 through 2027-07-17 for 2 adults and 1 child');
  });
  test('a seasonal airport is left out in a month it has no service', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'yell', displayName: 'Yellowstone' }, planningState: { dates: { travelMonth: 'January' } } });
    expect(links.flights.map(f => f.airportCode)).not.toContain('WYS');
    expect(links.omitted).toContainEqual({ category: 'flights', airportCode: 'WYS', reason: 'no_seasonal_service_for_travel_month' });
  });
});

describe('contextual categories', () => {
  test('a traveler driving their own vehicle gets no flights or rental car', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'acad', displayName: 'Acadia' }, planningState: { transportation: { mode: 'drive' } } });
    expect(links.flights).toEqual([]); expect(links.rentalCars).toEqual([]);
    expect(links.omitted).toEqual(expect.arrayContaining([{ category: 'flights', reason: 'traveler_driving_own_vehicle' },
      { category: 'rental_car', reason: 'traveler_driving_own_vehicle' }]));
    expect(links.lodging.length).toBeGreaterThan(0);
  });
  test('booked lodging and camping skip the hotel search; a chosen base town is the only search', () => {
    expect(buildTravelSearchLinks({ park: { parkCode: 'zion' }, planningState: { lodging: { booked: true } } }).lodging).toEqual([]);
    expect(buildTravelSearchLinks({ park: { parkCode: 'zion' }, planningState: { lodging: { type: 'camping' } } }).lodging).toEqual([]);
    const base = buildTravelSearchLinks({ park: { parkCode: 'zion' }, planningState: { lodging: { baseTown: 'Hurricane, Utah' } } });
    expect(base.lodging).toEqual([expect.objectContaining({ place: 'Hurricane, Utah', travelerChoice: true })]);
  });
  test('only requested categories are built', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'yose' }, categories: ['flights'] });
    expect(links.flights.length).toBeGreaterThan(0); expect(links.lodging).toEqual([]); expect(links.rentalCars).toEqual([]);
  });
  test.each([['drto', 'EYW'], ['gaar', 'FAI'], ['katm', 'ANC'], ['glba', 'JNU'], ['viis', 'STT'], ['npsa', 'PPG']])(
    '%s is reached by boat or plane: flights to %s, no rental car unless the traveler wants one', (code, airport) => {
      const links = buildTravelSearchLinks({ park: { parkCode: code } });
      expect(links.flights[0].airportCode).toBe(airport);
      expect(links.rentalCars).toEqual([]);
      expect(links.accessNote).toBeTruthy();
      expect(buildTravelSearchLinks({ park: { parkCode: code }, planningState: { transportation: { rentalCar: true } } }).rentalCars.length).toBeGreaterThan(0);
    });
  test('a traveler who said no rental car gets none', () => {
    expect(buildTravelSearchLinks({ park: { parkCode: 'zion' }, planningState: { transportation: { rentalCar: false } } }).rentalCars).toEqual([]);
  });
  test.each(['yell', 'zion', 'yose', 'acad', 'dena', 'drto', 'havo'])('%s links contain no price or availability claim', code => {
    const links = buildTravelSearchLinks({ park: { parkCode: code }, planningState: dated });
    expect(JSON.stringify(links)).not.toMatch(/\$\d|available rooms|in stock|confirmed/i);
  });
});

describe('details from this request', () => {
  test('structured adults and children fill the searches before memory admits them', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'yell' }, planningState: { dates: { startDate: '2027-07-12', endDate: '2027-07-15' } },
      request: { formData: { adults: 2, children: 1, groupSize: 3, hasKids: true } } });
    expect(links.tripDetailsUsed).toMatchObject({ adults: 2, children: 1 });
    expect(links.lodging[0].searchUrl).toContain('group_adults=2&group_children=1');
  });
  test('a departure city is used only when the traveler\'s own message names it', () => {
    const named = buildTravelSearchLinks({ park: { parkCode: 'yell' }, request: { userMessage: "We're flying from Chicago.", statedStart: 'Chicago, Illinois' } });
    expect(decodeURIComponent(named.flights[0].searchUrl)).toContain('from Chicago, Illinois');
    const guessed = buildTravelSearchLinks({ park: { parkCode: 'yell' }, request: { userMessage: 'Plan Yellowstone for us.', statedStart: 'Chicago' } });
    expect(decodeURIComponent(guessed.flights[0].searchUrl)).not.toContain('from');
  });
});

test('a month-only trip passed as the whole month gets no dates, but keeps its month for seasonal airports', () => {
  const links = buildTravelSearchLinks({ park: { parkCode: 'acad' }, requestedDates: { startDate: '2027-09-01', endDate: '2027-09-30' },
    planningState: { dates: { travelMonth: 'September' } } });
  expect(links.tripDetailsUsed.dates).toBeNull();
  expect(JSON.stringify(links)).not.toMatch(/2027-09/);
  const january = buildTravelSearchLinks({ park: { parkCode: 'yell' }, requestedDates: { startDate: '2027-01-01', endDate: '2027-01-31' } });
  expect(january.flights.map(f => f.airportCode)).not.toContain('WYS');
});

describe('traveler counts written in the message', () => {
  const zion = { parkCode: 'zion', displayName: 'Zion National Park' };
  const build = userMessage => buildTravelSearchLinks({ park: zion, planningState: {}, categories: ['lodging'],
    requestedDates: { startDate: '2027-04-20', endDate: '2027-04-22' }, request: { userMessage } });
  test('"for 2 adults and two kids" fills the search when memory has not admitted it yet', () => {
    const links = build('Plan 3 days in Zion for 2 adults and two kids.');
    expect(links.tripDetailsUsed).toMatchObject({ adults: 2, children: 2 });
    expect(links.lodging[0].searchUrl).toContain('group_adults=2&group_children=2');
  });
  test('no stated count, or two different counts, fills nothing', () => {
    expect(build('Plan a 3-day trip to Zion.').tripDetailsUsed.adults ?? null).toBeNull();
    expect(build('Either 2 adults or 3 adults are coming.').tripDetailsUsed.adults ?? null).toBeNull();
  });
  test('admitted memory still wins over the message', () => {
    const links = buildTravelSearchLinks({ park: zion, planningState: { travelers: { adults: 3 } }, categories: ['lodging'],
      request: { userMessage: 'for 2 adults' } });
    expect(links.tripDetailsUsed.adults).toBe(3);
  });
});

describe('which trip dates a search uses', () => {
  const yell = { parkCode: 'yell', displayName: 'Yellowstone National Park' };
  test('a date change asked for this turn wins over the saved trip dates', () => {
    const links = buildTravelSearchLinks({ park: yell, categories: ['lodging'],
      planningState: { dates: { startDate: '2027-07-12', endDate: '2027-07-15' } },
      requestedDates: { startDate: '2027-08-02', endDate: '2027-08-05' } });
    expect(links.tripDetailsUsed.dates).toEqual({ start: '2027-08-02', end: '2027-08-05' });
  });
  test('saved dates the traveler gave are kept even past three weeks', () => {
    const links = buildTravelSearchLinks({ park: yell, categories: ['flights'],
      planningState: { dates: { startDate: '2027-01-05', endDate: '2027-01-28' } } });
    expect(links.tripDetailsUsed.dates).toEqual({ start: '2027-01-05', end: '2027-01-28' });
    expect(links.flights.map(f => f.airportCode)).not.toContain('WYS');
  });
  test('a long span the planner passed is still treated as no dates', () => {
    const links = buildTravelSearchLinks({ park: yell, categories: ['lodging'],
      requestedDates: { startDate: '2027-06-01', endDate: '2027-07-20' } });
    expect(links.tripDetailsUsed.dates).toBeNull();
  });
  test('a placeholder this turn falls back to the saved trip dates', () => {
    const links = buildTravelSearchLinks({ park: yell, categories: ['lodging'],
      planningState: { dates: { startDate: '2027-09-10', durationDays: 4 } },
      requestedDates: { startDate: '2027-09-01', endDate: '2027-09-30' } });
    expect(links.tripDetailsUsed.dates).toEqual({ start: '2027-09-10', end: '2027-09-13' });
  });
  test('a start-only date that matches the saved trip keeps the saved end date', () => {
    const links = buildTravelSearchLinks({ park: yell, categories: ['lodging'],
      planningState: { dates: { startDate: '2027-07-12', endDate: '2027-07-17' } },
      requestedDates: { startDate: '2027-07-12' } });
    expect(links.tripDetailsUsed.dates).toEqual({ start: '2027-07-12', end: '2027-07-17' });
  });
});

describe('Airbnb search links', () => {
  const { airbnbSearchUrl } = require('../travelSearchLinks');
  test('every hotel search has a matching Airbnb search with the same details', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'zion', displayName: 'Zion' },
      planningState: { dates: { startDate: '2027-05-10', endDate: '2027-05-13' }, travelers: { adults: 2, children: 1 } } });
    expect(links.lodging.length).toBeGreaterThan(0);
    for (const stay of links.lodging) {
      expect(stay.airbnbSearchUrl).toMatch(/^https:\/\/www\.airbnb\.com\/s\/homes\?/);
      expect(stay.airbnbSearchUrl).toContain('checkin=2027-05-10&checkout=2027-05-13&adults=2&children=1');
      expect(decodeURIComponent(stay.airbnbSearchUrl)).toContain(`query=${stay.place}, United States`);
    }
  });
  test('undated and unknown travelers open the search without them', () => {
    expect(airbnbSearchUrl({ place: 'Springdale, Utah' }))
      .toBe('https://www.airbnb.com/s/homes?query=Springdale%2C%20Utah%2C%20United%20States');
    expect(airbnbSearchUrl({ place: '<script>' })).toBeNull();
  });
  test('camping and booked lodging get no Airbnb search either', () => {
    expect(buildTravelSearchLinks({ park: { parkCode: 'zion' }, planningState: { lodging: { type: 'camping' } } }).lodging).toEqual([]);
    expect(buildTravelSearchLinks({ park: { parkCode: 'zion' }, planningState: { lodging: { booked: true } } }).lodging).toEqual([]);
  });
});

describe('no home city given', () => {
  test('names the catalog airports and leaves the departure to the traveler', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'zion', displayName: 'Zion' }, planningState: {} });
    expect(links.flights.map(f => f.airportCode)).toEqual(['LAS', 'SGU', 'CDC']);
    expect(links.flights[0].airportName).toBe('Las Vegas');
    for (const flight of links.flights) {
      expect(flight.departureCity).toBe('not_given');
      const q = decodeURIComponent(new URL(flight.searchUrl).searchParams.get('q'));
      expect(q).toBe(`Flights to ${flight.airportCode}`);
      expect(flight).not.toHaveProperty('price');
      expect(flight).not.toHaveProperty('driveTime');
    }
  });

  test('dates and travelers fill in only when given, still with no departure city', () => {
    const links = buildTravelSearchLinks({
      park: { parkCode: 'zion', displayName: 'Zion' },
      planningState: { dates: { startDate: '2027-05-10', endDate: '2027-05-13' }, travelers: { adults: 2, children: 1 } },
    });
    const q = new URL(links.flights[0].searchUrl).searchParams.get('q');
    expect(q).toBe('Flights to LAS on 2027-05-10 through 2027-05-13 for 2 adults and 1 child');
    expect(q).not.toMatch(/ from /);
  });
});

describe('which side of the park each lodging town is on', () => {
  const { lodgingTowns } = require('../travelSearchLinks');
  const { deriveTownSides, direction } = require('../gatewaySides');
  const { PARK_GATEWAYS } = require('../../data/parkGateways');
  const ROMO = { parkCode: 'romo', displayName: 'Rocky Mountain National Park', latitude: 40.3556924, longitude: -105.6972879 };
  // NPS places records (coordinates as NPS lists them).
  const ENTRANCES = [
    { title: 'Beaver Meadows Entrance', latitude: '40.366', longitude: '-105.581',
      bodyText: 'The main entrance for visitors coming from Estes Park.' },
    { title: 'Grand Lake Entrance', latitude: '40.262', longitude: '-105.832', listingDescription: 'North of Grand Lake.' },
    { title: 'Bear Lake', latitude: '40.312', longitude: '-105.645', bodyText: 'Shuttles from Estes Park.' },
  ];

  test('a town gets the side of the NPS entrance that names it', () => {
    const sides = deriveTownSides({ park: ROMO, towns: PARK_GATEWAYS.romo.towns, places: ENTRANCES });
    expect(sides['Estes Park, Colorado']).toEqual({ side: 'east', entrance: 'Beaver Meadows Entrance',
      note: "East side, by the park's Beaver Meadows Entrance" });
    expect(sides['Grand Lake, Colorado'].side).toBe('west');
    const links = buildTravelSearchLinks({ park: ROMO, planningState: {}, categories: ['lodging'], townSides: sides });
    expect(links.lodging.map(l => l.side)).toEqual([
      "East side, by the park's Beaver Meadows Entrance", "West side, by the park's Grand Lake Entrance"]);
  });

  test('no entrance naming the town, or entrances pointing different ways, gives no side', () => {
    expect(deriveTownSides({ park: ROMO, towns: ['Lyons, Colorado'], places: ENTRANCES })).toEqual({});
    const split = [...ENTRANCES, { title: 'Wild Basin Entrance', latitude: '40.21', longitude: '-105.56',
      bodyText: 'Also reached from Grand Lake by a long drive.' }];
    expect(deriveTownSides({ park: ROMO, towns: ['Grand Lake, Colorado'], places: split })).toEqual({});
  });

  test('an entrance without coordinates, or at the park center, gives no side', () => {
    expect(deriveTownSides({ park: ROMO, towns: ['Estes Park, Colorado'],
      places: [{ title: 'Beaver Meadows Entrance', bodyText: 'From Estes Park.' }] })).toEqual({});
    expect(deriveTownSides({ park: ROMO, towns: ['Estes Park, Colorado'],
      places: [{ title: 'Center Entrance', latitude: '40.356', longitude: '-105.697', bodyText: 'From Estes Park.' }] }))
      .toEqual({});
    expect(deriveTownSides({ park: { latitude: '' }, towns: ['Estes Park, Colorado'], places: ENTRANCES })).toEqual({});
  });

  test('compass directions round to north, east, south or west', () => {
    expect(direction({ lat: 40, lon: -105 }, { lat: 40.2, lon: -105 }).side).toBe('north');
    expect(direction({ lat: 40, lon: -105 }, { lat: 40, lon: -104.7 }).side).toBe('east');
    expect(direction({ lat: 40, lon: -105 }, { lat: 39.95, lon: -105.4 }).side).toBe('west');
    expect(direction({ lat: 40, lon: -105 }, { lat: 39.8, lon: -105.1 }).side).toBe('south');
  });

  test('towns on a side not yet listed come before a second town on the same side', () => {
    const sides = { 'St. Mary, Montana': { side: 'east' }, 'West Glacier, Montana': { side: 'west' },
      'Whitefish, Montana': { side: 'west' } };
    expect(lodgingTowns(PARK_GATEWAYS.glac, sides)).toEqual(['West Glacier, Montana', 'St. Mary, Montana', 'Whitefish, Montana']);
  });

  test('without sides from NPS a park keeps its first three towns, and the catalog holds no side notes', () => {
    expect(lodgingTowns(PARK_GATEWAYS.glac)).toEqual(PARK_GATEWAYS.glac.towns.slice(0, 3));
    expect(lodgingTowns(PARK_GATEWAYS.glac)).toContain('St. Mary, Montana');
    for (const gateway of Object.values(PARK_GATEWAYS)) expect(gateway.townSides).toBeUndefined();
  });

  test('a base town the traveler chose carries no side note', () => {
    const links = buildTravelSearchLinks({ park: ROMO, planningState: { lodging: { baseTown: 'Estes Park, Colorado' } },
      categories: ['lodging'], townSides: { 'Estes Park, Colorado': { side: 'east', note: 'East side' } } });
    expect(links.lodging[0].side).toBeUndefined();
  });
});

describe('test report fixes, Dec 19', () => {
  test('a travel month given without dates is reported back', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'acad' }, planningState: { dates: { travelMonth: 'October' } } });
    expect(links.tripDetailsUsed.month).toBe(10);
    expect(links.tripDetailsUsed.dates).toBeNull();
    const dated = buildTravelSearchLinks({ park: { parkCode: 'acad' },
      planningState: { dates: { startDate: '2027-10-05', endDate: '2027-10-08' } } });
    expect(dated.tripDetailsUsed.month).toBeNull();
  });

  test('every airport offered for flights gets a car search, Great Falls for Glacier included', () => {
    const links = buildTravelSearchLinks({ park: { parkCode: 'glac' }, planningState: {} });
    expect(links.rentalCars.map(c => c.airportCode)).toEqual(links.flights.map(f => f.airportCode));
    expect(links.rentalCars.map(c => c.airportCode)).toContain('GTF');
  });
});

describe('audit fixes, Dec 19', () => {
  test('every NPS site name in the catalog, "&" included, can be a lodging search place', () => {
    for (const park of parkCatalog) {
      const gateway = gatewayFor({ parkCode: 'zzzz', displayName: park.fullName, latitude: 39, longitude: -77 });
      expect(gateway.towns).toEqual([park.fullName]);
    }
    expect(hotelSearchUrl({ place: 'Chesapeake & Ohio Canal National Historical Park' }))
      .toContain('ss=Chesapeake%20%26%20Ohio%20Canal');
  });
});

// Order follows the airports guide (next-frontend/src/data/planningGuides2027.js).
describe('small airports next to Arches, Canyonlands and Yosemite', () => {
  test.each([
    ['arch', ['CNY', 'GJT', 'SLC'], ['CNY', 'GJT', 'SLC'], 'GJT'],
    ['cany', ['CNY', 'GJT', 'SLC'], ['CNY', 'GJT', 'SLC'], 'GJT'],
    // Merced has no rental cars at the airport, so it gets no car search.
    ['yose', ['FAT', 'MCE', 'SFO'], ['FAT', 'SFO'], 'FAT'],
  ])('%s offers flights to %j and cars at %j, with %s still the main gateway', (code, airports, cars, main) => {
    const links = buildTravelSearchLinks({ park: { parkCode: code }, planningState: {} });
    expect(links.flights.map(f => f.airportCode)).toEqual(airports);
    expect(links.rentalCars.map(c => c.airportCode)).toEqual(cars);
    expect(links.flights.filter(f => f.role === 'primary').map(f => f.airportCode)).toEqual([main]);
  });

  test('both have flights all year, so no travel month drops them', () => {
    for (const [code, airport] of [['arch', 'CNY'], ['cany', 'CNY'], ['yose', 'MCE']]) {
      for (const travelMonth of ['January', 'April', 'July', 'October']) {
        const links = buildTravelSearchLinks({ park: { parkCode: code }, planningState: { dates: { travelMonth } } });
        expect(links.flights.map(f => f.airportCode)).toContain(airport);
      }
    }
  });

  test('only one airport per park is called the nearest', () => {
    for (const code of ['arch', 'cany', 'yose']) {
      expect(PARK_GATEWAYS[code].airports.filter(a => /nearest/i.test(a.note)).length).toBeLessThanOrEqual(1);
    }
  });
});

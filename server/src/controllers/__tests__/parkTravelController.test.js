'use strict';

jest.mock('../../services/npsService', () => {
  const parks = {
    zion: { parkCode: 'zion', fullName: 'Zion National Park', latitude: '37.29839254', longitude: '-113.0265138' },
    yose: { parkCode: 'yose', fullName: 'Yosemite National Park', latitude: '37.84883288', longitude: '-119.5571873' },
    jeff: { parkCode: 'jeff', fullName: 'Gateway Arch National Park', latitude: '38.6247', longitude: '-90.1848' },
  };
  return { getNpsService: () => ({
    getParkByCode: async code => parks[code] || null,
    getParkThingsToDoComplete: async code => (code === 'romo' ? [{ id: 'a' }, { id: 'b' }] : []),
    getParkPlacesEvidence: async code => ({
      isComplete: true,
      data: { places: code === 'yose' ? [
        { id: 'e1', title: 'Arch Rock Entrance', latitude: '37.6860748235', longitude: '-119.730975148',
          bodyText: '<p>Highway 140 from El Portal reaches the park here.</p>' },
      ] : [
        { id: 'p1', title: 'Bear Lake', url: 'https://www.nps.gov/places/bear-lake.htm', isOpenToPublic: '1',
          listingDescription: '<p>Bear Lake Road ends at the <b>Bear Lake</b> Trailhead.</p>',
          bodyText: '<p>Take a short walk &amp; enjoy the view.</p>', tags: ['bear lake'], amenities: ['Trailhead'],
          images: [{ url: 'big.jpg' }], relatedParks: [{ parkCode: 'romo', fullName: 'Rocky Mountain National Park' }] },
        { id: 'p2', title: 'Closed Spot', isOpenToPublic: '0' },
      ] },
    }),
  }) };
});

const { getParkBookingLinks, getParkLiveConditions, getParkThingsToDo, _test } = require('../parkTravelController');

function run(handler, req) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; },
    };
    handler(req, res, reject);
  });
}

describe('getParkBookingLinks', () => {
  test('builds the same search links the planner uses, with the traveler details given', async () => {
    const { status, body } = await run(getParkBookingLinks, {
      params: { parkCode: 'zion' },
      query: { start: '2027-05-10', end: '2027-05-13', adults: '2', from: 'Chicago', mode: 'fly' },
    });
    expect(status).toBe(200);
    expect(body.data.parkCode).toBe('zion');
    expect(body.data.flights.length).toBeGreaterThan(0);
    expect(body.data.flights[0].searchUrl).toContain('google.com/travel/flights');
    expect(decodeURIComponent(body.data.flights[0].searchUrl)).toContain('from Chicago on 2027-05-10 through 2027-05-13 for 2 adults');
    expect(body.data.lodging.length).toBeGreaterThan(0);
    expect(body.data.lodging[0].searchUrl).toContain('checkin=2027-05-10');
    expect(body.data.tripDetailsUsed.departureCity).toBe('Chicago');
  });

  test('never guesses a departure city, and drops flights and rental cars for a road trip', async () => {
    const undated = await run(getParkBookingLinks, { params: { parkCode: 'zion' }, query: {} });
    expect(undated.body.data.tripDetailsUsed.departureCity).toBeNull();
    expect(undated.body.data.flights.every(f => f.departureCity === 'not_given')).toBe(true);
    const drive = await run(getParkBookingLinks, { params: { parkCode: 'zion' }, query: { mode: 'drive' } });
    expect(drive.body.data.flights).toEqual([]);
    expect(drive.body.data.rentalCars).toEqual([]);
    expect(drive.body.data.omitted.map(o => o.category)).toEqual(expect.arrayContaining(['flights', 'rental_car']));
  });

  test('lodging towns named by an NPS entrance record get that side, others get none', async () => {
    const { body } = await run(getParkBookingLinks, { params: { parkCode: 'yose' }, query: { categories: 'lodging' } });
    const byTown = Object.fromEntries(body.data.lodging.map(l => [l.place, l.side]));
    expect(byTown['El Portal, California']).toBe("Southwest side, by the park's Arch Rock Entrance");
    expect(byTown['Mariposa, California']).toBeUndefined();
  });

  test('camping travelers get no hotel search', async () => {
    const { body } = await run(getParkBookingLinks, { params: { parkCode: 'zion' }, query: { lodging: 'camping' } });
    expect(body.data.lodging).toEqual([]);
  });

  test('a park outside the curated list falls back to its nearest airports', async () => {
    const { status, body } = await run(getParkBookingLinks, { params: { parkCode: 'jeff' }, query: {} });
    expect(status).toBe(200);
    expect(body.data.gatewaySource).toMatch(/curated_gateways|nearest_airports/);
    expect(body.data.flights.length).toBeGreaterThan(0);
  });

  test('unknown and malformed codes are rejected', async () => {
    expect((await run(getParkBookingLinks, { params: { parkCode: 'zzzz' }, query: {} })).status).toBe(404);
    expect((await run(getParkBookingLinks, { params: { parkCode: '../x' }, query: {} })).status).toBe(400);
  });

  test('month input accepts names and numbers', () => {
    expect(_test.monthName('July')).toBe('jul');
    expect(_test.monthName('7')).toBe('jul');
    expect(_test.monthName('13')).toBeNull();
  });
});

describe('getParkLiveConditions', () => {
  test('only the trusted MCP server may spend search credits', async () => {
    const { status } = await run(getParkLiveConditions, { params: { parkCode: 'zion' }, query: { q: 'road' } });
    expect(status).toBe(403);
  });
});

describe('getParkThingsToDo', () => {
  test('returns the per-park NPS list', async () => {
    const { status, body } = await run(getParkThingsToDo, { params: { parkCode: 'ROMO' } });
    expect(status).toBe(200);
    expect(body.data).toHaveLength(2);
  });

  test('places are added only when asked for, slimmed to plain text', async () => {
    const plain = await run(getParkThingsToDo, { params: { parkCode: 'romo' }, query: {} });
    expect(plain.body.places).toBeUndefined();
    _test.placesCache.flushAll();
    const { status, body } = await run(getParkThingsToDo, { params: { parkCode: 'romo' }, query: { include: 'places' } });
    expect(status).toBe(200);
    expect(body.data).toHaveLength(2);
    expect(body.placesComplete).toBe(true);
    expect(body.places).toHaveLength(1); // the place closed to the public is left out
    expect(body.places[0]).toMatchObject({
      title: 'Bear Lake', amenities: ['Trailhead'],
      listingDescription: 'Bear Lake Road ends at the Bear Lake Trailhead.',
      bodyText: 'Take a short walk & enjoy the view.',
    });
    expect(body.places[0].images).toBeUndefined();
  });

  test('places keep their NPS coordinates as numbers', () => {
    expect(_test.slimPlace({ title: 'Beaver Meadows Entrance', latitude: '40.366', longitude: '-105.581' }))
      .toMatchObject({ latitude: 40.366, longitude: -105.581 });
    expect(_test.slimPlace({ title: 'No coords', latitude: '', longitude: null })).toMatchObject({ latitude: null, longitude: null });
  });

  test('malformed codes are rejected', async () => {
    const { status } = await run(getParkThingsToDo, { params: { parkCode: '../x' } });
    expect(status).toBe(400);
  });
});

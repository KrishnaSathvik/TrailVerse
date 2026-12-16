'use strict';
const { createTavilyEvidenceProvider } = require('../providers/tavilyEvidenceProvider');
const { createRidbEvidenceProvider } = require('../providers/ridbEvidenceProvider');
const { createEvidenceBroker } = require('../evidenceBrokerService');
const { createSimpleTravelTools } = require('../trailieTravelData');
const { verifiedResourcePage, resourceUrl } = require('../../utils/travelResourceLinks');
const { validateGuidanceLinks, stripUnverifiedLinks } = require('../../utils/itineraryReliability');
const { exportPublicPlan } = require('../../../../shared/publicPlanExport.cjs');
const NOW = new Date('2026-10-17T12:00:00Z');
const cases = [
 ['hotel', 'Harbor Hotel', 'Portland', 'https://harbor.example/reservations'],
 ['campground', 'Cedar Campground', 'Example National Park', 'https://www.recreation.gov/camping/campgrounds/123', 'ridb:facility:123'],
 ['permit', 'Summit Permits', 'Example National Park', 'https://www.recreation.gov/permits/456', 'ridb:facility:456'],
 ['shuttle', 'Valley Shuttle', 'Springdale', 'https://transit.example/schedule'],
 ['rental_car', 'Airport Rentals', 'Las Vegas', 'https://rental.example/reservations'],
 ['restaurant', 'River Cafe', 'Boston', 'https://cafe.example/reservations'],
 ['attraction', 'Harbor Museum', 'Boston', 'https://museum.example/tickets'],
 ['tour', 'Canyon Tours', 'Springdale', 'https://tours.example/book'],
];
function providerFor(resource, url, options = {}) {
 const title = `${resource.name} — ${resource.destination}`;
 const text = `${resource.name} in ${resource.destination}. Book reservations or tickets here. Rates from $180 are examples, not date-specific inventory.`;
 const client = { search: jest.fn(async () => ({ results: [{ title, url, content: text.repeat(4) }] })),
   extract: jest.fn(async () => ({ results: [{ url, raw_content: text }] })) };
 Object.assign(client, options);
 return { client, provider: createTavilyEvidenceProvider({ tavilyClient: client, now: () => NOW, stageRaw: async () => ({}) }) };
}
function request(resource) {
 return { entity: { entityId: 'place:test', displayName: resource.destination }, topic: 'local_business', webScope: { resource } };
}
test.each(cases.map(row => [...row.slice(0, 4), row[4] || null]))('%s exact link survives extraction, evidence, serialization and public export', async (kind, name, destination, url, facilityId) => {
 const resource = { kind, name, destination, facilityId };
 const { provider, client } = providerFor(resource, url);
 const req = provider.buildRequest(request(resource));
 const fetched = await provider.fetch(req);
 const rows = provider.normalize(fetched.raw, req, fetched.metadata);
 expect(rows).toHaveLength(1);
 expect(rows[0].claim.normalizedValue).toMatchObject({ resourceName: name, listingUrl: url, currentAvailability: null, price: null, availabilityDates: null });
 expect(rows[0].claim.normalizedValue.reservationUrl).toBe(kind === 'shuttle' ? null : url);
 expect(client.search).toHaveBeenCalledTimes(1); expect(client.extract).toHaveBeenCalledTimes(1);
 expect(fetched.providerAttempts).toBe(2);
 await provider.fetch(req); expect(client.search).toHaveBeenCalledTimes(1); expect(client.extract).toHaveBeenCalledTimes(1);
 const sections = [{ placement: 'after_plan', heading: 'Things to Know', markdown: `[${name}](${url}) — check availability directly.` }];
 expect(validateGuidanceLinks(sections, rows)).toEqual([]);
 const saved = JSON.parse(JSON.stringify({ days: [{ id: 'day-1', dayNumber: 1, stops: [] }], narrativeSections: sections }));
 expect(exportPublicPlan(saved).narrativeSections).toEqual(sections);
 expect(stripUnverifiedLinks(sections[0].markdown, rows)).toBe(sections[0].markdown);
});
test.each([
 { url: 'https://www.recreation.gov/permits/999' },
 { url: 'https://fake-recreation.gov/permits/456' },
 { url: 'https://www.recreation.gov/camping/campgrounds/456' },
 { _extractedText: 'Summit Permits in Another National Park. Book here.' },
 { _extractedText: 'Other Permits in Example National Park. Book here.' },
 { _extractedText: 'Summit Permits in Example National Park. Page not found.' },
 { extracted: false },
])('rejects mismatched or unverified resource %j', change => {
 const resource = { kind: 'permit', name: 'Summit Permits', destination: 'Example National Park', facilityId: 'ridb:facility:456' };
 expect(verifiedResourcePage({ url: 'https://www.recreation.gov/permits/456', title: 'Summit Permits', extracted: true,
   _extractedText: 'Summit Permits in Example National Park.', ...change }, resource)).toBeNull();
});
test.each(['http://hotel.example/book', 'https://127.0.0.1/book', 'https://user:pass@hotel.example/book', 'https://hotel.internal/book', 'javascript:alert(1)'])('unsafe resource %s cannot be followed', url => expect(resourceUrl(url)).toBeNull());
test('failed extraction does not turn a rich search snippet into a verified link', async () => {
 const resource = { kind: 'hotel', name: 'Harbor Hotel', destination: 'Portland' };
 const { provider } = providerFor(resource, 'https://hotel.example/book', { extract: async () => ({ results: [], failed_results: [{ error: '404' }] }) });
 const req = provider.buildRequest(request(resource));const fetched = await provider.fetch(req);
 expect(provider.normalize(fetched.raw, req, fetched.metadata)).toEqual([]);
});
function travel({ returnedUrl = '', returnedType = 'Campground', badId = false, maxProviderRequests } = {}) {
 const resource = { kind: returnedType === 'Permit' ? 'permit' : 'campground', name: 'Recorded Resource', destination: 'Example National Park' };
 const url = `https://www.recreation.gov/${resource.kind === 'permit' ? 'permits' : 'camping/campgrounds'}/${badId ? '999' : '123'}`;
 const web = providerFor(resource, url);
 const ridbClient = { getRecAreaFacilities: jest.fn(async () => ({ recArea: { RecAreaID: 'area', RecAreaName: resource.destination },
   facilities: [{ FacilityID: '123', FacilityName: resource.name, FacilityTypeDescription: returnedType, FacilityReservationURL: returnedUrl }] })) };
 const broker = createEvidenceBroker({ providers: [createRidbEvidenceProvider({ ridbClient, now: () => NOW }), web.provider], now: () => NOW,
   refreshHashSecret: 'offline-resource', recordRefreshEvent: async () => {}, acquireLease: async () => { throw Error('ephemeral only'); }, releaseLease: async () => {} });
 const tools = createSimpleTravelTools({ broker, now: () => NOW, maxProviderRequests,
   destinationResolver: async name => ({ entityId: 'nps:park:test', displayName: name }) });
 return { resource, web, ridbClient, tools, url };
}
test('a RIDB permit listing without a returned URL links its Recreation.gov listing page without a search', async () => {
 const h = travel({ returnedType: 'Permit' });
 const result = await h.tools.execute('read_travel', { destination: h.resource.destination, question: 'Where do I get the permit?', resources: [h.resource] }, { requestId: 'permit-id', userMessage: 'Where do I get the permit?' });
 expect(result.modelContext.resourceLinks).toEqual([expect.objectContaining({ resourceName: h.resource.name, resourceKind: 'permit',
   reservationUrl: 'https://www.recreation.gov/permits/123', linkKind: 'reservation', verification: 'recreation_gov_listing_id',
   currentAvailability: null, price: null })]);
 expect(h.web.client.search).not.toHaveBeenCalled();
 const sections = [{ placement: 'after_plan', heading: 'Things to Know', markdown: '[Recorded Resource](https://www.recreation.gov/permits/123): apply on Recreation.gov.' }];
 expect(validateGuidanceLinks(sections, result.evidence || [result.modelContext])).toEqual([]);
});
test.each(['Campground'])('missing RIDB %s URL uses one independently extracted matching resource', async returnedType => {
 const h = travel({ returnedType });
 const result = await h.tools.execute('read_travel', { destination: h.resource.destination, question: 'Where do I reserve?', resources: [h.resource, h.resource] }, { requestId: 'test', userMessage: 'Where do I reserve?' });
 expect(result.modelContext.resourceLinks).toHaveLength(1);
 expect(result.modelContext.resourceLinks[0]).toMatchObject({ listingUrl: h.url, facilityId: 'ridb:facility:123', currentAvailability: null });
 expect(h.ridbClient.getRecAreaFacilities).toHaveBeenCalledTimes(1);
 expect(h.web.client.search).toHaveBeenCalledTimes(1); expect(h.web.client.extract).toHaveBeenCalledTimes(1);
 // A campground RIDB can't link is looked up in the park's NPS campgrounds before a web search.
 expect(result.providerOutcomes.map(p => p.provider)).toEqual(['ridb', 'nps', 'tavily']);
});
test('returned RIDB reservation URL wins without a fallback search', async () => {
 const h = travel({ returnedUrl: 'https://www.recreation.gov/exact-returned-resource' });
 const result = await h.tools.execute('read_travel', { destination: h.resource.destination, question: 'Book?', resources: [h.resource] }, { requestId: 'returned', userMessage: 'Book?' });
 expect(result.modelContext.resourceLinks[0].reservationUrl).toBe('https://www.recreation.gov/exact-returned-resource');
 expect(h.web.client.search).not.toHaveBeenCalled();
});
test.each([{ badId: true }, { maxProviderRequests: 1 }])('unresolved fallback stays unknown without extra retries %j', async options => {
 const h = travel(options);
 const result = await h.tools.execute('read_travel', { destination: h.resource.destination, question: 'Book?', resources: [h.resource] }, { requestId: 'missing', userMessage: 'Book?' });
 expect(result.modelContext.resourceLinks).toEqual([]);
 expect(result.unresolved.some(r => r.reasonCode === 'resource_link_unverified')).toBe(true);
 expect(h.web.client.search.mock.calls.length).toBeLessThanOrEqual(1);
});
test('normal itinerary does not trigger resource searches', async () => {
 const h = travel();
 const result = await h.tools.execute('read_travel', { destination: h.resource.destination, question: 'Plan a visit', topics: ['activities'] }, { requestId: 'ordinary', userMessage: 'Plan a visit' });
 expect(result.modelContext.resourceLinks).toBeUndefined(); expect(h.ridbClient.getRecAreaFacilities).not.toHaveBeenCalled(); expect(h.web.client.search).not.toHaveBeenCalled();
});
test('unverified direct-answer hyperlinks are removed without a model repair', () => {
 for (const text of ['[Book](https://fake.example/book)', '<https://fake.example/book>', 'https://fake.example/book']) {
   expect(stripUnverifiedLinks(text, [])).not.toContain('https://fake.example');
 }
});

describe('travel booking search links through read_travel', () => {
 function bookingTools(entity = { entityId: 'nps:park:yell', displayName: 'Yellowstone National Park', latitude: 44.6, longitude: -110.5 }) {
  const broker = createEvidenceBroker({ providers: [], now: () => NOW, refreshHashSecret: 'offline-booking', recordRefreshEvent: async () => {},
    acquireLease: async () => { throw Error('ephemeral only'); }, releaseLease: async () => {} });
  return createSimpleTravelTools({ broker, now: () => NOW, destinationResolver: async () => entity });
 }
 const snapshot = { planningState: { dates: { startDate: '2027-07-12', endDate: '2027-07-17' }, travelers: { adults: 2 },
   transportation: { departureCity: 'Chicago' } } };
 test('returns plain search links the guard accepts, with no provider request and no prices', async () => {
  const tools = bookingTools();
  const result = await tools.execute('read_travel', { destination: 'Yellowstone National Park', question: 'How do we get there and where do we stay?',
    booking: ['flights', 'lodging', 'rental_car'] }, { requestId: 'booking', userMessage: 'How do we get there?', snapshot });
  const links = result.modelContext.travelSearchLinks;
  expect(links.flights[0]).toMatchObject({ airportCode: 'BZN', role: 'primary' });
  expect(links.lodging[0].searchUrl).toContain('booking.com/searchresults.html?ss=West%20Yellowstone');
  expect(links.rentalCars[0].searchUrl).toBe('https://www.kayak.com/cars/BZN/2027-07-12/2027-07-17');
  expect(result.modelContext.facts.some(f => f.topic === 'travel_booking')).toBe(false);
  expect(result.providerAttemptCount).toBe(0);
  const markdown = `Fly into Bozeman: [flights](${links.flights[0].searchUrl}), [stays in West Yellowstone](${links.lodging[0].searchUrl}), [rental cars](${links.rentalCars[0].searchUrl}).`;
  const sections = [{ placement: 'after_plan', heading: 'Things to Know', markdown }];
  expect(validateGuidanceLinks(sections, result.evidence)).toEqual([]);
  expect(stripUnverifiedLinks(markdown, result.evidence)).toBe(markdown);
  expect(validateGuidanceLinks([{ ...sections[0], markdown: '[flights](https://www.google.com/travel/flights?q=Flights%20to%20WYS%20cheap)' }], result.evidence))
    .toEqual(['guidance_link_unsupported']);
 });
 test('skips an unknown booking category or malformed resource without dropping the read, and explains a destination outside the park catalog', async () => {
  const invalid = await bookingTools().execute('read_travel', { destination: 'Yellowstone', question: 'Cruises?', booking: ['cruise', 'flights'],
    resources: [{ kind: 'ferry', name: 'Yankee Freedom', destination: 'Key West' }, { kind: 'boat', name: 'X', destination: 'Y' }] }, { requestId: 'bad', userMessage: 'Cruises?' });
  expect(invalid.unresolved).toEqual(expect.arrayContaining([expect.objectContaining({ reasonCode: 'booking_category_dropped' }),
    expect.objectContaining({ reasonCode: 'resource_request_dropped' })]));
  expect(invalid.modelContext.travelSearchLinks.flights.length).toBeGreaterThan(0);
  const city = await bookingTools({ entityId: 'place:query:boston', displayName: 'Boston' })
    .execute('read_travel', { destination: 'Boston', question: 'Flights?', booking: ['flights'], topics: ['overview'] }, { requestId: 'city', userMessage: 'Flights?' });
  expect(city.modelContext.travelSearchLinks).toBeUndefined();
  expect(city.unresolved).toContainEqual(expect.objectContaining({ reasonCode: 'booking_links_need_park' }));
 });
});

describe('official reservation details kept for campgrounds and permits', () => {
 const { createNpsEvidenceProvider } = require('../providers/npsEvidenceProvider');
 const { listingDescription } = require('../providers/ridbEvidenceProvider');
 test('NPS campground evidence keeps the park\'s own reservation link and booking window text', async () => {
  const npsClient = { getParkCampgroundsEvidence: async () => ({ data: [{ id: 'c1', name: 'Upper Pines Campground',
    description: 'Valley campground.', reservationUrl: 'https://www.recreation.gov/camping/campgrounds/232447',
    reservationInfo: 'Reservations are available on the 15th of each month at 7 am Pacific time.', numberOfSitesReservable: '235',
    numberOfSitesFirstComeFirstServe: '0' }] }), getParkCampgrounds: async () => [] };
  const provider = createNpsEvidenceProvider({ npsClient, now: () => NOW });
  const req = provider.buildRequest({ topic: 'campgrounds', entity: { entityId: 'nps:park:yose', displayName: 'Yosemite' } });
  const fetched = await provider.fetch(req);
  const rows = provider.normalize(fetched.raw, req, fetched.metadata);
  const row = rows.find(r => r.claim.normalizedValue?.name === 'Upper Pines Campground');
  expect(row.claim.normalizedValue).toMatchObject({ reservationUrl: 'https://www.recreation.gov/camping/campgrounds/232447',
    reservationInfo: expect.stringContaining('7 am Pacific'), reservableSites: 235, firstComeFirstServedSites: 0 });
  expect(row.provenance.extractorVersion).toBe('nps-campgrounds-v1');
  expect(validateGuidanceLinks([{ markdown: '[Upper Pines](https://www.recreation.gov/camping/campgrounds/232447)' }], rows)).toEqual([]);
 });
 test('a RIDB listing description loses clock-time sentences that can lag the live listing page', () => {
  const text = listingDescription({ FacilityName: 'Half Dome Permits', FacilityDescription: '<p>Permits are required when the cables are up.</p><p>The daily lottery runs two days before, from midnight to 1 p.m. Pacific time.</p>' });
  expect(text).toContain('Permits are required when the cables are up.');
  expect(text).not.toMatch(/1 p\.?m|midnight/i);
  expect(text).toMatch(/see the current listing page/);
  expect(listingDescription({ FacilityName: 'Plain', FacilityDescription: 'No times here.' })).toBe('No times here.');
 });
});

describe('permit requests in the traveler\'s words', () => {
 function permitTools(facilities) {
  const ridbClient = { getRecAreaFacilities: jest.fn(async () => ({ recArea: { RecAreaID: 'area', RecAreaName: 'Yosemite National Park' }, facilities })) };
  const web = providerFor({ kind: 'permit', name: 'x', destination: 'y' }, 'https://example.com/none', { search: jest.fn(async () => ({ results: [] })) });
  const broker = createEvidenceBroker({ providers: [createRidbEvidenceProvider({ ridbClient, now: () => NOW }), web.provider], now: () => NOW,
    refreshHashSecret: 'offline-permit-words', recordRefreshEvent: async () => {}, acquireLease: async () => { throw Error('ephemeral only'); }, releaseLease: async () => {} });
  return createSimpleTravelTools({ broker, now: () => NOW, destinationResolver: async name => ({ entityId: 'nps:park:yose', displayName: name }) });
 }
 const halfDome = { FacilityID: '234652', FacilityName: 'Half Dome Permits', FacilityTypeDescription: 'Permit' };
 const wilderness = { FacilityID: '445859', FacilityName: 'Yosemite National Park Wilderness Permits', FacilityTypeDescription: 'Permit' };
 test('"Half Dome permit" finds the one listing named Half Dome Permits', async () => {
  const result = await permitTools([halfDome, wilderness]).execute('read_travel', { destination: 'Yosemite National Park', question: 'How do we get the permit?',
    resources: [{ kind: 'permit', name: 'Half Dome permit', destination: 'Yosemite National Park' }] }, { requestId: 'hd', userMessage: 'How do we get the permit?' });
  expect(result.modelContext.resourceLinks).toEqual([expect.objectContaining({ reservationUrl: 'https://www.recreation.gov/permits/234652' })]);
 });
 test('a request that fits more than one listing stays unlinked', async () => {
  const result = await permitTools([halfDome, { FacilityID: '999', FacilityName: 'Half Dome Backpacking Permits', FacilityTypeDescription: 'Permit' }])
    .execute('read_travel', { destination: 'Yosemite National Park', question: 'Permit?',
      resources: [{ kind: 'permit', name: 'Half Dome permit', destination: 'Yosemite National Park' }] }, { requestId: 'hd2', userMessage: 'Permit?' });
  expect(result.modelContext.resourceLinks).toEqual([]);
 });
});

describe('campground links when RIDB has no linkable listing', () => {
 const { createNpsEvidenceProvider } = require('../providers/npsEvidenceProvider');
 function campTools(facilities, npsCampgrounds) {
  const ridbClient = { getRecAreaFacilities: jest.fn(async () => ({ recArea: { RecAreaID: 'area', RecAreaName: 'Yosemite National Park' }, facilities })) };
  const npsClient = { getParkCampgroundsEvidence: jest.fn(async () => ({ data: npsCampgrounds })), getParkCampgrounds: async () => [] };
  const web = providerFor({ kind: 'campground', name: 'x', destination: 'y' }, 'https://example.com/none', { search: jest.fn(async () => ({ results: [] })) });
  const broker = createEvidenceBroker({ providers: [createRidbEvidenceProvider({ ridbClient, now: () => NOW }),
    createNpsEvidenceProvider({ npsClient, now: () => NOW }), web.provider], now: () => NOW,
    refreshHashSecret: 'offline-camp-words', recordRefreshEvent: async () => {}, acquireLease: async () => { throw Error('ephemeral only'); }, releaseLease: async () => {} });
  return { npsClient, tools: createSimpleTravelTools({ broker, now: () => NOW, destinationResolver: async name => ({ entityId: 'nps:park:yose', displayName: name }) }) };
 }
 const upperPines = { id: 'c1', name: 'Upper Pines Campground', description: 'Valley campground.',
   reservationUrl: 'https://www.recreation.gov/camping/campgrounds/232447', numberOfSitesReservable: '235' };
 const ask = { destination: 'Yosemite National Park', question: 'Where do we book camping?',
   resources: [{ kind: 'campground', name: 'Upper Pines Campground', destination: 'Yosemite National Park' }] };
 test('the park\'s own NPS reservation link is used when RIDB lists no such campground', async () => {
  const { tools } = campTools([{ FacilityID: '1', FacilityName: 'Glacier Point Road', FacilityTypeDescription: 'Facility' }], [upperPines]);
  const result = await tools.execute('read_travel', ask, { requestId: 'up1', userMessage: 'Where do we book camping?' });
  expect(result.modelContext.resourceLinks).toEqual([expect.objectContaining({
    reservationUrl: 'https://www.recreation.gov/camping/campgrounds/232447', verification: 'nps_reservation_url' })]);
 });
 test('a RIDB campground listing still comes first, and NPS is not read', async () => {
  const { tools, npsClient } = campTools([{ FacilityID: '232447', FacilityName: 'UPPER PINES', FacilityTypeDescription: 'Campground', Reservable: true }], [upperPines]);
  const result = await tools.execute('read_travel', ask, { requestId: 'up2', userMessage: 'Where do we book camping?' });
  expect(result.modelContext.resourceLinks).toEqual([expect.objectContaining({
    reservationUrl: 'https://www.recreation.gov/camping/campgrounds/232447', verification: 'recreation_gov_listing_id' })]);
  expect(npsClient.getParkCampgroundsEvidence).not.toHaveBeenCalled();
 });
 test('no NPS campground of that name leaves the campground unlinked', async () => {
  const { tools } = campTools([], [{ ...upperPines, name: 'Lower Pines Campground' }]);
  const result = await tools.execute('read_travel', ask, { requestId: 'up3', userMessage: 'Where do we book camping?' });
  expect(result.modelContext.resourceLinks).toEqual([]);
 });
});

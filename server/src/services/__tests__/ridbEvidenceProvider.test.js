'use strict';

const fs = require('fs');
const path = require('path');
const { createRidbEvidenceProvider } = require('../providers/ridbEvidenceProvider');

const NOW = new Date('2026-08-09T12:00:00.000Z');
const FIXTURE = JSON.parse(fs.readFileSync(
  path.join(__dirname, 'fixtures/ridb-yosemite-facilities.json'),
  'utf8'
));

function requirement(topic, overrides = {}) {
  return {
    requirementId: `req:wp5b:ridb:${topic}`,
    entity: {
      entityId: 'nps:park:yose',
      entityType: 'national_park',
      displayName: 'Yosemite National Park',
    },
    topic,
    evidenceTypes: topic === 'campgrounds' ? ['fact', 'relationship'] : ['fact', 'rule'],
    preferredProviders: ['ridb'],
    ...overrides,
  };
}

describe('WP5B RIDB evidence provider', () => {
  const listing = (facility, topic = 'campgrounds') => {
    const provider = createRidbEvidenceProvider({ ridbClient: {}, now: () => NOW });
    const request = provider.buildRequest(requirement(topic));
    const raw = { ...FIXTURE, facilities: [{ FacilityID: '123', FacilityName: 'Recorded listing', ...facility }] };
    const facts = provider.normalize(raw, request, { observedAt: NOW.toISOString() }).filter(row => row.evidenceType === 'fact');
    expect(facts.length).toBe(1);
    return facts[0];
  };

  test.each([
    ['Permit', 'https://www.recreation.gov/permits/123'],
    ['Ticket Facility', 'https://www.recreation.gov/ticket/facility/123'],
    ['Tour Ticket', 'https://www.recreation.gov/ticket/tour/123'],
  ])('a %s listing without a returned URL gets its Recreation.gov page from the listing ID', (FacilityTypeDescription, url) => {
    const fact = listing({ FacilityTypeDescription }, 'permits_reservations');
    expect(fact.source.url).toBe(url);
    expect(fact.claim.normalizedValue).toMatchObject({ reservationUrl: url, listingUrl: url, linkSource: 'listing_id',
      currentAvailability: null, listingExists: true });
    expect(fact.claim.qualifiers).toEqual(expect.arrayContaining(['listing_existence_only', 'availability_unknown']));
  });

  test('a timed-entry listing gets no link from its ID, only a URL RIDB returns', () => {
    expect(listing({ FacilityTypeDescription: 'Timed Entry' }, 'permits_reservations').claim.normalizedValue)
      .toMatchObject({ reservationUrl: null, linkSource: null });
    expect(listing({ FacilityTypeDescription: 'Timed Entry', FacilityReservationURL: 'https://www.recreation.gov/timed-entry/10086745' },
      'permits_reservations').claim.normalizedValue).toMatchObject({
      reservationUrl: 'https://www.recreation.gov/timed-entry/10086745', linkSource: 'provider_url' });
  });

  test('a campground gets a booking page from its ID only when RIDB marks it reservable', () => {
    expect(listing({ FacilityTypeDescription: 'Campground' }).claim.normalizedValue).toMatchObject({ reservationUrl: null, linkSource: null });
    expect(listing({ FacilityTypeDescription: 'Campground', Reservable: false }).source.url).toBeNull();
    const reservable = listing({ FacilityTypeDescription: 'Campground', Reservable: true });
    expect(reservable.claim.normalizedValue).toMatchObject({
      reservationUrl: 'https://www.recreation.gov/camping/campgrounds/123', linkSource: 'listing_id', currentAvailability: null });
  });

  test('no booking page for a listing RIDB marks as not reservable, an unknown type or an unusable ID', () => {
    expect(listing({ FacilityTypeDescription: 'Permit', Reservable: false }, 'permits_reservations').source.url).toBeNull();
    const provider = createRidbEvidenceProvider({ ridbClient: {}, now: () => NOW });
    const request = provider.buildRequest(requirement('permits_reservations'));
    const rows = provider.normalize({ ...FIXTURE, facilities: [
      { FacilityID: '124', FacilityName: 'Visitor center', FacilityTypeDescription: 'Facility' },
      { FacilityID: '../permits/9', FacilityName: 'Odd listing', FacilityTypeDescription: 'Permit' },
    ] }, request, { observedAt: NOW.toISOString() });
    for (const row of rows) expect(row.claim.normalizedValue.reservationUrl ?? null).toBeNull();
  });

  test('a URL RIDB returned wins over the listing-ID page', () => {
    const fact = listing({ FacilityTypeDescription: 'Permit', FacilityReservationURL: 'https://www.recreation.gov/permits/445856' }, 'permits_reservations');
    expect(fact.claim.normalizedValue).toMatchObject({ reservationUrl: 'https://www.recreation.gov/permits/445856', linkSource: 'provider_url' });
  });

  test('does not bind a different recreation area to the requested park', () => {
    const provider = createRidbEvidenceProvider({ ridbClient: {} });
    const request = provider.buildRequest(requirement('campgrounds'));
    expect(provider.normalize({ ...FIXTURE, recArea: { RecAreaID: '123', RecAreaName: 'Unrelated Park' } }, request)).toEqual([]);
  });

  test('separates a returned official listing from a reservation and rejects unsafe URLs', () => {
    const provider = createRidbEvidenceProvider({ ridbClient: {} });
    const request = provider.buildRequest(requirement('campgrounds'));
    const raw = { ...FIXTURE, facilities: [{ FacilityID: '123', FacilityTypeDescription: 'Campground',
      FacilityURL: 'https://www.nps.gov/yose/planyourvisit/camping.htm', FacilityReservationURL: 'javascript:alert(1)' }] };
    const fact = provider.normalize(raw, request).find(row => row.evidenceType === 'fact');
    expect(fact.claim.normalizedValue.reservationUrl).toBeNull();
    expect(fact.source.url).toBe(raw.facilities[0].FacilityURL);
  });
  test('supports park campground and permit requirements only', () => {
    const provider = createRidbEvidenceProvider({ ridbClient: {} });
    expect(provider.supports(requirement('campgrounds'))).toBe(true);
    expect(provider.supports(requirement('permits_reservations'))).toBe(true);
    expect(provider.supports(requirement('alerts_closures'))).toBe(false);
    expect(provider.supports({ ...requirement('campgrounds'), entity: { entityId: 'city:yosemite' } })).toBe(false);
  });

  test('coalesces campground and permit requirements onto one physical RIDB request', () => {
    const provider = createRidbEvidenceProvider({ ridbClient: {} });
    const campground = provider.buildRequest(requirement('campgrounds'));
    const permit = provider.buildRequest(requirement('permits_reservations'));

    expect(campground.dedupeKey).toBe('ridb|rec-area-facilities|yose');
    expect(permit.dedupeKey).toBe(campground.dedupeKey);
    expect(permit.publicCanonicalRequest).toEqual(campground.publicCanonicalRequest);
    expect(permit.publicCanonicalRequest).not.toHaveProperty('userId');
  });

  test('maps canonical rec-area and facility identities plus their relationships', async () => {
    const ridbClient = { getRecAreaFacilities: jest.fn().mockResolvedValue(FIXTURE) };
    const provider = createRidbEvidenceProvider({ ridbClient, now: () => NOW });
    const request = provider.buildRequest(requirement('campgrounds'));
    const fetched = await provider.fetch(request, { signal: new AbortController().signal });
    const candidates = provider.normalize(fetched.raw, request, fetched.metadata);

    expect(ridbClient.getRecAreaFacilities).toHaveBeenCalledTimes(1);
    expect(candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({
        topic: 'campgrounds',
        evidenceType: 'relationship',
        claim: expect.objectContaining({
          identity: 'ridb-rec-area:nps:park:yose:ridb:rec_area:2991',
          subjectId: 'nps:park:yose',
          objectId: 'ridb:rec_area:2991',
        }),
      }),
      expect.objectContaining({
        topic: 'campgrounds',
        evidenceType: 'fact',
        claim: expect.objectContaining({
          identity: 'ridb-facility:232447',
          subjectId: 'ridb:facility:232447',
          objectId: 'ridb:rec_area:2991',
          normalizedValue: expect.objectContaining({
            facilityId: 'ridb:facility:232447',
            recAreaId: 'ridb:rec_area:2991',
            name: 'Upper Pines',
          }),
        }),
      }),
    ]));
  });

  test('permit listing metadata never claims current availability', () => {
    const provider = createRidbEvidenceProvider({ ridbClient: {}, now: () => NOW });
    const request = provider.buildRequest(requirement('permits_reservations'));
    const candidates = provider.normalize(FIXTURE, request, { observedAt: FIXTURE.observedAt });
    const permit = candidates.find((candidate) => candidate.topic === 'permits_reservations');

    expect(permit).toMatchObject({
      evidenceType: 'fact',
      claim: {
        status: 'listing_only',
        normalizedValue: {
          facilityId: 'ridb:facility:10086745',
          listingExists: true,
          currentAvailability: null,
        },
      },
      quality: { authorityClass: 'official_structured' },
    });
    expect(JSON.stringify(permit)).not.toMatch(/"(?:available|hasAvailability)":true/i);
  });

  test('adapter imports no broker, store, model, or prompt code', () => {
    const source = fs.readFileSync(path.join(__dirname, '../providers/ridbEvidenceProvider.js'), 'utf8');
    expect(source).not.toMatch(/mongoose|models\/|evidenceStore|evidenceCoverage|factsService|prompt/i);
  });
});

describe('cached RIDB evidence from before listing-ID links', () => {
  const { evaluateEvidenceContractCompatibility, RIDB_EVIDENCE_EXTRACTOR_VERSION } = require('../../utils/evidenceContractVersions');
  test.each(['campgrounds', 'permits_reservations'])('a v1 %s row is a cache miss and a current row is not', topic => {
    const row = version => ({ topic, source: { provider: 'ridb' }, provenance: { extractorVersion: version } });
    expect(evaluateEvidenceContractCompatibility(row('ridb-evidence-v1'))).toEqual({ ok: false, reasonCode: 'candidate_schema_version_mismatch' });
    expect(evaluateEvidenceContractCompatibility(row(RIDB_EVIDENCE_EXTRACTOR_VERSION))).toEqual({ ok: true });
  });
  test('the provider stamps the current version', () => {
    const provider = createRidbEvidenceProvider({ ridbClient: {}, now: () => NOW });
    const request = provider.buildRequest(requirement('permits_reservations'));
    const rows = provider.normalize({ ...FIXTURE, facilities: [{ FacilityID: '9', FacilityName: 'P', FacilityTypeDescription: 'Permit' }] }, request);
    for (const row of rows) expect(row.provenance.extractorVersion).toBe(RIDB_EVIDENCE_EXTRACTOR_VERSION);
  });
});

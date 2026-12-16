'use strict';

const { recreationGovListingUrl } = require('../recreationGovUrls');
const ridbService = require('../../services/ridbService');

const BASE = 'https://www.recreation.gov';

describe('Recreation.gov page for a verified listing', () => {
  test.each([
    [{ FacilityID: '4675310', FacilityTypeDescription: 'Permit' }, `${BASE}/permits/4675310`],
    [{ FacilityID: 4675310, FacilityTypeDescription: 'Permit' }, `${BASE}/permits/4675310`],
    [{ FacilityID: '10089508', FacilityTypeDescription: 'Timed Entry' }, `${BASE}/timed-entry/10089508`],
    [{ FacilityID: '9', FacilityTypeDescription: 'Timed Entry', RecGovEntityType: 'tour', ParentFacilityID: '300' }, `${BASE}/ticket/facility/300`],
    [{ FacilityID: '233', FacilityTypeDescription: 'Ticket Facility' }, `${BASE}/ticket/facility/233`],
    [{ FacilityID: '77', FacilityTypeDescription: 'Tour Ticket' }, `${BASE}/ticket/tour/77`],
    [{ FacilityID: '77', FacilityTypeDescription: 'Tour Ticket', ParentFacilityID: '300', ParentFacilityType: 'facility' }, `${BASE}/ticket/facility/300`],
    [{ FacilityID: '232447', FacilityTypeDescription: 'Campground' }, `${BASE}/camping/campgrounds/232447`],
  ])('%j', (facility, url) => expect(recreationGovListingUrl(facility)).toBe(url));

  test('an unusable ID gives no page', () => {
    for (const FacilityID of [null, '', '12a', '../9', '1/2', ' ']) {
      expect(recreationGovListingUrl({ FacilityID, FacilityTypeDescription: 'Permit' })).toBeNull();
    }
  });

  test('an unknown type falls back to the permit page only when asked', () => {
    expect(recreationGovListingUrl({ FacilityID: '5', FacilityTypeDescription: 'Facility' })).toBe(`${BASE}/permits/5`);
    expect(recreationGovListingUrl({ FacilityID: '5', FacilityTypeDescription: 'Facility' }, { permitFallback: false })).toBeNull();
  });

  test('park details builds the same pages as before', () => {
    expect(ridbService._buildReservationUrl({ FacilityID: '4675310', FacilityTypeDescription: 'Permit' })).toBe(`${BASE}/permits/4675310`);
    expect(ridbService._buildReservationUrl({ FacilityID: '10089508', FacilityTypeDescription: 'Timed Entry' })).toBe(`${BASE}/timed-entry/10089508`);
  });
});

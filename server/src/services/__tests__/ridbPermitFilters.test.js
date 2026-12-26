'use strict';
/** Pinnacles and Theodore Roosevelt have no reservations of their own, and the text search returned other parks'. */
const facility = (FacilityID, FacilityName, FacilityTypeDescription = 'Timed Entry') => ({ FacilityID, FacilityName, FacilityTypeDescription });

describe('permits on park pages', () => {
  const load = (fullName, { recArea = [], search = [] }) => {
    const service = require('../ridbService');
    service._getParkInfo = async () => ({ fullName, stateCode: 'CA' });
    service.resolveRecAreaId = async () => (recArea.length ? '1' : null);
    service._getFacilitiesForRecArea = async () => recArea;
    service._searchFacilities = async () => search;
    service._searchRecGovReservations = async () => [];
    return service._fetchPermits('test');
  };

  test('a park does not list another park that only mentions its name', async () => {
    expect(await load('Pinnacles National Park', { search: [
      facility('1', 'CHIMNEY ROCK NATIONAL MONUMENT', 'Ticket Facility'), facility('2', 'Canyon Tours', 'Ticket Facility')] })).toEqual([]);
    const own = await load('Haleakalā National Park', { search: [facility('253731', 'Haleakala National Park Summit Sunrise Reservations', 'Ticket Facility')] });
    expect(own.map((permit) => permit.id)).toEqual(['253731']);
  });

  test('entry systems that parks have dropped are left out', async () => {
    const permits = await load('Rocky Mountain National Park', { recArea: [
      facility('10086910', 'Rocky Mountain National Park Timed Entry'), facility('10101917', 'Mount Rainier National Park Timed Entry Reservations')] });
    expect(permits.map((permit) => permit.id)).toEqual(['10086910']);
  });
});

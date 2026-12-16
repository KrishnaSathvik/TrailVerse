'use strict';

/**
 * Recreation.gov page for a listing that Recreation.gov's own data returned
 * (an RIDB facility or a Recreation.gov search result). The page is chosen from
 * the listing's verified ID and type; nothing here invents a listing, checks
 * availability or implies a price.
 *
 * Shared by park details (ridbService) and the Trailie planner's RIDB evidence,
 * so both show the same booking page for the same listing.
 */
const BASE = 'https://www.recreation.gov';
const LISTING_ID = /^\d{1,12}$/;

function listingId(value) {
  const id = String(value ?? '').trim();
  return LISTING_ID.test(id) ? id : null;
}

/**
 * @param {{ FacilityID: string|number, FacilityTypeDescription?: string, RecGovEntityType?: string,
 *   ParentFacilityID?: string|number|null, ParentFacilityType?: string|null }} facility
 * @param {{ permitFallback?: boolean }} [options] permitFallback: unknown types go to the permit page
 *   (park details' long-standing behaviour for listings already filtered to permit-like types).
 * @returns {string|null}
 */
function recreationGovListingUrl(facility, { permitFallback = true } = {}) {
  const id = listingId(facility?.FacilityID);
  if (!id) return null;
  const type = String(facility.FacilityTypeDescription || '').trim().toLowerCase();
  const entityType = String(facility.RecGovEntityType || '').trim().toLowerCase();
  const parentId = listingId(facility.ParentFacilityID);

  if (type === 'campground') return `${BASE}/camping/campgrounds/${id}`;
  if (type === 'timed entry') {
    if (entityType === 'tour' && parentId) return `${BASE}/ticket/facility/${parentId}`;
    return `${BASE}/timed-entry/${id}`;
  }
  if (type === 'ticket facility' || entityType === 'ticketfacility') return `${BASE}/ticket/facility/${id}`;
  if (type === 'tour ticket' || entityType === 'tour') {
    if (parentId && facility.ParentFacilityType === 'facility') return `${BASE}/ticket/facility/${parentId}`;
    return `${BASE}/ticket/tour/${id}`;
  }
  if (type === 'permit' || permitFallback) return `${BASE}/permits/${id}`;
  return null;
}

module.exports = { recreationGovListingUrl };

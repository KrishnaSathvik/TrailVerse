import { parkToSlug } from '@/utils/parkSlug';
import parkSlugsData from '@/data/park-slugs.json';
import { getApiBaseUrl } from '@/lib/apiBase';
import { filterNationalParks } from '@/lib/nationalParks';
import { withCurrentParkName } from '@/lib/redesignatedParks.mjs';

/** Park HTML shell ISR — explore tabs, alerts, weather, and permits refresh on the client. */
export const PARK_PAGE_REVALIDATE_SECONDS = 7 * 24 * 60 * 60;

export async function getAllParkCodes() {
  // National parks only (subset of the prebuild slug list)
  return filterNationalParks(parkSlugsData).map((p) => p.parkCode);
}

export async function getAllParkSlugs() {
  return parkSlugsData.map((park) => ({
    code: park.parkCode,
    slug: parkToSlug(park.fullName),
    fullName: park.fullName,
  }));
}

export async function getParkDetailsBySlug(slug) {
  const slugs = await getAllParkSlugs();
  const match = slugs.find((p) => p.slug === slug);
  if (!match) return null;
  return getParkDetails(match.code);
}

export async function getParkDetails(parkCode) {
  if (!parkSlugsData.some(park => park.parkCode === parkCode)) return null;
  try {
    // Kept for a week, across deploys too. After a server change to what it holds (alerts, permits), raise v.
    const res = await fetch(`${getApiBaseUrl()}/parks/${parkCode}/details?v=2`, {
      next: { revalidate: PARK_PAGE_REVALIDATE_SECONDS, tags: ['park-details'] },
    });

    if (!res.ok) {
      if (res.status === 404) return null;
      // A transient API error must not replace a valid ISR page with a cached 404.
      throw new Error(`Failed to fetch park details for ${parkCode}: ${res.status}`);
    }

    const json = await res.json();
    const data = json.data;
    return data?.park ? { ...data, park: withCurrentParkName(data.park) } : data;
  } catch (error) {
    console.error(`Error fetching park details for ${parkCode}:`, error);
    throw error;
  }
}

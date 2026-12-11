import parkSlugsData from '@/data/park-slugs.json';
import { parkToSlug } from '@/utils/parkSlug';

const codeToSlug = new Map(
  parkSlugsData
    .filter((park) => park.parkCode && park.fullName)
    .map((park) => [park.parkCode.toLowerCase(), parkToSlug(park.fullName)])
);
const knownSlugs = new Set(codeToSlug.values());

/** Slug for a park URL segment that may be a slug or an NPS park code. */
function normalizeParkSegment(segment) {
  if (!segment) return null;
  const value = decodeURIComponent(String(segment)).toLowerCase();
  if (knownSlugs.has(value)) return value;
  return codeToSlug.get(value) || null;
}

/** Park slugs an NPS "things to do" activity belongs to, in NPS order. */
export function activityParkSlugs(activity) {
  const related = Array.isArray(activity?.relatedParks) ? activity.relatedParks : [];
  const slugs = [];
  for (const park of related) {
    const slug = (park?.parkCode && codeToSlug.get(String(park.parkCode).toLowerCase()))
      || (park?.fullName && parkToSlug(park.fullName));
    if (slug && knownSlugs.has(slug) && !slugs.includes(slug)) slugs.push(slug);
  }
  return slugs;
}

export function activityPath(parkSlug, activityId) {
  return `/parks/${parkSlug}/activity/${activityId}`;
}

/**
 * Decide the URL an activity page should live at.
 *
 * - canonicalPath: one URL per activity (its first related park), so the same
 *   activity listed under several parks does not create duplicates.
 * - redirectPath: set only when the requested park segment is a short code,
 *   an unknown park, or a park the activity does not belong to. Activities
 *   reached from a park they belong to render in place, as before.
 */
export function resolveActivityUrl(requestedSegment, activity, activityId) {
  const slugs = activityParkSlugs(activity);
  const requestedSlug = normalizeParkSegment(requestedSegment);
  const requestedRaw = requestedSegment ? decodeURIComponent(String(requestedSegment)) : '';

  if (slugs.length === 0) {
    // NPS gave no park list: keep the page where it is, normalizing codes to slugs.
    const slug = requestedSlug || requestedRaw;
    return {
      canonicalPath: activityPath(slug, activityId),
      redirectPath: requestedSlug && requestedSlug !== requestedRaw ? activityPath(requestedSlug, activityId) : null,
    };
  }

  const canonicalPath = activityPath(slugs[0], activityId);
  if (requestedSlug && slugs.includes(requestedSlug)) {
    return {
      canonicalPath,
      redirectPath: requestedSlug !== requestedRaw ? activityPath(requestedSlug, activityId) : null,
    };
  }
  return { canonicalPath, redirectPath: canonicalPath };
}

/**
 * Parks that Congress has renamed but that the NPS API still returns under the old name.
 *
 * Classification, page addresses and counts all read `fullName` and `designation` from
 * the NPS record, so the record is corrected where it comes in.
 * An entry only acts while the record still carries the old values. Once NPS updates
 * it, the entry does nothing and can be deleted.
 *
 * Keep in step with server/src/utils/redesignatedParks.js. The site needs its own copy
 * because the prebuild script and the park pages can read an answer that the server gave,
 * or that was cached, before the rename. A .mjs file, so plain Node can import it too.
 */
export const REDESIGNATED_PARKS = {
  // Signed December 30, 2026: nps.gov/ocmu/learn/redesignation-faq.htm (65th national park)
  ocmu: {
    from: { fullName: 'Ocmulgee Mounds National Historical Park', designation: 'National Historical Park' },
    to: { fullName: 'Ocmulgee Mounds National Park', designation: 'National Park' },
  },
};

/** The record under its current name, or the same object when there is nothing to change. */
export function withCurrentParkName(park) {
  const rename = REDESIGNATED_PARKS[String(park?.parkCode || '').toLowerCase()];
  if (!rename) return park;
  const { from, to } = rename;
  if (park.fullName !== from.fullName && park.designation !== from.designation) return park;

  // The old name is also in the record's own text (description, hours, directions)
  const renamed = JSON.parse(JSON.stringify(park).replaceAll(from.fullName, to.fullName));
  if (renamed.designation === from.designation) renamed.designation = to.designation;
  return renamed;
}

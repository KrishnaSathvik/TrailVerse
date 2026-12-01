'use strict';

/**
 * Export every park's official NPS activity/topic names for the welcome-chip
 * coverage check (next-frontend/src/lib/__tests__/parkStarterPrompts.live.test.js).
 *
 * Needs NPS_API_KEY and network access to developer.nps.gov. Writes only public
 * NPS fields: parkCode, fullName, designation, activity names, topic names.
 *
 *   node scripts/export-park-tags-snapshot.js /tmp/park-tags.json
 *   cd ../next-frontend && PARK_TAGS_SNAPSHOT=/tmp/park-tags.json npx vitest run src/lib/__tests__/parkStarterPrompts.live.test.js
 */
const fs = require('fs');
const path = require('path');

process.chdir(path.resolve(__dirname, '..'));
require('dotenv').config();

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error('usage: export-park-tags-snapshot.js <out.json>');
  const { getNpsService } = require('../src/services/npsService');
  const parks = await getNpsService().getAllParks();
  const names = (list) => (Array.isArray(list) ? list.map((x) => x?.name).filter(Boolean) : []);
  const rows = (parks || []).map((p) => ({
    parkCode: p.parkCode, fullName: p.fullName, designation: p.designation || '',
    activities: names(p.activities), topics: names(p.topics),
  }));
  if (!rows.length) throw new Error('no parks returned');
  fs.writeFileSync(out, JSON.stringify(rows, null, 1));
  const withTags = rows.filter((r) => r.activities.length || r.topics.length).length;
  console.log(JSON.stringify({ parks: rows.length, withTags, out }));
}

main().then(() => process.exit(0)).catch((e) => { console.error('EXPORT_FAILED', e.message); process.exit(1); });

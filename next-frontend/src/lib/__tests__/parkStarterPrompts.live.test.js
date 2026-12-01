/**
 * Coverage check of the welcome-chip builder against REAL NPS data.
 * Skipped unless PARK_TAGS_SNAPSHOT points at a file produced by
 * server/scripts/export-park-tags-snapshot.js (needs NPS network access).
 *
 * It asserts graceful behaviour for every park and prints which pattern tag
 * names never occur in the live data, so a wrong NPS name can't hide.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getParkStarterPrompts, matchedPatternIds, tagKey } from '../parkStarterPrompts';
import { promptRequestsLiveData } from '../trailieDemoPrompts';

const SNAPSHOT = process.env.PARK_TAGS_SNAPSHOT;
const run = SNAPSHOT && fs.existsSync(SNAPSHOT) ? describe : describe.skip;

run('park starter prompts vs live NPS tags', () => {
  const parks = SNAPSHOT ? JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')) : [];

  it('every park gets four valid chips', () => {
    expect(parks.length).toBeGreaterThan(100);
    for (const park of parks) {
      const chips = getParkStarterPrompts(park, park);
      expect(chips).toHaveLength(4);
      for (const chip of chips) expect(promptRequestsLiveData(chip.text)).toBe(false);
    }
  });

  it('reports pattern coverage and pattern tags absent from live data', async () => {
    const source = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/parkStarterPrompts.js'), 'utf8');
    const declared = [...source.matchAll(/(?:activities|topics): \[([^\]]*)\]/g)]
      .flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));
    const live = new Set(parks.flatMap((p) => [...p.activities, ...p.topics]).map(tagKey));
    const absent = declared.filter((name) => !live.has(tagKey(name)));
    const distinctive = parks.filter((p) => matchedPatternIds(p).length > 0).length;
    console.log(JSON.stringify({ parks: parks.length, withDistinctiveChip: distinctive, patternTagsAbsentFromLiveData: absent }, null, 1));
    // Absent names are reported for review, not failed: NPS data changes.
    expect(Array.isArray(absent)).toBe(true);
  });
});

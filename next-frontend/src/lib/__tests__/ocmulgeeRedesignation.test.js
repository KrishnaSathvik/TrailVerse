import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import parkSlugsData from '@/data/park-slugs.json';
import parkCrowdFacts from '@/data/parkCrowdFacts.json';
import { GUIDES, getGuideBySlug } from '@/data/guides';
import { withNewParkSpotlight } from '@/lib/landingSpotlight';
import { getParkDetails } from '@/lib/parkApi';
import { getParkPlanningFaq, getParkPlanningSnapshot } from '@/lib/parkPlanningContent';
import { REDESIGNATED_PARKS, withCurrentParkName } from '@/lib/redesignatedParks.mjs';
import { slugToParkCode } from '@/utils/parkSlug';
import { linkifyParkNames } from '@/utils/parkLinkifier';

// Ocmulgee Mounds National Historical Park became Ocmulgee Mounds National Park on
// Dec 30, 2026 (NPS code `ocmu`, the 65th national park). Same unit, same park code.

const OLD_NAME = 'Ocmulgee Mounds National Historical Park';
const NEW_NAME = 'Ocmulgee Mounds National Park';
const NEW_SLUG = 'ocmulgee-mounds-national-park';
const oldRecord = () => ({
  parkCode: 'ocmu',
  fullName: OLD_NAME,
  name: 'Ocmulgee Mounds',
  designation: 'National Historical Park',
  description: `Welcome to ${OLD_NAME}. People built mounds here.`,
  operatingHours: [{ name: `${OLD_NAME} Grounds` }],
});

/** Evaluate the real next.config.mjs in Node (it reads files via import.meta.url). */
function loadNextRedirects() {
  const configUrl = new URL(`file://${path.resolve(process.cwd(), 'next.config.mjs')}`).href;
  const out = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const { default: c } = await import(${JSON.stringify(configUrl)}); console.log(JSON.stringify(await c.redirects()));`,
    ],
    { encoding: 'utf-8' }
  );
  return JSON.parse(out.trim().split('\n').pop());
}

describe('Ocmulgee Mounds redesignation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps a single ocmu record, now designated National Park', () => {
    expect(parkSlugsData.filter((p) => p.parkCode === 'ocmu')).toEqual([
      { parkCode: 'ocmu', fullName: NEW_NAME, designation: 'National Park' },
    ]);
    expect(slugToParkCode(NEW_SLUG)).toBe('ocmu');
  });

  it('renames the record while NPS still has the old name, in its own text too', () => {
    const park = withCurrentParkName(oldRecord());
    expect(park).toMatchObject({ parkCode: 'ocmu', fullName: NEW_NAME, name: 'Ocmulgee Mounds', designation: 'National Park' });
    expect(JSON.stringify(park)).not.toContain(OLD_NAME);
  });

  it('does nothing once NPS has the new name, and leaves other parks alone', () => {
    const updated = { ...oldRecord(), fullName: NEW_NAME, designation: 'National Park', description: `Formerly ${OLD_NAME}.` };
    expect(withCurrentParkName(updated)).toBe(updated);
    const other = { parkCode: 'cebe', fullName: 'Cedar Creek & Belle Grove National Historical Park', designation: 'National Historical Park' };
    expect(withCurrentParkName(other)).toBe(other);
    expect(withCurrentParkName(null)).toBeNull();
  });

  it('serves the page under the new name when the API answer is older than the rename', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ data: { park: oldRecord(), alerts: [1] } }) })));
    const data = await getParkDetails('ocmu');
    expect(data.park.fullName).toBe(NEW_NAME);
    expect(data.alerts).toEqual([1]);
  });

  it('has the same renames as the server', async () => {
    const source = readFileSync(path.resolve(process.cwd(), '../server/src/utils/redesignatedParks.js'), 'utf-8');
    const server = { exports: {} };
    new Function('module', source)(server);
    expect(server.exports.REDESIGNATED_PARKS).toEqual(REDESIGNATED_PARKS);
  });

  it('sends the old address, the short names and the park code to the new page', () => {
    const redirects = loadNextRedirects();
    for (const source of ['ocmulgee-mounds-national-historical-park', 'ocmulgee-mounds', 'ocmulgee', 'ocmu']) {
      expect(redirects.find((r) => r.source === `/parks/${source}`)).toMatchObject({
        destination: `/parks/${NEW_SLUG}`,
        permanent: true,
      });
    }
  }, 120_000); // spawns node to evaluate next.config.mjs

  it('names the quiet and busy months from the counted years only', () => {
    // With the two shutdown months of 2025 averaged in, October would wrongly be one of the quiet months
    expect(parkCrowdFacts.ocmu).toMatchObject({ bestTime: 'December to February', peakMonth: 'September', visits2025: 112071 });
  });

  it('links both names to the new page, but not the river or the people', () => {
    expect(linkifyParkNames(`Visit ${NEW_NAME} in winter.`)).toContain(`[${NEW_NAME}](/parks/${NEW_SLUG})`);
    expect(linkifyParkNames(`Formerly ${OLD_NAME}.`)).toContain(`[${OLD_NAME}](/parks/${NEW_SLUG})`);
    const text = 'The Ocmulgee River runs past the Ocmulgee Old Fields.';
    expect(linkifyParkNames(text)).toBe(text);
  });

  it('keeps the free-park numbers in the fees guide in step with its table', () => {
    const guide = getGuideBySlug('national-park-entrance-fees-2027');
    const free = guide.sections.find((section) => section.id === 'free-parks');
    expect(free.table.rows).toHaveLength(25);
    expect(free.heading).toContain('25');
    expect(free.table.rows.flat().join(' ')).toContain(`/parks/${NEW_SLUG}`);
    // Sequoia & Kings Canyon share one row
    const paid = guide.sections.find((section) => section.id === 'fees-by-park').table.rows;
    expect(free.table.rows.length + paid.length + 1).toBe(65);
  });

  it('leaves no guide saying 64 parks', () => {
    expect(JSON.stringify(GUIDES)).not.toMatch(/\b64 (national |namesake )?(national )?parks/i);
  });
});

describe('Ocmulgee Mounds park page summary', () => {
  it('is a day visit with nowhere to stay inside, as the days needed guide says', () => {
    const park = { parkCode: 'ocmu', fullName: 'Ocmulgee Mounds National Park', designation: 'National Park', states: 'GA' };
    const snapshot = getParkPlanningSnapshot(park, 'ocmulgee-mounds-national-park');
    expect(snapshot).toMatchObject({ tripLength: 'Half day–1 day', bestTime: 'December to February' });
    const faq = getParkPlanningFaq(park, 'ocmulgee-mounds-national-park', snapshot);
    expect(faq.find((item) => item.q.startsWith('Where should you book lodging')).a)
      .toMatch(/^There is no lodging or camping inside Ocmulgee Mounds\./);
  });
});

describe('landing new-park spotlight', () => {
  const defaults = ['yell', 'yose', 'grca', 'zion', 'glac', 'acad'].map((parkCode) => ({ parkCode }));
  const allParks = [{ parkCode: 'ocmu', fullName: NEW_NAME, states: 'GA' }];
  const during = new Date('2027-01-15T00:00:00Z');

  it('leads "Start exploring" with the new park and keeps six cards while active', () => {
    const cards = withNewParkSpotlight(defaults, allParks, during);
    expect(cards).toHaveLength(6);
    expect(cards[0]).toMatchObject({ parkCode: 'ocmu', fullName: NEW_NAME });
    expect(cards[0].badge).toMatch(/65th/);
    expect(cards.map((c) => c.parkCode)).not.toContain('acad');
  });

  it('falls back to the default picks after the spotlight window', () => {
    expect(withNewParkSpotlight(defaults, allParks, new Date('2027-04-02T00:00:00Z'))).toEqual(defaults);
  });

  it('still renders the card when the parks API returned nothing', () => {
    const [first] = withNewParkSpotlight(defaults, [], during);
    expect(first).toMatchObject({ parkCode: 'ocmu', fullName: NEW_NAME, states: 'GA' });
  });
});

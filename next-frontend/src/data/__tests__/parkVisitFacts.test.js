import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getGuideBySlug } from '@/data/guides';
import parkVisitFacts from '@/data/parkVisitFacts.json';
import { getParkPlanningFaq, getParkPlanningSnapshot, withSiteFacts } from '@/lib/parkPlanningContent';
import { SEO_NATIONAL_PARKS } from '@/lib/seoBrowseHub';
import { parkToSlug } from '@/utils/parkSlug';

const DAYS = { 'one-day': [0.5, 1], 'two-days': [2], 'three-days': [3], 'four-days': [4] };
const guide = getGuideBySlug('how-many-days-in-each-national-park');

describe('parkVisitFacts', () => {
  it('has every national park page, the same on the site and the server', () => {
    expect(Object.keys(parkVisitFacts).sort()).toEqual(SEO_NATIONAL_PARKS.map(({ code }) => code).sort());
    const copy = (path) => readFileSync(resolve(process.cwd(), path), 'utf8');
    expect(copy('../server/src/data/parkVisitFacts.json')).toBe(copy('src/data/parkVisitFacts.json'));
  });

  it('puts each park in the days needed guide where its days say', () => {
    for (const { code, name } of SEO_NATIONAL_PARKS) {
      const { days, guideSection, tripLength } = parkVisitFacts[code];
      const row = guide.sections.find((section) => section.id === guideSection).table.rows
        .find(([cell]) => cell.includes(`/parks/${parkToSlug(name)})`));
      expect(row, name).toBeTruthy();
      if (DAYS[guideSection]) expect(DAYS[guideSection], name).toContain(days);
      if (days === 0.5) expect(row[1]).toContain('Half a day is enough');
      // These rows open with the days themselves, so they have to say the same as the park page
      if (['four-days', 'boat-and-plane-parks'].includes(guideSection)) {
        const first = tripLength.match(/^\d+(–\d+)? days?/)[0].replace('–', ' to ');
        expect(row[1].startsWith(first), `${name}: ${row[1]}`).toBe(true);
      }
    }
  });

  it('feeds the park page summary and the lodging answer', () => {
    for (const { code, name } of SEO_NATIONAL_PARKS) {
      const park = { parkCode: code, fullName: name, designation: 'National Park', states: 'UT' };
      const snapshot = getParkPlanningSnapshot(park);
      expect(snapshot.tripLength).toBe(parkVisitFacts[code].tripLength);
      const answer = getParkPlanningFaq(park, parkToSlug(name), snapshot).find((item) => item.q.startsWith('Where should you book')).a;
      expect(answer.startsWith(parkVisitFacts[code].stay)).toBe(true);
    }
  });

  it('wins over an older server answer, and leaves the rest of that answer alone', () => {
    const park = { parkCode: 'jeff', fullName: 'Gateway Arch National Park', designation: 'National Park', states: 'MO' };
    const snapshot = getParkPlanningSnapshot(park);
    const site = { snapshot, faqItems: getParkPlanningFaq(park, 'gateway-arch-national-park', snapshot) };
    const server = {
      snapshot: { bestTime: 'May', tripLength: '2–3 days', dontMiss: 'The tram', baseTown: 'St. Louis, MO' },
      faqItems: [
        { q: 'Do you need reservations for Gateway Arch?', a: 'From the server' },
        { q: 'Where should you book lodging for Gateway Arch?', a: 'In-park lodges often book months ahead.' },
      ],
    };
    const merged = withSiteFacts(park, server, site);
    expect(merged.snapshot).toEqual({ bestTime: 'December to February', tripLength: 'Half day–1 day', dontMiss: 'The tram', baseTown: 'St. Louis, MO' });
    expect(merged.faqItems[0].a).toBe('From the server');
    expect(merged.faqItems[1].a).toMatch(/^Gateway Arch has no lodging or camping\./);
    expect(withSiteFacts({ parkCode: 'cana' }, server, site)).toBe(server);
  });
});

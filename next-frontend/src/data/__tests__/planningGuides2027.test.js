import { describe, expect, it } from 'vitest';
import parkSlugs from '@/data/park-slugs.json';
import { COMPARE_LANDINGS } from '@/data/compareLandings';
import { GUIDES, getGuideBySlug } from '@/data/guides';
import { PLANNING_GUIDES_2027 } from '@/data/planningGuides2027';
import publicItineraries from '@/data/public-itineraries/index.json';
import { splitGuideLinks } from '@/lib/guideLinks';
import { parkToSlug } from '@/utils/parkSlug';

const NATIONAL_PARK = /National Parks?( & Preserve)?$|^National Park of|^Redwood National and State Parks$/;
const parkPaths = new Set(
  parkSlugs.filter((park) => NATIONAL_PARK.test(park.fullName)).map((park) => `/parks/${parkToSlug(park.fullName)}`)
);
const itineraries = Array.isArray(publicItineraries) ? publicItineraries : publicItineraries.items;
const knownPaths = new Set([
  ...parkPaths,
  ...GUIDES.map((guide) => `/guides/${guide.slug}`),
  ...COMPARE_LANDINGS.map((landing) => `/compare/${landing.slug}`),
  ...itineraries.map((itinerary) => `/itineraries/${itinerary.slug}`),
]);

const linkedTexts = (guide) =>
  guide.sections.flatMap((section) => [
    ...(section.paragraphs ?? []),
    ...(section.bullets ?? []),
    ...(section.table?.rows.flat() ?? []),
  ]);
const linksIn = (texts) => texts.flatMap(splitGuideLinks).filter((part) => part.href);

describe('2027 planning guides', () => {
  it('lists all 64 parks as 63 park pages', () => {
    expect(parkPaths.size).toBe(63);
  });

  it.each(PLANNING_GUIDES_2027.map((guide) => [guide.slug, guide]))('%s links only to pages that exist', (slug, guide) => {
    for (const { href } of linksIn(linkedTexts(guide))) {
      // Blog posts live in the database, so only their shape is checked here.
      if (href.startsWith('/blog/')) expect(href).toMatch(/^\/blog\/[a-z0-9-]+$/);
      else expect(knownPaths).toContain(href);
    }
    for (const related of guide.relatedSlugs) expect(getGuideBySlug(related)).not.toBeNull();
  });

  it.each(PLANNING_GUIDES_2027.map((guide) => [guide.slug, guide]))('%s keeps metadata and FAQ text free of link markup', (slug, guide) => {
    const plain = [guide.title, guide.metaDescription, guide.hubExcerpt, guide.quickAnswer, ...guide.faq.flatMap((f) => [f.q, f.a])];
    expect(linksIn(plain)).toHaveLength(0);
    expect(guide.metaDescription.length).toBeLessThanOrEqual(160);
  });

  it.each(PLANNING_GUIDES_2027.map((guide) => [guide.slug, guide]))('%s has unique render keys in each section', (slug, guide) => {
    for (const section of guide.sections) {
      for (const list of [section.paragraphs ?? [], section.bullets ?? []]) {
        expect(new Set(list.map((text) => text.slice(0, 48))).size).toBe(list.length);
      }
    }
  });

  it.each([
    ['national-park-entrance-fees-2027', ['fees-by-park', 'free-parks']],
    ['how-many-days-in-each-national-park', ['one-day', 'two-days', 'three-days', 'four-days', 'boat-and-plane-parks']],
    [
      'best-airports-for-national-parks',
      ['southwest', 'rockies-plains', 'west-coast', 'east-midwest-south', 'alaska-islands-boats'],
    ],
  ])('%s covers every national park once', (slug, sectionIds) => {
    const rows = getGuideBySlug(slug)
      .sections.filter((section) => sectionIds.includes(section.id))
      .flatMap((section) => section.table.rows);
    const covered = linksIn(rows.map(([name]) => name)).map((part) => part.href);
    expect(covered).toHaveLength(63);
    expect(new Set(covered)).toEqual(parkPaths);
  });
});

describe('splitGuideLinks', () => {
  it('splits internal links from the text around them', () => {
    expect(splitGuideLinks('See [Zion](/parks/zion-national-park) first')).toEqual([
      { text: 'See ' },
      { text: 'Zion', href: '/parks/zion-national-park' },
      { text: ' first' },
    ]);
  });

  it('leaves outside links and plain text alone', () => {
    expect(splitGuideLinks('A [link](https://example.com)')).toEqual([{ text: 'A [link](https://example.com)' }]);
    expect(splitGuideLinks('Plain')).toEqual([{ text: 'Plain' }]);
  });
});

import { describe, expect, it } from 'vitest';
import {
  getParkStarterPrompts,
  resolveCanonicalPark,
  shortParkLabel,
  visitLengthPhrase,
} from '../parkStarterPrompts';
import { promptRequestsLiveData, TRAILIE_DEMO_PROMPTS } from '../trailieDemoPrompts';

const tags = (...names) => names.map((name) => ({ id: name, name }));

// Shapes follow the NPS /parks record (activities/topics are {id,name}).
const YELL = { parkCode: 'yell', fullName: 'Yellowstone National Park', designation: 'National Park' };
const YELL_DETAILS = {
  activities: tags('Hiking', 'Camping', 'Wildlife Watching', 'Scenic Driving', 'Fishing'),
  topics: tags('Geothermal', 'Volcanoes', 'Wildlife'),
};
const OLYM = { parkCode: 'olym', fullName: 'Olympic National Park', designation: 'National Park' };
const OLYM_DETAILS = {
  activities: tags('Hiking', 'Camping', 'Tidepooling', 'Wildlife Watching', 'Backcountry Camping'),
  topics: tags('Glaciers', 'Forests and Woodlands', 'Coasts, Islands and Atolls'),
};
const HISTORIC = { parkCode: 'inde', fullName: 'Independence National Historical Park', designation: 'National Historical Park' };

const PARKS = [YELL, OLYM, HISTORIC];

describe('resolveCanonicalPark', () => {
  it('accepts only codes present in the canonical park list', () => {
    expect(resolveCanonicalPark('yell', PARKS)).toBe(YELL);
    expect(resolveCanonicalPark('YELL', PARKS)).toBe(YELL);
    expect(resolveCanonicalPark('zzzz', PARKS)).toBeNull();
    expect(resolveCanonicalPark('unknown', PARKS)).toBeNull();
    expect(resolveCanonicalPark('<scr', PARKS)).toBeNull();
    expect(resolveCanonicalPark('', PARKS)).toBeNull();
    expect(resolveCanonicalPark(null, PARKS)).toBeNull();
  });

  it('cannot validate without the list', () => {
    expect(resolveCanonicalPark('yell', undefined)).toBeNull();
  });
});

describe('getParkStarterPrompts', () => {
  const all = [
    getParkStarterPrompts(YELL, YELL_DETAILS),
    getParkStarterPrompts(OLYM, OLYM_DETAILS),
    getParkStarterPrompts(HISTORIC, null),
    getParkStarterPrompts(OLYM, null),
  ];

  it('always returns four chips with the existing chip shape and unique ids', () => {
    for (const chips of all) {
      expect(chips).toHaveLength(4);
      expect(new Set(chips.map((c) => c.id)).size).toBe(4);
      expect(new Set(chips.map((c) => c.text)).size).toBe(4);
      for (const chip of chips) {
        expect(chip.id).toMatch(/^park-[a-z]{4}-[a-z-]+$/);
        expect(['sparkles', 'mapPin', 'calendar', 'compare']).toContain(chip.icon);
        expect(chip.text.trim().length).toBeGreaterThan(10);
      }
    }
  });

  it('differs between parks according to their own NPS tags, not just the name', () => {
    const yell = getParkStarterPrompts(YELL, YELL_DETAILS).map((c) => c.id.replace('park-yell-', ''));
    const olym = getParkStarterPrompts(OLYM, OLYM_DETAILS).map((c) => c.id.replace('park-olym-', ''));
    expect(yell).toEqual(['plan', 'geothermal', 'wildlife', 'timing']);
    expect(olym).toEqual(['plan', 'tidepools', 'wildlife', 'timing']);
    expect(olym).not.toContain('geothermal');
    expect(yell).not.toContain('tidepools');
    expect(yell).not.toEqual(olym);
    // With one distinctive tag, the next available tag fills the second slot.
    const glba = getParkStarterPrompts(
      { parkCode: 'glba', fullName: 'Glacier Bay National Park & Preserve', designation: 'National Park & Preserve' },
      { activities: tags('Hiking'), topics: tags('Glaciers') },
    ).map((c) => c.id.replace('park-glba-', ''));
    expect(glba).toEqual(['plan', 'glaciers', 'hiking', 'timing']);
  });

  it('prefers distinctive tags over ones nearly every park has', () => {
    const ids = getParkStarterPrompts(YELL, YELL_DETAILS).map((c) => c.id);
    expect(ids).not.toContain('park-yell-hiking');
  });

  it('falls back gracefully when only the canonical name and designation are known', () => {
    const chips = getParkStarterPrompts(OLYM, null).map((c) => c.id.replace('park-olym-', ''));
    expect(chips).toEqual(['plan', 'timing', 'access', 'explore']);
    expect(getParkStarterPrompts(HISTORIC, { activities: [], topics: [] })[0].text)
      .toBe('Plan a 1–2 day visit to Independence National Historical Park for first-time visitors');
  });

  it('asks questions and asserts no park facts beyond name and official tags', () => {
    for (const chips of all) {
      for (const { text } of chips) {
        expect(text).not.toMatch(/\d{4}|\$|%|open|closed|crowd|reservation required|permit required/i);
        expect(text.startsWith('Plan ') || text.endsWith('?')).toBe(true);
      }
    }
  });

  it('never produces live-data phrasing that would force a live lookup on every chip', () => {
    for (const chips of all) for (const { text } of chips) expect(promptRequestsLiveData(text)).toBe(false);
  });

  it('uses only the canonical record name, so a spoofed URL name cannot appear', () => {
    const chips = getParkStarterPrompts({ ...YELL }, YELL_DETAILS);
    expect(chips.map((c) => c.text).join(' ')).not.toMatch(/Hacked|<|>/);
    expect(chips[0].text).toContain('Yellowstone National Park');
  });

  it('returns nothing without a usable canonical record', () => {
    expect(getParkStarterPrompts(null)).toEqual([]);
    expect(getParkStarterPrompts({ parkCode: 'yell' })).toEqual([]);
    expect(getParkStarterPrompts({ fullName: 'Somewhere' })).toEqual([]);
  });

  it('leaves the general welcome set untouched', () => {
    expect(TRAILIE_DEMO_PROMPTS.map((p) => p.text)).toEqual([
      'Plan a 5-day trip to Yellowstone for a family',
      'Best national parks for stargazing in the Southwest',
      'Weekend hiking trip from Denver under $500',
      'Compare Zion and Bryce Canyon for beginners',
    ]);
  });
});

describe('labels', () => {
  it('shortens common designations and keeps unknown names whole', () => {
    expect(shortParkLabel('Yellowstone National Park')).toBe('Yellowstone');
    expect(shortParkLabel('Wrangell-St Elias National Park & Preserve')).toBe('Wrangell-St Elias');
    expect(shortParkLabel('Statue of Liberty National Monument')).toBe('Statue of Liberty');
    expect(shortParkLabel('Blue Ridge Parkway')).toBe('Blue Ridge Parkway');
  });

  it('suggests the days from the days needed guide for a national park', () => {
    expect(visitLengthPhrase(YELL)).toBe('a 4-day trip to');
    expect(visitLengthPhrase({ parkCode: 'zion' })).toBe('a 3-day trip to');
    expect(visitLengthPhrase({ parkCode: 'whsa' })).toBe('a day visit to');
    const ocmulgee = { parkCode: 'ocmu', fullName: 'Ocmulgee Mounds National Park', designation: 'National Park' };
    expect(getParkStarterPrompts(ocmulgee)[0].text).toBe('Plan a half-day visit to Ocmulgee Mounds National Park for first-time visitors');
  });

  it('scales the suggested visit by official designation for other places', () => {
    expect(visitLengthPhrase({ fullName: 'Appalachian National Scenic Trail', designation: 'National Scenic Trail' })).toBe('a few days on a section of');
    expect(visitLengthPhrase({ fullName: 'Ford’s Theatre', designation: 'National Historic Site' })).toBe('a day visit to');
  });
});

describe('tag matching tolerance', () => {
  it('treats spelling variants of the same NPS tag as equal', async () => {
    const { tagKey, matchedPatternIds } = await import('../parkStarterPrompts');
    expect(tagKey('Tide Pools')).toBe(tagKey('tidepools'));
    expect(tagKey('Caves, Caverns and Karst')).toBe(tagKey('Caves, Caverns & Karst'));
    expect(matchedPatternIds({ topics: ['tide-pools'] })).toContain('tidepools');
    expect(matchedPatternIds({ activities: [{ name: 'WILDLIFE WATCHING' }] })).toContain('wildlife');
  });

  it('ignores unknown or malformed tags and falls back to broader questions', () => {
    const chips = getParkStarterPrompts(OLYM, { activities: [{ name: 'Underwater Basket Weaving' }, null, 42, {}], topics: 'nope' });
    expect(chips.map((c) => c.id.replace('park-olym-', ''))).toEqual(['plan', 'timing', 'access', 'explore']);
  });
});

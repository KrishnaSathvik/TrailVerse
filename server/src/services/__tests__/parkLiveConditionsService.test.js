'use strict';

const {
  extractPassages,
  getLiveConditions,
  pickTopics,
  questionTerms,
  resetLiveConditionsCacheForTests,
} = require('../parkLiveConditionsService');

const ROMO = { parkCode: 'romo', fullName: 'Rocky Mountain National Park', url: 'https://www.nps.gov/romo/index.htm', latitude: '40.3556', longitude: '-105.6973' };

const CONDITIONS_PAGE = [
  'Skip to global NPS navigation. Open Menu Close Menu Rocky Mountain National Park Colorado.',
  'Plan Your Visit Things To Do Learn About The Park Get Involved.',
  'Trail Ridge Road is closed for the season between Many Parks Curve and the Colorado River Trailhead.',
  'The road typically reopens on the Friday before Memorial Day, weather permitting.',
  'Old Fall River Road is closed to vehicles until July.',
  'Bear Lake Road is open year-round; plowing begins at 5 am.',
  'Park and ride parking lots may fill by mid-morning on weekends.',
  'The visitor center store sells maps and books about the park and its history.',
].join(' ');

function fakeDeps({ pages = {}, searchUrls = {}, reject = new Set() } = {}) {
  const calls = { searches: [], reads: [] };
  return {
    calls,
    deps: {
      getPark: async code => (code === 'romo' ? ROMO : null),
      routeProvider: (provider) => provider,
      reader: {
        async execute(name, args) {
          calls.searches.push({ name, provider: args.provider, topic: args.topic, query: args.query });
          const urls = searchUrls[args.topic] || [];
          return { status: 'fulfilled', evidence: urls.map((url, i) => ({ evidenceId: `e${i}`, source: { url } })) };
        },
      },
      pageProvider: {
        buildRequest(requirement) { return { parameters: { sourceUrl: requirement.webScope.sourceUrl, topic: requirement.topic } }; },
        async fetch(request) {
          calls.reads.push(request.parameters.sourceUrl);
          const text = pages[request.parameters.sourceUrl];
          if (!text) throw new Error('fetch failed');
          return { raw: { url: request.parameters.sourceUrl, title: 'Current Conditions', text }, metadata: { fetchedAt: '2026-12-18T19:00:00.000Z' } };
        },
        normalize(raw) {
          if (reject.has(raw.url)) return [];
          return [{ source: { sourceClass: 'official_owner' }, observedAt: '2026-12-18T19:00:00.000Z' }];
        },
      },
    },
  };
}

beforeEach(() => resetLiveConditionsCacheForTests());

describe('pickTopics', () => {
  test('routes question words to topics and defaults to roads and parking', () => {
    expect(pickTopics('Is Trail Ridge Road open?')).toEqual(['trail_conditions', 'roads']);
    expect(pickTopics('Is the Bear Lake parking lot full?')).toEqual(['parking']);
    expect(pickTopics('anything I should know')).toEqual(['roads', 'parking']);
    expect(pickTopics('', ['events', 'bogus'])).toEqual(['events']);
  });
});

describe('questionTerms', () => {
  test('keeps distinctive words and drops the park name and filler', () => {
    expect(questionTerms('Is Trail Ridge Road open today?', 'Rocky Mountain National Park')).toEqual(['trail', 'ridge', 'road']);
  });
});

describe('extractPassages', () => {
  test('returns the page sentences about the question, in page order, without navigation text', () => {
    const out = extractPassages(CONDITIONS_PAGE, { terms: ['trail', 'ridge', 'road'], topic: 'roads' });
    expect(out).toContain('Trail Ridge Road is closed for the season');
    expect(out).not.toContain('Skip to global NPS navigation');
    expect(out).not.toContain('visitor center store');
    expect(out.indexOf('Trail Ridge Road')).toBeLessThan(out.indexOf('Bear Lake Road'));
    expect(out.length).toBeLessThanOrEqual(900);
  });

  test('returns nothing when no sentence speaks to the question', () => {
    expect(extractPassages('The visitor center store sells maps and books about the park.', { terms: ['ridge'], topic: 'roads' })).toBe('');
  });
});

describe('getLiveConditions', () => {
  const page = 'https://www.nps.gov/romo/planyourvisit/conditions.htm';

  test('reads only official pages that search found, and quotes them with source and time', async () => {
    const { deps, calls } = fakeDeps({
      pages: { [page]: CONDITIONS_PAGE },
      searchUrls: { roads: ['https://example.com/blog/trail-ridge', page], trail_conditions: [page] },
    });
    const result = await getLiveConditions({ parkCode: 'romo', question: 'Is Trail Ridge Road open?', deps });
    expect(calls.searches.map(s => s.topic)).toEqual(['trail_conditions', 'roads']);
    expect(calls.reads).toEqual([page]); // the blog is never read; the shared page once
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({ url: page, authority: 'official_owner', observedAt: '2026-12-18T19:00:00.000Z' });
    expect(result.findings[0].excerpt).toContain('Trail Ridge Road is closed for the season');
    expect(result.park).toEqual({ parkCode: 'romo', name: 'Rocky Mountain National Park' });
  });

  test('a page that fails the destination check is not quoted', async () => {
    const { deps } = fakeDeps({ pages: { [page]: CONDITIONS_PAGE }, searchUrls: { roads: [page] }, reject: new Set([page]) });
    const result = await getLiveConditions({ parkCode: 'romo', question: 'road status', deps });
    expect(result.findings).toEqual([]);
  });

  test('no official page found means no findings, never a guess', async () => {
    const { deps } = fakeDeps({ searchUrls: {} });
    const result = await getLiveConditions({ parkCode: 'romo', question: 'Is Trail Ridge Road open?', deps });
    expect(result.findings).toEqual([]);
    expect(result.searched.every(s => s.officialPages === 0)).toBe(true);
  });

  test('unknown and invalid park codes are rejected', async () => {
    const { deps } = fakeDeps();
    await expect(getLiveConditions({ parkCode: 'zzzz', deps })).rejects.toMatchObject({ status: 404 });
    await expect(getLiveConditions({ parkCode: '../x', deps })).rejects.toMatchObject({ status: 400 });
  });

  test('a successful answer is cached; the same question does not search again', async () => {
    const { deps, calls } = fakeDeps({ pages: { [page]: CONDITIONS_PAGE }, searchUrls: { roads: [page] } });
    await getLiveConditions({ parkCode: 'romo', question: 'road closures', deps });
    const again = await getLiveConditions({ parkCode: 'romo', question: 'road closures', deps });
    expect(again.cached).toBe(true);
    expect(calls.searches).toHaveLength(1);
  });
});

'use strict';

const {
  cleanPageText,
  extractPassages,
  getLiveConditions,
  isPointerSentence,
  orderFindings,
  pageKey,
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
    expect(pickTopics('Is Trail Ridge Road open?')).toEqual(['roads']);
    expect(pickTopics('Is the Bear Lake parking lot full?')).toEqual(['parking']);
    expect(pickTopics('anything I should know')).toEqual(['roads', 'parking']);
    expect(pickTopics('', ['events', 'bogus'])).toEqual(['events']);
  });
});

describe('a road named "Trail ..."', () => {
  test('asks about the road, not trails', () => {
    expect(pickTopics('is trail ridge road open')).toEqual(['roads']);
    expect(pickTopics('Is the Trail Ridge Rd plowed?')).toEqual(['roads']);
  });

  test('a real trail question still reads trails, with the asked topic first', () => {
    expect(pickTopics('Are the trails near Bear Lake icy?')).toEqual(['trail_conditions']);
    expect(pickTopics('Is the trail near the road open?')).toEqual(['trail_conditions', 'roads']);
    expect(pickTopics('Is the Bear Lake parking lot full and are trails open?')).toEqual(['parking', 'trail_conditions']);
    expect(pickTopics('Is the Rim Trail open and is Desert View Drive open?')).toEqual(['trail_conditions', 'roads']);
  });
});

describe('pageKey', () => {
  test('www.nps.gov and home.nps.gov are the same page', () => {
    expect(pageKey('https://home.nps.gov/romo/planyourvisit/road_status.htm'))
      .toBe(pageKey(new URL('https://www.nps.gov/romo/planyourvisit/road_status.htm')));
    expect(pageKey('https://www.nps.gov/romo/planyourvisit/road_status.htm'))
      .not.toBe(pageKey('https://www.nps.gov/romo/planyourvisit/trail_conditions.htm'));
    expect(pageKey('https://www.recreation.gov/a')).toBe(pageKey('https://recreation.gov/a/'));
  });
});

describe('pointer sentences', () => {
  test('a sentence that only points to another page is not a passage', () => {
    expect(isPointerSentence('See the latest trail conditions report here!')).toBe(true);
    expect(isPointerSentence('Current Conditions Alerts Park Roads Learn about road conditions and updates Trail Conditions vary.')).toBe(true);
    expect(isPointerSentence('Trail Ridge Road is closed to through travel for the season.')).toBe(false);
  });
});

describe('orderFindings', () => {
  const road = { topic: 'roads', url: 'r', excerpt: 'Trail Ridge Road is closed to through travel for the season.' };
  const trail = { topic: 'trail_conditions', url: 't', excerpt: 'Bear Lake Nature Trail is covered with snow and ice.' };
  const other = { topic: 'trail_conditions', url: 'o', excerpt: 'Expect deep snow on the way to Emerald Lake.' };
  test('the passage naming what was asked comes first; ones naming nothing asked are left out', () => {
    const out = orderFindings([trail, other, road], { terms: ['trail', 'ridge', 'road'], topics: ['roads'] });
    expect(out.map(f => f.url)).toEqual(['r', 't']);
  });
  test('without a named match, order follows the question topics', () => {
    const out = orderFindings([trail, road], { terms: [], topics: ['roads', 'trail_conditions'] });
    expect(out.map(f => f.url)).toEqual(['r', 't']);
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

describe('official page chrome', () => {
  // Flat text as the page reader gives it for an nps.gov page: banner, skip
  // links and menus, then the content, then the park footer.
  const PAGE = 'Park Roads - Rocky Mountain National Park (U.S. National Park Service) --> An official website of the United States government Here\'s how you know Official websites use .gov A .gov website belongs to an official government organization in the United States. Secure .gov websites use HTTPS A lock means you\'ve safely connected to the .gov website. Share sensitive information only on official, secure websites. Skip to global NPS navigation Skip to this park navigation Skip to the main content Skip to this park information section Skip to the footer section National Park Service Rocky Mountain National Park Search Search This Site All NPS Open Menu Close Menu Explore This Park Explore the National Park Service Exiting nps.gov Cancel Rocky Mountain National Park Info Alerts Maps Calendar Fees Contact Us Park Roads Navigate to Navigation Trail Ridge Road (U.S. Hwy 34 inside Rocky Mountain National Park) is closed to through travel for the season. For updates, call the recorded Trail Ridge Road Status Line at 970-586-1222. Duration: 7 minutes, 47 seconds Ranger Programs Take in a ranger program to discover the park. Last updated: December 1, 2026 Park footer Contact Info Mailing Address: 1000 US Hwy 36 Estes Park, CO 80517 Phone: 970 586-1206 Trail Ridge Road road conditions line is open daily.';

  test('drops the banner, skip links, menus and footer', () => {
    const body = cleanPageText(PAGE);
    expect(body.startsWith('Park Roads Trail Ridge Road')).toBe(true);
    expect(body).not.toMatch(/Skip to|Open Menu|Exiting nps\.gov|official website of the United States|Duration:|Park footer|Mailing Address/);
  });

  test('quotes whole sentences, keeping "U.S. Hwy 34" in one piece', () => {
    const excerpt = extractPassages(PAGE, { terms: ['trail', 'ridge', 'road', 'open'], topic: 'roads' });
    expect(excerpt).toContain('Trail Ridge Road (U.S. Hwy 34 inside Rocky Mountain National Park) is closed to through travel for the season.');
    expect(excerpt).not.toMatch(/Skip to|Menu|footer|Mailing Address|road conditions line is open daily/);
  });

  test('a menu of capitalized link labels is not quoted', () => {
    const menu = 'Plan Your Visit Things To Do Hiking Trails Scenic Drives Camping Lodging Maps Ranger Programs Calendar Of Events Road Status.';
    expect(extractPassages(menu, { terms: ['road'], topic: 'roads' })).toBe('');
  });

  test('text from other sites is left as it was', () => {
    const text = 'The lot fills by 8 a.m. on summer weekends. Arrive early or ride the shuttle.';
    expect(cleanPageText(text)).toBe(text);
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
    expect(calls.searches.map(s => s.topic)).toEqual(['roads']);
    expect(calls.reads).toEqual([page]); // the blog is never read; the shared page once
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({ url: page, authority: 'official_owner', observedAt: '2026-12-18T19:00:00.000Z' });
    expect(result.findings[0].excerpt).toContain('Trail Ridge Road is closed for the season');
    expect(result.park).toEqual({ parkCode: 'romo', name: 'Rocky Mountain National Park' });
  });

  test('the same page from www.nps.gov and home.nps.gov is read and quoted once', async () => {
    const home = 'https://home.nps.gov/romo/planyourvisit/conditions.htm';
    const { deps, calls } = fakeDeps({
      pages: { [page]: CONDITIONS_PAGE, [home]: CONDITIONS_PAGE },
      searchUrls: { roads: [page, home] },
    });
    const result = await getLiveConditions({ parkCode: 'romo', question: 'Is Trail Ridge Road open?', deps });
    expect(calls.reads).toEqual([page]);
    expect(result.findings).toHaveLength(1);
  });

  test('a hub page that only points to other pages is not quoted', async () => {
    const hub = 'https://www.nps.gov/romo/planyourvisit/conditions.htm';
    const report = 'https://www.nps.gov/romo/planyourvisit/trail_conditions.htm';
    const { deps } = fakeDeps({
      pages: {
        [hub]: 'Current Conditions Alerts Park Roads Learn about road conditions and updates Trail Conditions Trail conditions can vary greatly. See the latest trail conditions report here!',
        [report]: 'Bear Lake Nature Trail is covered with snow and ice. Traction devices are recommended on icy trails.',
      },
      searchUrls: { trail_conditions: [hub, report] },
    });
    const result = await getLiveConditions({ parkCode: 'romo', question: 'Are the trails icy at Bear Lake?', deps });
    expect(result.findings.map(f => f.url)).toEqual([report]);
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

import { describe, expect, it } from 'vitest';
import { articleReadProgress, BLOG_READ_THRESHOLD, classifyBlogLink } from '../blogTelemetry';

const ORIGIN = 'https://www.nationalparksexplorerusa.com';

describe('articleReadProgress', () => {
  it('is 0 before the article reaches the viewport and 1 once it has been scrolled past', () => {
    expect(articleReadProgress({ top: 900, height: 4000 }, 800)).toBe(0);
    expect(articleReadProgress({ top: -4000, height: 4000 }, 800)).toBe(1);
  });

  it('crosses the read threshold halfway through the article', () => {
    expect(articleReadProgress({ top: -1100, height: 4000 }, 800)).toBeLessThan(BLOG_READ_THRESHOLD);
    expect(articleReadProgress({ top: -1200, height: 4000 }, 800)).toBe(0.5);
  });

  it('handles missing or empty measurements', () => {
    expect(articleReadProgress(null, 800)).toBe(0);
    expect(articleReadProgress({ top: 0, height: 0 }, 800)).toBe(0);
  });
});

describe('classifyBlogLink', () => {
  it('marks park pages as park links, with the path only', () => {
    expect(classifyBlogLink('/parks/joshua-tree-national-park?utm=x#top', ORIGIN))
      .toEqual({ kind: 'park', destination: '/parks/joshua-tree-national-park' });
    expect(classifyBlogLink(`${ORIGIN}/parks/yell`, ORIGIN)).toEqual({ kind: 'park', destination: '/parks/yell' });
  });

  it('marks other TrailVerse pages as calls to action', () => {
    expect(classifyBlogLink('/plan-ai?park=jotr', ORIGIN)).toEqual({ kind: 'cta', destination: '/plan-ai' });
    expect(classifyBlogLink('/compare', ORIGIN)).toEqual({ kind: 'cta', destination: '/compare' });
    expect(classifyBlogLink('/parks/', ORIGIN)).toEqual({ kind: 'cta', destination: '/parks/' });
  });

  it('ignores external links, same-page anchors and non-web links', () => {
    expect(classifyBlogLink('https://www.nps.gov/jotr/index.htm', ORIGIN)).toBeNull();
    expect(classifyBlogLink('#packing-list', ORIGIN)).toBeNull();
    expect(classifyBlogLink('mailto:someone@example.com', ORIGIN)).toBeNull();
    expect(classifyBlogLink('', ORIGIN)).toBeNull();
    expect(classifyBlogLink(null, ORIGIN)).toBeNull();
  });
});

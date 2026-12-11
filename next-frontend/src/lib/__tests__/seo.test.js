import { describe, expect, it } from 'vitest';
import {
  canonicalPageMetadata,
  hasQueryParams,
  siteCanonical,
} from '../seo';

describe('seo helpers', () => {
  it('builds absolute canonical URLs', () => {
    expect(siteCanonical('/explore')).toBe(
      'https://www.nationalparksexplorerusa.com/explore'
    );
  });

  it('detects non-empty query params', () => {
    expect(hasQueryParams({ state: 'DC' })).toBe(true);
    expect(hasQueryParams({})).toBe(false);
    expect(hasQueryParams({ q: '' })).toBe(false);
  });

  it('noindexes parameterized views but keeps canonical clean', () => {
    const meta = canonicalPageMetadata('/explore', { state: 'DC' });
    expect(meta.alternates.canonical).toBe(
      'https://www.nationalparksexplorerusa.com/explore'
    );
    expect(meta.robots).toEqual({
      index: false,
      follow: true,
      googleBot: { index: false, follow: true },
    });
  });

  it('keeps tracking-only variants indexable with a clean canonical', () => {
    for (const params of [{ from: '/blog' }, { utm_source: 'x', utm_medium: 'y' }, { from: '/', gclid: 'abc' }]) {
      const meta = canonicalPageMetadata('/compare', params);
      expect(meta.alternates.canonical).toBe('https://www.nationalparksexplorerusa.com/compare');
      expect(meta.robots).toBeUndefined();
    }
  });

  it('still noindexes when a content param rides along with tracking params', () => {
    const meta = canonicalPageMetadata('/compare', { from: '/blog', park: 'yell' });
    expect(meta.robots).toEqual({
      index: false,
      follow: true,
      googleBot: { index: false, follow: true },
    });
  });

  it('indexes clean canonical paths without query params', () => {
    const meta = canonicalPageMetadata('/explore', {});
    expect(meta.alternates.canonical).toContain('/explore');
    expect(meta.robots).toBeUndefined();
  });
});

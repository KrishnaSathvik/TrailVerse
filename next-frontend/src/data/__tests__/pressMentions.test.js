import { describe, expect, it } from 'vitest';
import { LANDING_MENTIONS } from '../pressMentions';
import { buildLlmsTxt } from '@/lib/buildLlmsTxt';

describe('home page mentions', () => {
  it('shows only the three real ones, each with its source', () => {
    expect(LANDING_MENTIONS.map(({ name }) => name)).toEqual([
      'Sam Singleton',
      'National Stem Cell Foundation',
      'Featured in VoyageMichigan',
    ]);
    LANDING_MENTIONS.forEach((mention) => {
      expect(mention.url).toMatch(/^https:\/\//);
      expect(mention).not.toHaveProperty('rating');
    });
  });

  it('leaves the removed stories page out of llms.txt', () => {
    expect(buildLlmsTxt()).not.toContain('/testimonials');
  });
});

import { describe, expect, it } from 'vitest';
import { endsPhrase, splitPhrases } from '../voicePhrases';

const TEXT = 'Zion is dry through Monday, with highs in the mid fifties. Pack layers for the canyon floor, which stays in shade most of the day.';

describe('splitPhrases', () => {
  it('gives short phrases that join back into the text', () => {
    const phrases = splitPhrases(TEXT);
    expect(phrases.join('')).toBe(TEXT);
    expect(phrases[0]).toBe('Zion is dry through Monday,');
    for (const phrase of phrases) expect(phrase.trim().split(/\s+/).length).toBeLessThanOrEqual(8);
  });

  it('never changes a phrase that is already over when more text arrives', () => {
    for (let end = 1; end < TEXT.length; end += 1) {
      const settled = splitPhrases(TEXT.slice(0, end)).slice(0, -1);
      expect(splitPhrases(TEXT).slice(0, settled.length)).toEqual(settled);
    }
  });

  it('handles nothing at all', () => {
    expect(splitPhrases('')).toEqual([]);
    expect(splitPhrases(null)).toEqual([]);
  });
});

describe('endsPhrase', () => {
  it('waits for more words unless the phrase is full or pauses', () => {
    expect(endsPhrase(' and the road')).toBe(false);
    expect(endsPhrase(' and the road.')).toBe(true);
    expect(endsPhrase('Yes,')).toBe(false);
    expect(endsPhrase('the chains.')).toBe(true);
    expect(endsPhrase('one two three four five six seven eight')).toBe(true);
  });
});

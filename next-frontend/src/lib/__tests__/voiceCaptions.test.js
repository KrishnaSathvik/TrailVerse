import { describe, expect, it } from 'vitest';
import { createCaptionPacer, estimatedMarks, learnSpeed, spokenAt } from '../voiceCaptions';

const TEXT = 'Zion is dry through Monday, with highs in the mid fifties. Pack layers for the canyon floor.';
const FIRST = 'Zion is dry through Monday,';
// The whole answer arrives at once; it takes nine seconds to say.
const marks = [{ at: 0, length: TEXT.length, ms: 20000, endMs: 29000 }];
const turn = { id: 'a', text: TEXT, marks, updatedAt: 1000 };

describe('spokenAt', () => {
  it('reads the time of a character off the marks', () => {
    expect(spokenAt(marks, 0)).toBe(20000);
    expect(spokenAt(marks, TEXT.length)).toBe(29000);
    expect(spokenAt([], 5)).toBe(0);
  });
});

describe('caption pacer', () => {
  it('shows nothing before the voice starts, then one phrase at a time in step with it', () => {
    const pacer = createCaptionPacer();
    expect(pacer.step({ now: 1000, audible: false, turn })).toBe(0);
    expect(pacer.step({ now: 1300, audible: true, turn })).toBe(FIRST.length);
    expect(pacer.step({ now: 2300, audible: true, turn })).toBe(FIRST.length);
    let shown = FIRST.length;
    for (let now = 2400; now < 10300; now += 100) {
      const next = pacer.step({ now, audible: true, turn });
      expect(next).toBeGreaterThanOrEqual(shown);
      // Never far ahead of the voice: the phrase on its way starts where the voice is.
      if (next > shown) expect(spokenAt(marks, shown) - 20000).toBeLessThanOrEqual(now - 1300 + 120);
      shown = next;
    }
    expect(shown).toBe(TEXT.length);
  });

  it('holds back a phrase that may still grow', () => {
    const pacer = createCaptionPacer();
    const half = { id: 'a', text: 'Zion is', marks: [{ at: 0, length: 7, ms: 0, endMs: 300 }], updatedAt: 5000 };
    expect(pacer.step({ now: 5000, audible: true, turn: half })).toBe(0);
    expect(pacer.step({ now: 5100, audible: true, turn: { ...half, text: FIRST, updatedAt: 5100 } })).toBe(FIRST.length);
  });

  it('shows the rest once the answer was heard, or the voice went quiet', () => {
    const heard = createCaptionPacer();
    heard.step({ now: 1300, audible: true, turn });
    expect(heard.step({ now: 1400, audible: false, finished: true, turn })).toBe(TEXT.length);

    const quiet = createCaptionPacer();
    quiet.step({ now: 1300, audible: true, turn });
    expect(quiet.step({ now: 2700, audible: false, turn })).toBe(FIRST.length);
    expect(quiet.step({ now: 2900, audible: false, turn })).toBe(TEXT.length);
  });

  it('waits while an earlier answer is still being said', () => {
    const pacer = createCaptionPacer();
    pacer.step({ now: 1000, audible: true, turn: { ...turn, id: 'first', ownClock: true } });
    const second = { ...turn, id: 'second', ownClock: true, marks: estimatedMarks(TEXT) };
    for (let now = 1100; now < 6000; now += 100) expect(pacer.step({ now, audible: false, waiting: true, turn: second })).toBe(0);
    expect(pacer.step({ now: 6000, audible: true, turn: second })).toBe(FIRST.length);
  });

  it('shows answers in full when no sound can be measured', () => {
    const pacer = createCaptionPacer();
    expect(pacer.step({ now: 1000, audible: false, turn })).toBe(0);
    expect(pacer.step({ now: 2600, audible: false, turn })).toBe(TEXT.length);
  });
});

describe('learnSpeed', () => {
  it('moves toward what was measured and ignores very short answers', () => {
    expect(learnSpeed(15, 180, 10000)).toBe(16.5);
    expect(learnSpeed(15, 10, 10000)).toBe(15);
    expect(learnSpeed(15, 1000, 2000)).toBe(17.5);
  });
});

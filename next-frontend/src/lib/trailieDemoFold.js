const FOLD_OVER_WORDS = 120;
const MIN_HIDDEN_WORDS = 40;
const THIN_OPENING_WORDS = 32;

const words = (text) => text.split(/\s+/).filter(Boolean).length;
const isList = (block) => /^(?:[-*]|\d+\.)\s/.test(block || '');

/**
 * Splits a recorded answer at one of its own paragraph breaks, so the demo can
 * show the main part first. `lead` + blank line + `rest` is always the recorded
 * text, word for word. Short answers come back whole.
 */
export function splitDemoAnswer(text = '') {
  const whole = { lead: text, rest: '' };
  const blocks = text.split(/\n{2,}/);
  if (blocks.length < 2 || words(text) <= FOLD_OVER_WORDS) return whole;

  let take = 1;
  const planDays = isList(blocks[1]) && /\bDay 1\b/.test(blocks[1]);
  // An opening that introduces a list needs it; a one-liner needs its next paragraph.
  if (/:\s*$/.test(blocks[0]) || planDays) take = 2;
  else if (words(blocks[0]) < THIN_OPENING_WORDS && !isList(blocks[1])) take = 2;

  const rest = blocks.slice(take).join('\n\n');
  if (words(rest) < MIN_HIDDEN_WORDS) return whole;
  return { lead: blocks.slice(0, take).join('\n\n'), rest };
}

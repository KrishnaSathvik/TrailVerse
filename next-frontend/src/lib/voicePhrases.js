/**
 * Spoken text in short phrases, the unit the captions appear in. The split only
 * looks backwards, so phrases already on screen never change as more text arrives.
 */
const MIN_WORDS = 3;
const MAX_WORDS = 8;
const PAUSE = /[,;:\u2014]["'\u2019\u201d)\]]*$/;
const SENTENCE_END = /[.!?]["'\u2019\u201d)\]]*$/;

const isOver = (words, lastWord) =>
  words >= MAX_WORDS || SENTENCE_END.test(lastWord) || (words >= MIN_WORDS && PAUSE.test(lastWord));

/** The phrases of `text`, in order; joined, they are `text` again. */
export function splitPhrases(text) {
  const phrases = [];
  let phrase = '';
  let words = 0;
  for (const word of String(text || '').match(/\s*\S+|\s+$/g) || []) {
    phrase += word;
    if (!word.trim()) continue;
    words += 1;
    if (isOver(words, word)) {
      phrases.push(phrase);
      phrase = '';
      words = 0;
    }
  }
  if (phrase) phrases.push(phrase);
  return phrases;
}

/** Whether the last phrase is over, or may still grow with the next words. */
export function endsPhrase(phrase) {
  const words = String(phrase || '').trim().split(/\s+/).filter(Boolean);
  return words.length > 0 && isOver(words.length, words[words.length - 1]);
}

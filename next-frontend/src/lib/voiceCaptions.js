import { endsPhrase, splitPhrases } from './voicePhrases';

/**
 * Keeps Trailie's words on screen in step with Trailie's voice.
 *
 * The words reach the browser ahead of the sound. Each answer therefore carries
 * `marks`: where in the text each piece starts and when it is spoken. GPT-Live
 * sends those times. Realtime sends none, so they are estimated from how fast
 * Trailie has been talking.
 */

const LEAD_MS = 120; // a phrase may appear just before it is heard
const QUIET_MS = 1500; // the voice has stopped: show whatever is left
const SETTLED_MS = 450; // no new words for this long: an unfinished phrase may show
const DEFAULT_CHARS_PER_SECOND = 15;
const MIN_CHARS_PER_SECOND = 11;
const MAX_CHARS_PER_SECOND = 20;

/** When the character at `index` is spoken, on the answer's own timeline. */
export function spokenAt(marks, index) {
  let mark = null;
  for (const candidate of marks || []) {
    if (candidate.at > index) break;
    mark = candidate;
  }
  if (!mark) return marks?.[0]?.ms ?? 0;
  const share = mark.length > 0 ? Math.min(1, (index - mark.at) / mark.length) : 0;
  return mark.ms + share * Math.max(0, (mark.endMs ?? mark.ms) - mark.ms);
}

/** One estimated mark for an answer whose timing OpenAI doesn't send. */
export function estimatedMarks(text, charsPerSecond = DEFAULT_CHARS_PER_SECOND) {
  const length = String(text || '').length;
  return [{ at: 0, length, ms: 0, endMs: (length / charsPerSecond) * 1000 }];
}

/** How fast Trailie talks, corrected by an answer that was just heard in full. */
export function learnSpeed(previous, characters, milliseconds) {
  if (characters < 40 || milliseconds < 1500) return previous;
  const measured = Math.min(MAX_CHARS_PER_SECOND, Math.max(MIN_CHARS_PER_SECOND, characters / (milliseconds / 1000)));
  return previous * 0.5 + measured * 0.5;
}

/**
 * Says how much of the current answer to show. Call `step` on every frame with
 * the newest answer and whether Trailie can be heard right now.
 */
export function createCaptionPacer() {
  let turnId = null;
  let shown = 0;
  let anchor = null; // { wall, ms }: the moment the voice was at `ms` on the timeline
  let audibleSince = null;
  let lastAudible = null;
  let firstSeen = 0;

  return {
    /**
     * @param {object} input
     * @param {number} input.now
     * @param {boolean} input.audible
     * @param {boolean} [input.finished] the answer was heard to the end
     * @param {boolean} [input.waiting] something else is still being said first
     * @param {{id: string, text: string, marks: object[], updatedAt: number, done?: boolean, ownClock?: boolean}|null} input.turn
     *   ownClock: the marks count from the start of this answer, not of the call
     * @returns {number} how many characters to show
     */
    step({ now, audible, finished = false, waiting = false, turn }) {
      if (!turn) return 0;
      if (turn.id !== turnId) {
        turnId = turn.id;
        shown = 0;
        firstSeen = now;
        if (turn.ownClock || !audible) anchor = null;
        audibleSince = null;
      }
      if (waiting) {
        firstSeen = now;
        return shown;
      }
      if (audible) {
        if (audibleSince == null) audibleSince = now;
        lastAudible = now;
      }

      const length = turn.text.length;
      if (finished) {
        shown = length;
        return shown;
      }

      const settledFor = now - (turn.updatedAt ?? 0);
      const quietFor = now - Math.max(lastAudible ?? 0, firstSeen);
      if (quietFor > QUIET_MS) {
        if (settledFor > SETTLED_MS) shown = length;
        // The next words start a new stretch of speech.
        anchor = null;
        audibleSince = null;
        return shown;
      }
      if (shown >= length) return shown;
      if (!anchor && audibleSince != null) anchor = { wall: audibleSince, ms: spokenAt(turn.marks, shown) };
      if (!anchor) return shown;

      const voiceAt = anchor.ms + (now - anchor.wall) + LEAD_MS;
      const phrases = splitPhrases(turn.text);
      let start = 0;
      phrases.forEach((phrase, index) => {
        const end = start + phrase.length;
        const whole = index < phrases.length - 1 || turn.done || endsPhrase(phrase) || settledFor > SETTLED_MS;
        if (end > shown && start <= shown && whole && spokenAt(turn.marks, Math.max(start, shown)) <= voiceAt) shown = end;
        start = end;
      });
      return shown;
    },
  };
}

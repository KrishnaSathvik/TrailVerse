/**
 * A GPT-Live call as turns.
 *
 * GPT-Live sends pieces of text with the time each was spoken, for the visitor
 * and for Trailie, and never says where a turn starts or ends. The times decide:
 * a question always sits above its answer, even when its words arrive late.
 */

const SLACK_MS = 250; // the times are approximate
const CARRY_ON_MS = 1200; // a short remark doesn't cut the other side's turn in two

function turnFor(turns, role, startMs) {
  let index = turns.length - 1;
  while (index >= 0 && turns[index].startMs > startMs + SLACK_MS) index -= 1;
  if (index >= 0 && turns[index].role === role) return { index };
  const own = turns[index - 1];
  if (own?.role === role && startMs - own.endMs < CARRY_ON_MS) return { index: index - 1 };
  return { insertAt: index + 1 };
}

const ROLES = {
  'session.input_transcript.delta': 'user',
  'session.output_transcript.delta': 'assistant',
};

export function applyLiveTranscriptEvent(turns, event, now = Date.now()) {
  const role = ROLES[event?.type];
  const delta = typeof event?.delta === 'string' ? event.delta : '';
  if (!role || !delta) return turns;
  const last = turns[turns.length - 1];
  const startMs = Number.isFinite(event.start_ms) ? event.start_ms : last?.endMs ?? 0;
  const endMs = Number.isFinite(event.end_ms) ? Math.max(event.end_ms, startMs) : startMs;

  const { index, insertAt } = turnFor(turns, role, startMs);
  const next = turns.slice();
  if (index === undefined) {
    const text = delta.trimStart();
    if (!text) return turns;
    next.splice(insertAt, 0, {
      id: `${role}-${startMs}`, role, text, startMs, endMs, updatedAt: now,
      marks: [{ at: 0, length: text.length, ms: startMs, endMs }],
    });
    return next;
  }
  const turn = turns[index];
  next[index] = {
    ...turn,
    text: turn.text + delta,
    endMs: Math.max(turn.endMs, endMs),
    updatedAt: now,
    marks: [...turn.marks, { at: turn.text.length, length: delta.length, ms: startMs, endMs }],
  };
  return next;
}

const MAX_SOURCES = 3;

/** The websites a web search answer names, one per site, from a finished lookup item. */
export function sourcesFrom(item) {
  if (item?.type !== 'message') return [];
  const sources = [];
  for (const part of Array.isArray(item.content) ? item.content : []) {
    for (const note of Array.isArray(part?.annotations) ? part.annotations : []) {
      if (note?.type !== 'url_citation') continue;
      try {
        const url = new URL(note.url);
        const site = url.hostname.replace(/^www\./, '');
        if (url.protocol === 'https:' && !sources.some((s) => s.site === site)) sources.push({ site, url: url.href });
      } catch {
        // Not a web address: leave it out.
      }
    }
  }
  return sources.slice(0, MAX_SOURCES);
}

/** Puts sources under the answer they belong to; null while that answer hasn't started. */
export function attachSources(turns, sources) {
  const last = turns[turns.length - 1];
  if (!sources.length) return turns;
  if (last?.role !== 'assistant') return null;
  const merged = [...(last.sources || [])];
  for (const source of sources) if (!merged.some((s) => s.site === source.site)) merged.push(source);
  return [...turns.slice(0, -1), { ...last, sources: merged.slice(0, MAX_SOURCES) }];
}

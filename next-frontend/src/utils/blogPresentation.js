/**
 * Look of a stored blog post, applied when it is shown. The stored HTML is never
 * edited and no text or link changes: these only add wrappers and classes for
 * styles/blog-prose.css. String based, so server and client output match.
 */

const TAG = /<!--[\s\S]*?-->|<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const VOID = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'source', 'track', 'wbr']);
const HEADING = /^h([1-6])$/;

/** Headings (and rules) that are direct children of the post, or [] when the HTML isn't balanced. */
function topLevelMarks(html) {
  const marks = [];
  let depth = 0;
  let open = null;
  for (const match of html.matchAll(TAG)) {
    const [text, slash, name, attrs] = match;
    if (!name) continue;
    const tag = name.toLowerCase();
    if (VOID.has(tag) || attrs.endsWith('/')) {
      if (tag === 'hr' && depth === 0) marks.push({ start: match.index });
    } else if (slash) {
      depth -= 1;
      if (depth < 0) return [];
      if (depth === 0 && open) {
        marks.push({ ...open, innerEnd: match.index, end: match.index + text.length });
        open = null;
      }
    } else {
      const level = HEADING.exec(tag)?.[1];
      if (level && depth === 0) open = { level: Number(level), start: match.index, innerStart: match.index + text.length };
      depth += 1;
    }
  }
  return depth === 0 ? marks : [];
}

const SPACE = '(?:\\s|&nbsp;)';
const CLOCK = `\\d{1,2}(?::\\d{2})?${SPACE}*(?:a\\.m\\.|p\\.m\\.|am\\b|pm\\b)`;
const RANGE = `(?:\\d{1,2}(?::\\d{2})?${SPACE}*(?:–|-|to)${SPACE}*)?${CLOCK}(?:${SPACE}*(?:–|-|to)${SPACE}*${CLOCK})?`;
const DAYPART = '(?:(?:early|mid|late)[- ]?)?(?:morning|afternoon|evening)|midday|noon|night|sunrise|sunset';
const OPENING = '(<(?:strong|b|em|span)\\b[^>]*>)?';
const CLOSING = '(</(?:strong|b|em|span)>)?';
const lead = (time) => new RegExp(`^\\s*${OPENING}(${time})(${SPACE}*:)${CLOSING}(?:\\s|&nbsp;)+(?=\\S)`, 'i');
const CLOCK_LEAD = lead(RANGE);
const DAYPART_LEAD = lead(DAYPART);
const HAS_CLOCK_LEAD = new RegExp(`${CLOCK}${SPACE}*:`, 'i');

/**
 * "8:00 a.m.: Hidden Valley" headings and the text under them become one stop, with
 * the time above the heading. "Evening: Dinner" counts only next to a clock time.
 */
export function presentTimedHeadings(html = '') {
  if (!html || !HAS_CLOCK_LEAD.test(html)) return html;
  const marks = topLevelMarks(html).map((mark) => {
    const inner = mark.level >= 3 && mark.level <= 4 ? html.slice(mark.innerStart, mark.innerEnd) : '';
    return { ...mark, inner, time: CLOCK_LEAD.exec(inner), part: DAYPART_LEAD.exec(inner) };
  });
  const adopt = (mark, neighbor) => {
    if (mark && !mark.time && mark.part && neighbor?.time && neighbor.level === mark.level) mark.time = mark.part;
  };
  marks.forEach((mark, index) => adopt(mark, marks[index - 1]));
  for (let index = marks.length - 2; index >= 0; index -= 1) adopt(marks[index], marks[index + 1]);

  let out = '';
  let from = 0;
  marks.forEach((mark, index) => {
    if (!mark.time) return;
    const [matched, opening = '', time, colon, closing = ''] = mark.time;
    const end = marks[index + 1]?.start ?? html.length;
    const rest = mark.inner.slice(matched.length);
    out += html.slice(from, mark.start)
      + '<div class="blog-stop">'
      + html.slice(mark.start, mark.innerStart)
      + `<span class="blog-stop__time">${time}<span class="sr-only">${colon} </span></span>`
      + (closing ? rest : opening + rest)
      + html.slice(mark.innerEnd, end)
      + '</div>';
    from = end;
  });
  return out + html.slice(from);
}

/** "Day 1: Classic Joshua Tree": the part after the colon turns gray, as in page headlines. */
export function presentSplitHeadings(html = '') {
  return html.replace(/(<h2\b[^>]*>)([^<]*?:)\s+([^<]*\S)\s*(<\/h2>)/gi, '$1$2 <span class="tv-soft">$3</span>$4');
}

/** A paragraph that is only one bold question, as in post FAQs. */
export function presentQuestions(html = '') {
  return html.replace(/<p>(\s*<(strong|b)>[^<]*\?\s*<\/\2>\s*<\/p>)/gi, '<p class="blog-question">$1');
}

const CHECK_ITEM = /<li\b[^>]*>\s*(?:<p\b[^>]*>)?\s*\[(\s|&nbsp;|x)?\]\s*([\s\S]*?)<\/li>/gi;
const NOT_ONE_LINE = /<(?:li|ul|ol|div|table|input|label)\b|<\/p>\s*<p\b/i;

/** "[ ] Water" list items become rows to tick; "[x]" ones start ticked. hooks/useChecklistTicks.js keeps them. */
export function presentChecklists(html = '') {
  return html.replace(CHECK_ITEM, (item, mark, inner) => {
    if (NOT_ONE_LINE.test(inner)) return item;
    const text = inner.replace(/<\/p>\s*$/i, '').trim();
    return `<li class="blog-check"><label><input type="checkbox"${/x/i.test(mark) ? ' checked' : ''}><span>${text}</span></label></li>`;
  });
}

export function presentBlogHtml(html = '') {
  return presentTimedHeadings(presentSplitHeadings(presentQuestions(presentChecklists(html))));
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (text) => text
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name) => ENTITIES[name])
  .replace(/\s+/g, ' ')
  .trim();

/** Contents list from the post's own headings: its h2s, or h3s when it has fewer than two. */
export function blogContents(headings = []) {
  const level = [2, 3].find((candidate) => headings.filter((heading) => heading.level === candidate).length > 1);
  return level
    ? headings.filter((heading) => heading.level === level).map(({ id, text }) => ({ id, title: decode(text) }))
    : [];
}

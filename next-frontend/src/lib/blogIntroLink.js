/**
 * Places one plain Trailie link under a post's intro when the post is shown.
 * Stored post content is never changed, so emails, PDFs and page descriptions
 * don't pick it up. String based: the same HTML comes out on server and client.
 */

const LEADING_PARAGRAPH = /^\s*<p\b[^>]*>([\s\S]*?)<\/p>/i;
const MAX_INTRO_PARAGRAPHS = 5;
const SHORT_LEAD_IN = 60;

const textOf = (html) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A line set as a paragraph but used as a heading, e.g. "<strong>What changed in 2026</strong>". */
const looksLikeHeading = (text) => text.length <= 100 && !/[.!?…:]["”’')\]]*$/.test(text);

/** Character offset where the intro ends: after the opening paragraphs, or 0 when there are none. */
export function introEndIndex(html = '') {
  const ends = [];
  let index = 0;
  while (ends.length < MAX_INTRO_PARAGRAPHS) {
    const match = LEADING_PARAGRAPH.exec(html.slice(index));
    if (!match || /<img\b/i.test(match[1])) break;
    const text = textOf(match[1]);
    if (text && looksLikeHeading(text)) break;
    index += match[0].length;
    if (text) ends.push({ index, text });
  }
  // A caption above its image, or a line that leads into what follows, stays with it.
  const last = ends[ends.length - 1];
  const imageNext = /^\s*(<p\b[^>]*>\s*)?<(img|figure)\b/i.test(html.slice(index));
  if (ends.length > 1 && (imageNext || last.text.endsWith(':') || last.text.length < SHORT_LEAD_IN)) ends.pop();
  return ends.length ? ends[ends.length - 1].index : 0;
}

/** @param {{ label: string, href: string } | null} ask */
export function insertIntroLink(html = '', ask = null) {
  if (!html || !ask?.href || !ask?.label) return html;
  const at = introEndIndex(html);
  // The author already links Trailie in the intro: don't add a second one there.
  if (/href="[^"]*\/plan-ai\b/i.test(html.slice(0, at))) return html;
  // A div, not a p: .blog-prose styles the first paragraph as the lead.
  const link = `<div class="blog-intro-link"><a href="${escapeHtml(ask.href)}" rel="nofollow" data-placement="intro">${escapeHtml(ask.label).replace(/(\d)-(?=[a-z])/g, '$1&#8209;')}&nbsp;→</a></div>`;
  return html.slice(0, at) + link + html.slice(at);
}

/**
 * Gets blog tables ready for small screens when a post is shown. Works on the
 * HTML string so the server sends the finished table; no text or link changes.
 *
 * Tables with 3+ columns: each row becomes a short entry on phones, so every cell
 * carries its column name (data-label) and how many of six tracks it needs (data-span).
 * Columns of only short entries are marked (data-short) so they don't break over two lines.
 * Anything else keeps its shape and scrolls inside its own wrapper if it must.
 */

const TABLE = /<table\b([^>]*)>([\s\S]*?)<\/table>/gi;
const ROW = /(<tr\b[^>]*>)([\s\S]*?)(<\/tr>)/gi;
const CELL = /<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
const MERGED = /\b(?:col|row)span\s*=\s*["']?(?!["']?1\b)\d/i;

const SHORT = 10;
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const longestWord = (text) => Math.max(0, ...text.split(' ').map((word) => word.length));

function addClass(attrs, name) {
  return /\bclass\s*=\s*"/i.test(attrs)
    ? attrs.replace(/\bclass\s*=\s*"/i, (match) => `${match}${name} `)
    : `${attrs} class="${name}"`;
}

const cellsOf = (row) => [...row.matchAll(CELL)].map(([, tag, attrs, inner]) => ({ tag: tag.toLowerCase(), attrs, text: textOf(inner) }));

/** Column widths on a phone, in sixths: three short facts, two medium ones or one long one per line. */
function columnSpans(labels, rows) {
  const fits = labels.map((label, column) => {
    const texts = [label, ...rows.map((row) => row[column].text)];
    const longest = Math.max(...texts.map((text) => text.length));
    const word = Math.max(...texts.map(longestWord));
    if (longest <= 12 && word <= 11) return 2;
    return longest <= 42 && word <= 16 ? 3 : 6;
  });
  const spans = labels.map(() => 6);
  let column = 1;
  while (column < labels.length) {
    const next = fits.slice(column, column + 3);
    if (next.length === 3 && next.every((fit) => fit === 2)) {
      spans.fill(2, column, column + 3);
      column += 3;
    } else if (next.length > 1 && next[0] <= 3 && next[1] <= 3) {
      spans.fill(3, column, column + 2);
      column += 2;
    } else {
      column += 1;
    }
  }
  return spans;
}

function enhanceTable(html, attrs, inner) {
  if (/<table\b/i.test(inner)) return html;
  const rows = [...inner.matchAll(ROW)].map((match) => cellsOf(match[2]));
  const [header = [], ...body] = rows;
  // TipTap puts the header cells in the first tbody row, not in a thead.
  const hasHeader = header.length > 1 && header.every((cell) => cell.tag === 'th');
  const stacks = hasHeader && header.length >= 3 && body.length > 0 && !MERGED.test(inner)
    && body.every((row) => row.length === header.length);

  if (!stacks) {
    return `<div class="blog-table-wrap"><table${addClass(attrs, 'blog-table-scroll')}>${inner}</table></div>`;
  }

  const labels = header.map((cell) => cell.text);
  const spans = columnSpans(labels, body);
  const short = labels.map((_, column) => rows.every((row) => row[column].text.length <= SHORT));
  let rowIndex = -1;
  const content = inner.replace(ROW, (row, open, cells, close) => {
    rowIndex += 1;
    if (rowIndex === 0) return `${open.replace(/^<tr\b([^>]*)>$/i, (_, rowAttrs) => `<tr${addClass(rowAttrs, 'blog-table-header-row')}>`)}${cells}${close}`;
    let column = -1;
    return open + cells.replace(CELL, (cell, tag, cellAttrs, cellInner) => {
      column += 1;
      const label = labels[column].replace(/"/g, '&quot;');
      return `<${tag}${cellAttrs} data-label="${label}" data-span="${spans[column]}"${short[column] ? ' data-short' : ''}>${cellInner}</${tag}>`;
    }) + close;
  });
  return `<div class="blog-table-wrap"><table${addClass(attrs, 'blog-table-stack')}>${content}</table></div>`;
}

export function enhanceBlogTablesInHtml(html = '') {
  return html ? html.replace(TABLE, enhanceTable) : html;
}

/**
 * Blog widget markers.
 *
 * A post asks for a live widget with a paragraph that holds only a marker:
 *
 *   {{tv:alerts jotr}}          live NPS alerts for a park
 *   {{tv:alerts jotr compact}}  one line: how many alerts, linking to the list
 *   {{tv:trails}}               sort and difficulty filters for the table just above
 *   {{tv:lodging jotr}}         official campgrounds + plain lodging searches
 *
 * Markers are plain text on purpose: the admin TipTap editor keeps a plain
 * paragraph but drops unknown tags and data- attributes. A marker with an
 * unknown name, an unknown park code or extra words renders nothing, and the
 * marker text itself never reaches the reader (see stripBlogWidgetMarkers for
 * places the post leaves the page: PDF export, email, meta descriptions).
 *
 * Keep the marker pattern in step with server/src/utils/blogWidgetMarkers.js.
 */
import parkSlugs from '@/data/park-slugs.json';
import { MARKER_PARAGRAPH_SOURCE, hasBlogWidgetMarkers, stripBlogWidgetMarkers } from './blogWidgetMarkers';

export { hasBlogWidgetMarkers, stripBlogWidgetMarkers };

const KNOWN_PARK_CODES = new Set(
  (Array.isArray(parkSlugs) ? parkSlugs : [])
    .map((park) => String(park?.parkCode || '').trim().toLowerCase())
    .filter(Boolean)
);

export function isKnownParkCode(code) {
  return KNOWN_PARK_CODES.has(String(code || '').toLowerCase());
}

/**
 * Whitelisted widgets and the arguments each accepts. A parse returns the
 * props for the component, or null when the marker is not valid.
 */
const WIDGETS = {
  alerts: (args) => {
    const [parkCode, mode, ...rest] = args;
    if (!isKnownParkCode(parkCode) || rest.length) return null;
    if (mode && mode !== 'compact') return null;
    return { parkCode: parkCode.toLowerCase(), compact: mode === 'compact' };
  },
  trails: (args) => (args.length ? null : {}),
  lodging: (args) => {
    const [parkCode, ...rest] = args;
    if (!isKnownParkCode(parkCode) || rest.length) return null;
    return { parkCode: parkCode.toLowerCase() };
  },
};

export const BLOG_WIDGET_NAMES = Object.keys(WIDGETS);

export function parseBlogWidgetMarker(name, argText = '') {
  const parse = WIDGETS[String(name || '').toLowerCase()];
  if (!parse) return null;
  const args = String(argText || '').trim().split(/\s+/).filter(Boolean).map((a) => a.toLowerCase());
  const props = parse(args);
  return props ? { name: String(name).toLowerCase(), props } : null;
}

const TABLE_RE = /<table\b[\s\S]*?<\/table>/gi;
// What may sit between the table and the trails marker: whitespace, empty
// paragraphs, or a TipTap table wrapper's closing tag.
const TRAILING_FILLER_RE = /^(?:\s|&nbsp;|&#160;|<p\b[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/p>|<\/div>)*$/i;

/**
 * Finds the last <table> in an HTML chunk when nothing but empty space comes
 * after it. Returns { before, tableHtml, after } or null.
 */
export function extractTrailingTable(html = '') {
  const source = String(html || '');
  let last = null;
  for (const match of source.matchAll(TABLE_RE)) last = match;
  if (!last) return null;
  const end = last.index + last[0].length;
  const after = source.slice(end);
  if (!TRAILING_FILLER_RE.test(after)) return null;
  return { before: source.slice(0, last.index), tableHtml: last[0], after };
}

function cellText(html = '') {
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&ndash;/g, '–')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strips a TipTap <p> wrapper so a cell's inner HTML renders inline. */
function cellInnerHtml(html = '') {
  const trimmed = String(html).trim();
  const single = trimmed.match(/^<p\b[^>]*>([\s\S]*)<\/p>$/i);
  if (single && !/<p\b/i.test(single[1])) return single[1];
  return trimmed;
}

/**
 * Parses a simple post table (markdown import or TipTap) into headers and
 * rows. Works without a DOM so the server render shows the same table.
 * Returns null for tables with merged cells or no header row.
 */
export function parseBlogTable(tableHtml = '') {
  const rows = [];
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  for (const rowMatch of String(tableHtml).matchAll(rowRe)) {
    const cells = [];
    const cellRe = /<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    for (const cellMatch of rowMatch[1].matchAll(cellRe)) {
      const attrs = cellMatch[2] || '';
      const span = attrs.match(/\b(?:colspan|rowspan)\s*=\s*["']?(\d+)/gi) || [];
      if (span.some((s) => Number(s.replace(/\D/g, '')) > 1)) return null;
      cells.push({
        header: cellMatch[1].toLowerCase() === 'th',
        html: cellInnerHtml(cellMatch[3]),
        text: cellText(cellMatch[3]),
      });
    }
    if (cells.length) rows.push(cells);
  }
  if (rows.length < 2) return null;
  const [headerRow, ...bodyRows] = rows;
  if (!headerRow.every((cell) => cell.header)) return null;
  const width = headerRow.length;
  if (width < 2 || bodyRows.some((row) => row.length !== width)) return null;
  return {
    headers: headerRow.map((cell) => ({ html: cell.html, text: cell.text })),
    rows: bodyRows.map((row) => row.map((cell) => ({ html: cell.html, text: cell.text }))),
  };
}

/**
 * Splits post HTML into html and widget segments.
 *
 * Invalid markers are dropped (render nothing). A trails marker takes the
 * table right above it out of the preceding html segment; with no table
 * there, the marker is dropped and the HTML stays as it was.
 */
export function splitBlogContent(html = '') {
  const source = String(html || '');
  const segments = [];
  const re = new RegExp(MARKER_PARAGRAPH_SOURCE, 'gi');
  let lastIndex = 0;
  let widgetIndex = 0;

  const pushHtml = (chunk) => {
    if (!chunk) return;
    const prev = segments[segments.length - 1];
    if (prev?.type === 'html') prev.html += chunk;
    else segments.push({ type: 'html', html: chunk });
  };

  for (const match of source.matchAll(re)) {
    pushHtml(source.slice(lastIndex, match.index));
    lastIndex = match.index + match[0].length;

    const widget = parseBlogWidgetMarker(match[1], match[2]);
    if (!widget) continue;

    if (widget.name === 'trails') {
      const prev = segments[segments.length - 1];
      const found = prev?.type === 'html' ? extractTrailingTable(prev.html) : null;
      const table = found ? parseBlogTable(found.tableHtml) : null;
      if (!found || !table) continue;
      prev.html = found.before + found.after;
      if (!prev.html.trim()) segments.pop();
      widget.props = { table };
    }

    segments.push({ type: 'widget', key: `${widget.name}-${widgetIndex}`, name: widget.name, props: widget.props });
    widgetIndex += 1;
  }

  pushHtml(source.slice(lastIndex));
  return segments;
}

// ---------- Trail table helpers ----------

const DIFFICULTY_LEVELS = [
  { key: 'easy', label: 'Easy', re: /\beasy\b/i },
  { key: 'moderate', label: 'Moderate', re: /\bmoderate\b/i },
  { key: 'strenuous', label: 'Strenuous', re: /\b(strenuous|hard|difficult|challenging)\b/i },
];

export function difficultyLevel(text = '') {
  const value = String(text || '');
  // "Moderate to strenuous" counts as the harder level.
  for (let i = DIFFICULTY_LEVELS.length - 1; i >= 0; i -= 1) {
    if (DIFFICULTY_LEVELS[i].re.test(value)) return DIFFICULTY_LEVELS[i].key;
  }
  return null;
}

export function difficultyLabel(key) {
  return DIFFICULTY_LEVELS.find((level) => level.key === key)?.label || key;
}

export const DIFFICULTY_ORDER = DIFFICULTY_LEVELS.map((level) => level.key);

/**
 * A number to sort a cell by, or null for text. Reads the first number in the
 * cell ("1.1 mi", "1,050 ft", "30–45 min"); a time given in hours is turned
 * into minutes so "45 min" sorts before "1 hr".
 */
export function sortValue(text = '') {
  const value = String(text || '');
  const match = value.match(/(\d[\d,]*(?:\.\d+)?|\.\d+)/);
  if (!match) return null;
  let n = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const after = value.slice(match.index);
  if (/^[^a-z]*(hr|hrs|hour|hours)\b/i.test(after)) n *= 60;
  return n;
}

export function findDifficultyColumn(headers = []) {
  return headers.findIndex((header) => /difficulty|level/i.test(header?.text || ''));
}

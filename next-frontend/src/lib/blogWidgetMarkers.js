/**
 * The {{tv:...}} marker pattern alone, with no park data, so places that only
 * strip markers (PDF export) stay small. See lib/blogWidgets.js.
 *
 * Keep in step with server/src/utils/blogWidgetMarkers.js.
 */

// A paragraph (any attributes) holding only a marker, with optional spaces or
// &nbsp; around it. Names and args are lowercase letters, digits and dashes.
export const MARKER_PARAGRAPH_SOURCE =
  '<p\\b[^>]*>(?:\\s|&nbsp;|&#160;)*\\{\\{\\s*tv:([a-z0-9-]+)((?:\\s+[a-z0-9-]+)*)\\s*\\}\\}(?:\\s|&nbsp;|&#160;)*</p>';

// Any marker text at all, for stripping wherever HTML becomes text.
export const MARKER_TEXT_SOURCE = '\\{\\{\\s*tv:[a-z0-9-]+(?:\\s+[a-z0-9-]+)*\\s*\\}\\}';

/** True when the HTML holds at least one marker paragraph, valid or not. */
export function hasBlogWidgetMarkers(html = '') {
  return new RegExp(MARKER_PARAGRAPH_SOURCE, 'i').test(String(html || ''));
}

/**
 * Removes marker paragraphs, then any marker text left inside other markup,
 * so exports and previews never show raw {{tv:...}} text.
 */
export function stripBlogWidgetMarkers(html = '') {
  if (!html) return html || '';
  return String(html)
    .replace(new RegExp(MARKER_PARAGRAPH_SOURCE, 'gi'), '')
    .replace(new RegExp(MARKER_TEXT_SOURCE, 'gi'), '');
}


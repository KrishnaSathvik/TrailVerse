'use strict';

/**
 * Blog posts can ask for live widgets with a paragraph that holds only a
 * marker such as {{tv:alerts jotr}} (see next-frontend/src/lib/blogWidgets.js).
 * The website swaps those for widgets; everywhere else the post's HTML leaves
 * the site (meta descriptions, emails), the markers are removed so nobody
 * sees raw {{...}} text.
 *
 * Keep the pattern in step with next-frontend/src/lib/blogWidgetMarkers.js.
 */

const MARKER_PARAGRAPH_SOURCE =
  '<p\\b[^>]*>(?:\\s|&nbsp;|&#160;)*\\{\\{\\s*tv:([a-z0-9-]+)((?:\\s+[a-z0-9-]+)*)\\s*\\}\\}(?:\\s|&nbsp;|&#160;)*</p>';
const MARKER_TEXT_SOURCE = '\\{\\{\\s*tv:[a-z0-9-]+(?:\\s+[a-z0-9-]+)*\\s*\\}\\}';

function stripBlogWidgetMarkers(html = '') {
  if (!html) return html || '';
  return String(html)
    .replace(new RegExp(MARKER_PARAGRAPH_SOURCE, 'gi'), '')
    .replace(new RegExp(MARKER_TEXT_SOURCE, 'gi'), '');
}

/**
 * The opening of a post's content as plain text, for places that fall back
 * to it when a post has no excerpt: markers and tags removed, entities for
 * spaces and ampersands decoded, whitespace collapsed.
 */
function blogContentPreviewText(html = '', maxLength = 200) {
  const text = stripBlogWidgetMarkers(html)
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

module.exports = { MARKER_PARAGRAPH_SOURCE, stripBlogWidgetMarkers, blogContentPreviewText };

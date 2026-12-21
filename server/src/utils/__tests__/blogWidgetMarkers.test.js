const fs = require('fs');
const path = require('path');
const { stripBlogWidgetMarkers, blogContentPreviewText, MARKER_PARAGRAPH_SOURCE } = require('../blogWidgetMarkers');

describe('blog widget markers on the server', () => {
  it('removes marker paragraphs and stray marker text', () => {
    const html = '<p>Intro</p><p>{{tv:alerts jotr}}</p><p>&nbsp;{{ tv:lodging jotr }}</p><li>x {{tv:trails}} y</li>';
    expect(stripBlogWidgetMarkers(html)).toBe('<p>Intro</p><li>x  y</li>');
    expect(stripBlogWidgetMarkers(null)).toBe('');
  });

  it('builds a plain-text fallback description without markers or tags', () => {
    const html = '<p>{{tv:alerts jotr compact}}</p><h2>Roll up</h2><p>Two days &amp; nights&nbsp;here.</p>';
    expect(blogContentPreviewText(html)).toBe('Roll up Two days & nights here.');
    expect(blogContentPreviewText('<p>abcdef</p>', 3)).toBe('abc');
    expect(blogContentPreviewText(undefined)).toBe('');
  });

  it('uses the same marker pattern as the website', () => {
    const frontend = fs.readFileSync(
      path.join(__dirname, '../../../../next-frontend/src/lib/blogWidgetMarkers.js'),
      'utf8'
    );
    expect(frontend).toContain(`'${MARKER_PARAGRAPH_SOURCE.replace(/\\/g, '\\\\')}'`);
  });
});

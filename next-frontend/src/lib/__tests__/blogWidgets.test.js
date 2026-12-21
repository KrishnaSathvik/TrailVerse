import { describe, expect, it } from 'vitest';
import {
  difficultyLevel,
  extractTrailingTable,
  hasBlogWidgetMarkers,
  isKnownParkCode,
  parseBlogTable,
  parseBlogWidgetMarker,
  sortValue,
  splitBlogContent,
  stripBlogWidgetMarkers,
} from '../blogWidgets';
import { stripBlogWidgetMarkers as stripFromSmallModule } from '../blogWidgetMarkers';
import { parseBlogHtml } from '../pdf/parseBlogHtml';

// Table as the admin markdown import writes it.
const MD_TABLE = '<table><thead><tr><th>Trail</th><th>Distance</th><th>Time</th><th>Difficulty</th></tr></thead>'
  + '<tbody><tr><td>Ryan Mountain</td><td>3 mi</td><td>1.5–2.5 hr</td><td>Strenuous</td></tr>'
  + '<tr><td>Cap Rock</td><td>0.4 mi</td><td>30–45 min</td><td>Easy</td></tr>'
  + '<tr><td>Mastodon Peak</td><td>3 mi</td><td>1.5–2.5 hr</td><td>Moderate</td></tr>'
  + '<tr><td><a href="/parks/jotr">Keys View</a></td><td>0.25 mi</td><td>30 min</td><td>Easy (short and steep)</td></tr></tbody></table>';

// The same kind of table after a TipTap save: header cells in the first row, <p> in cells.
const TIPTAP_TABLE = '<table style="min-width: 75px"><colgroup><col><col></colgroup><tbody>'
  + '<tr><th colspan="1" rowspan="1"><p>Trail</p></th><th colspan="1" rowspan="1"><p>Difficulty</p></th></tr>'
  + '<tr><td colspan="1" rowspan="1"><p>Hidden Valley</p></td><td colspan="1" rowspan="1"><p>Easy</p></td></tr>'
  + '</tbody></table>';

describe('blog widget markers', () => {
  it('knows park codes from the park list', () => {
    expect(isKnownParkCode('jotr')).toBe(true);
    expect(isKnownParkCode('JOTR')).toBe(true);
    expect(isKnownParkCode('zzzz')).toBe(false);
  });

  it('parses only whitelisted widgets with valid arguments', () => {
    expect(parseBlogWidgetMarker('alerts', ' jotr')).toEqual({ name: 'alerts', props: { parkCode: 'jotr', compact: false } });
    expect(parseBlogWidgetMarker('alerts', ' jotr compact')).toEqual({ name: 'alerts', props: { parkCode: 'jotr', compact: true } });
    expect(parseBlogWidgetMarker('lodging', ' jotr')).toEqual({ name: 'lodging', props: { parkCode: 'jotr' } });
    expect(parseBlogWidgetMarker('trails', '')).toEqual({ name: 'trails', props: {} });
    expect(parseBlogWidgetMarker('alerts', ' zzzz')).toBeNull();
    expect(parseBlogWidgetMarker('alerts', '')).toBeNull();
    expect(parseBlogWidgetMarker('alerts', ' jotr full')).toBeNull();
    expect(parseBlogWidgetMarker('lodging', ' jotr extra')).toBeNull();
    expect(parseBlogWidgetMarker('trails', ' jotr')).toBeNull();
    expect(parseBlogWidgetMarker('map', ' jotr-2day')).toBeNull();
    expect(parseBlogWidgetMarker('script', '')).toBeNull();
  });

  it('detects and strips marker paragraphs and stray marker text', () => {
    const html = '<p>Intro</p><p>{{tv:alerts jotr}}</p><p style="x">&nbsp;{{ tv:lodging jotr }}&nbsp;</p><li>see {{tv:trails}} here</li>';
    expect(hasBlogWidgetMarkers(html)).toBe(true);
    expect(hasBlogWidgetMarkers('<p>No markers {{other}}</p>')).toBe(false);
    expect(stripBlogWidgetMarkers(html)).toBe('<p>Intro</p><li>see  here</li>');
    expect(stripFromSmallModule(html)).toBe(stripBlogWidgetMarkers(html));
    expect(stripBlogWidgetMarkers('')).toBe('');
  });

  it('splits HTML around valid markers and drops invalid ones', () => {
    const segments = splitBlogContent('<p>A</p><p>{{tv:alerts jotr compact}}</p><p>B</p><p>{{tv:alerts nope}}</p><p>C</p><p>{{tv:lodging jotr}}</p>');
    expect(segments).toEqual([
      { type: 'html', html: '<p>A</p>' },
      { type: 'widget', key: 'alerts-0', name: 'alerts', props: { parkCode: 'jotr', compact: true } },
      { type: 'html', html: '<p>B</p><p>C</p>' },
      { type: 'widget', key: 'lodging-1', name: 'lodging', props: { parkCode: 'jotr' } },
    ]);
  });

  it('gives the trails widget the table right above it', () => {
    const segments = splitBlogContent(`<h2>Hikes</h2><p>Intro</p>${MD_TABLE}\n<p>{{tv:trails}}</p><p>After</p>`);
    expect(segments.map((s) => s.type)).toEqual(['html', 'widget', 'html']);
    expect(segments[0].html).toBe('<h2>Hikes</h2><p>Intro</p>\n');
    expect(segments[0].html).not.toContain('<table');
    const { table } = segments[1].props;
    expect(table.headers.map((h) => h.text)).toEqual(['Trail', 'Distance', 'Time', 'Difficulty']);
    expect(table.rows).toHaveLength(4);
    expect(table.rows[3][0].html).toBe('<a href="/parks/jotr">Keys View</a>');
    expect(segments[2].html).toBe('<p>After</p>');
  });

  it('drops a trails marker with no table right above it and keeps the HTML', () => {
    const html = `${MD_TABLE}<p>Text between</p><p>{{tv:trails}}</p>`;
    const segments = splitBlogContent(html);
    expect(segments).toEqual([{ type: 'html', html: `${MD_TABLE}<p>Text between</p>` }]);
  });

  it('reads TipTap tables and skips tables with merged cells', () => {
    const parsed = parseBlogTable(TIPTAP_TABLE);
    expect(parsed.headers.map((h) => h.text)).toEqual(['Trail', 'Difficulty']);
    expect(parsed.rows[0].map((c) => c.html)).toEqual(['Hidden Valley', 'Easy']);
    expect(parseBlogTable('<table><tr><th>A</th><th>B</th></tr><tr><td colspan="2">x</td></tr></table>')).toBeNull();
    expect(parseBlogTable('<table><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2</td></tr></table>')).toBeNull();
    expect(extractTrailingTable(`${TIPTAP_TABLE}<p></p>`)).not.toBeNull();
    expect(extractTrailingTable(`${TIPTAP_TABLE}<p>x</p>`)).toBeNull();
  });

  it('sorts distances, elevations and times as numbers', () => {
    expect(sortValue('0.25 mi')).toBe(0.25);
    expect(sortValue('1,050 ft')).toBe(1050);
    expect(sortValue('30–45 min')).toBe(30);
    expect(sortValue('1.5–2.5 hr')).toBe(90);
    expect(sortValue('1 hr')).toBe(60);
    expect(sortValue('Open')).toBeNull();
  });

  it('reads difficulty levels', () => {
    expect(difficultyLevel('Easy (short and steep)')).toBe('easy');
    expect(difficultyLevel('Moderate')).toBe('moderate');
    expect(difficultyLevel('Strenuous')).toBe('strenuous');
    expect(difficultyLevel('Moderate to strenuous')).toBe('strenuous');
    expect(difficultyLevel('Hard')).toBe('strenuous');
    expect(difficultyLevel('Open')).toBeNull();
  });

  it('leaves no marker text in the PDF export', () => {
    const blocks = parseBlogHtml('<p>Before</p><p>{{tv:alerts jotr}}</p><p>After</p>');
    const text = JSON.stringify(blocks);
    expect(text).toContain('Before');
    expect(text).toContain('After');
    expect(text).not.toContain('tv:');
  });
});

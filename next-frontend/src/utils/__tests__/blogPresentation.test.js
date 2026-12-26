import { describe, expect, it } from 'vitest';
import { blogContents, presentBlogHtml, presentChecklists, presentQuestions, presentSplitHeadings, presentTimedHeadings } from '../blogPresentation';
import { injectHeadingIdsIntoHtml, parseBlogHeadingsFromHtml } from '../blogHeadings';

const toRoot = (html) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
};
const times = (html) => [...toRoot(presentTimedHeadings(html)).querySelectorAll('.blog-stop__time')].map((node) => node.firstChild.textContent);

describe('presentTimedHeadings', () => {
  const html = '<h2 id="day-1">Day 1</h2><table><tbody><tr><td>7:30 a.m.</td></tr></tbody></table>'
    + '<h3 id="a">8:00 a.m.: Hidden Valley</h3><p>Easy <a href="/parks/jotr">loop</a>.</p><p>Go early.</p>'
    + '<h3 id="b">Evening: Dinner</h3><p>Eat in town.<br>Then stars.</p>'
    + '<h2 id="day-2">Day 2</h2><p>East.</p>';

  it('groups each timed heading with its text and stops at the next heading', () => {
    const stops = toRoot(presentTimedHeadings(html)).querySelectorAll('.blog-stop');
    expect(stops).toHaveLength(2);
    expect(stops[0].querySelector('h3#a')).toBeTruthy();
    expect(stops[0].querySelectorAll('p')).toHaveLength(2);
    expect(stops[1]).toHaveTextContent('Evening: Dinner');
    expect(stops[1]).not.toHaveTextContent('East.');
    expect(times(html)).toEqual(['8:00 a.m.', 'Evening']);
  });

  it('keeps every word and link', () => {
    const before = toRoot(html);
    const after = toRoot(presentBlogHtml(html));
    expect(after.textContent.replace(/\s+/g, ' ')).toBe(before.textContent.replace(/\s+/g, ' '));
    expect(after.querySelector('a').getAttribute('href')).toBe('/parks/jotr');
  });

  it('reads other time styles, bold or not', () => {
    expect(times('<h3><strong>9 AM:</strong> Leave</h3><h3><strong>7:30–9:00 a.m.: Breakfast</strong></h3><h4>5 pm to 6 pm: Rest</h4>'))
      .toEqual(['9 AM', '7:30–9:00 a.m.', '5 pm to 6 pm']);
    const bold = toRoot(presentTimedHeadings('<h3><strong>7:30 a.m.: Breakfast</strong></h3>'));
    expect(bold.querySelector('h3')).toHaveTextContent('7:30 a.m.: Breakfast');
    expect(bold.querySelector('strong')).toHaveTextContent('Breakfast');
  });

  it('leaves other headings and unusual markup exactly as they are', () => {
    for (const other of [
      '<h3>Sunset: where to watch</h3><p>Keys View.</p>',
      '<h3>Best at 8:00 a.m.: parking</h3><p>Yes.</p>',
      '<blockquote><h3>8:00 a.m.: Quote</h3></blockquote>',
      '<div><h3>8:00 a.m.: Unclosed</h3>',
      '</div><h3>8:00 a.m.: Extra close</h3>',
      '',
    ]) expect(presentTimedHeadings(other)).toBe(other);
  });
});

describe('small touches', () => {
  it('grays the second half of a plain h2 only', () => {
    expect(presentSplitHeadings('<h2 id="x">Day 1: Classic</h2>')).toBe('<h2 id="x">Day 1: <span class="tv-soft">Classic</span></h2>');
    expect(presentSplitHeadings('<h2>No split</h2><h3>A: b</h3>')).toBe('<h2>No split</h2><h3>A: b</h3>');
  });

  it('marks paragraphs that are one bold question', () => {
    expect(presentQuestions('<p><strong>Is it open?</strong></p>')).toBe('<p class="blog-question"><strong>Is it open?</strong></p>');
    const text = '<p><strong>Is it open?</strong> Yes.</p>';
    expect(presentQuestions(text)).toBe(text);
  });
});

describe('presentChecklists', () => {
  it('turns "[ ]" items into boxes to tick, with their links and text kept', () => {
    const root = toRoot(presentChecklists('<ul><li><p>[ ] <a href="https://x.test">A daypack</a>, 20 L</p></li><li>[x] Water</li><li>[&nbsp;] Hat</li></ul>'));
    const rows = [...root.querySelectorAll('li.blog-check > label')];
    expect(rows.map((row) => row.textContent)).toEqual(['A daypack, 20 L', 'Water', 'Hat']);
    expect(rows.map((row) => row.querySelector('input[type=checkbox]').checked)).toEqual([false, true, false]);
    expect(rows[0].querySelector('a').getAttribute('href')).toBe('https://x.test');
  });

  it('leaves plain lists, other brackets and nested items alone', () => {
    for (const html of ['<ul><li><p>Water</p></li></ul>', '<ul><li>[1] Note</li></ul>', '<ul><li>[ ] Bag<ul><li>Straps</li></ul></li></ul>']) {
      expect(presentChecklists(html)).toBe(html);
    }
  });
});

describe('blogContents', () => {
  it('lists the post’s own h2s with readable labels, matching the ids in the page', () => {
    const html = '<h2>Food &amp; water</h2><h3>Inside</h3><h2></h2><h2>Fees&nbsp;today</h2>';
    const headings = parseBlogHeadingsFromHtml(html);
    const contents = blogContents(headings);
    expect(contents.map((item) => item.title)).toEqual(['Food & water', 'Fees today']);
    const root = toRoot(injectHeadingIdsIntoHtml(html, headings));
    contents.forEach((item) => expect(root.querySelector(`[id="${item.id}"]`).textContent.replace(/\s/g, ' ')).toBe(item.title));
  });

  it('falls back to h3s, and to nothing for a post without headings', () => {
    expect(blogContents(parseBlogHeadingsFromHtml('<h2>One</h2><h3>A</h3><h3>B</h3>')).map((item) => item.title)).toEqual(['A', 'B']);
    expect(blogContents(parseBlogHeadingsFromHtml('<p>Text</p>'))).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { enhanceBlogTablesInHtml } from '../blogTables';

function buildTable({ withHead = true, tipTap = false, columnCount = 3 } = {}) {
  const labels = ['Season', 'Dates', 'Temp', 'Crowds', 'Best For'].slice(0, columnCount);
  const values = ['Winter', 'Dec–Feb', '40s°F', 'Low', 'Photos'].slice(0, columnCount);
  const headRow = `<tr>${labels.map((label) => `<th>${label}</th>`).join('')}</tr>`;
  const bodyRow = `<tr>${values.map((value) => `<td>${value}</td>`).join('')}</tr>`;
  return `<table>${withHead && !tipTap ? `<thead>${headRow}</thead>` : ''}<tbody>${withHead && tipTap ? headRow : ''}${bodyRow}</tbody></table>`;
}

function enhance(html) {
  const root = document.createElement('div');
  root.innerHTML = enhanceBlogTablesInHtml(html);
  return root;
}

const labelsOf = (root) => [...root.querySelectorAll('td')].map((cell) => cell.dataset.label);

describe('enhanceBlogTablesInHtml', () => {
  it('reads TipTap header row from tbody th cells', () => {
    const root = enhance(buildTable({ tipTap: true }));
    expect(labelsOf(root)).toEqual(['Season', 'Dates', 'Temp']);
    expect(root.querySelector('.blog-table-header-row')).toBe(root.querySelector('tbody tr'));
  });

  it('stacks 3+ column comparison tables, each cell with its column name', () => {
    const root = enhance(buildTable());
    expect(root.querySelector('.blog-table-wrap > table').classList.contains('blog-table-stack')).toBe(true);
    expect(labelsOf(root)).toEqual(['Season', 'Dates', 'Temp']);
  });

  it('supports TipTap tables without thead', () => {
    const root = enhance(buildTable({ tipTap: true, columnCount: 4 }));
    expect(root.querySelector('table').classList.contains('blog-table-stack')).toBe(true);
    expect(root.querySelector('.blog-table-header-row')).toBeTruthy();
  });

  it('marks columns of only short entries, so "Day 1" stays on one line', () => {
    const row = (tag, cells) => `<tr>${cells.map((cell) => `<${tag}>${cell}</${tag}>`).join('')}</tr>`;
    const root = enhance(`<table><tbody>${row('th', ['Day', 'Plan', 'Time'])}${row('td', ['Day 1', 'Hidden Valley, Barker Dam', '1.5–2.5 hr'])}</tbody></table>`);
    expect([...root.querySelectorAll('td')].map((cell) => cell.hasAttribute('data-short'))).toEqual([true, false, true]);
  });

  it('uses plain scroll for two-column tables', () => {
    const root = enhance(buildTable({ columnCount: 2 }));
    expect(root.querySelector('table').classList.contains('blog-table-scroll')).toBe(true);
    expect(root.querySelector('.blog-table-stack')).toBeNull();
  });

  it('falls back to scroll layout when header row is missing', () => {
    const root = enhance(buildTable({ withHead: false }));
    expect(root.querySelector('table').classList.contains('blog-table-scroll')).toBe(true);
  });

  it('falls back to scroll layout when cells are merged or rows are uneven', () => {
    const merged = buildTable().replace('<td>Winter</td><td>Dec–Feb</td>', '<td colspan="2">Winter</td>');
    expect(enhance(merged).querySelector('table').classList.contains('blog-table-scroll')).toBe(true);
    const uneven = buildTable().replace('<td>Winter</td>', '');
    expect(enhance(uneven).querySelector('table').classList.contains('blog-table-scroll')).toBe(true);
  });

  it('enhances raw TipTap HTML strings', () => {
    const html =
      '<table style="min-width: 75px"><colgroup><col></colgroup><tbody><tr><th colspan="1" rowspan="1"><p>Season</p></th><th><p>What&nbsp;"works"</p></th><th><p>Temp</p></th></tr>' +
      '<tr><td colspan="1" rowspan="1"><p>Winter</p></td><td><p><a href="/parks/jotr">Dec–Feb</a></p></td><td><p>40s°F</p></td></tr></tbody></table>';
    const root = enhance(html);
    expect(root.querySelector('table').classList.contains('blog-table-stack')).toBe(true);
    expect(labelsOf(root)).toEqual(['Season', 'What "works"', 'Temp']);
    expect(root.querySelector('a').getAttribute('href')).toBe('/parks/jotr');
  });

  it('puts short facts side by side and gives long ones a full line', () => {
    const row = (cells, tag) => `<tr>${cells.map((cell) => `<${tag}>${cell}</${tag}>`).join('')}</tr>`;
    const root = enhance(`<table><tbody>${row(['Trail', 'Distance', 'Elevation', 'Time', 'Difficulty', 'Status'], 'th')}`
      + `${row(['Skull Rock', '1.7 mi', '160 ft', '1–2 hr', 'Easy', 'Partly closed through March 11, 2027'], 'td')}</tbody></table>`);
    expect([...root.querySelectorAll('td')].map((cell) => cell.dataset.span)).toEqual(['6', '2', '2', '2', '3', '3']);
  });

  it('never changes the text, and leaves HTML without tables alone', () => {
    const html = `<p>Before</p>${buildTable({ columnCount: 5 })}<p>After</p>`;
    const plain = document.createElement('div');
    plain.innerHTML = html;
    expect(enhance(html).textContent).toBe(plain.textContent);
    expect(enhanceBlogTablesInHtml('<p>One</p>')).toBe('<p>One</p>');
    expect(enhanceBlogTablesInHtml('')).toBe('');
  });
});

const { load } = require('../htmlQuery');

const page = `<!DOCTYPE html><html><body><div id="main">
  <h2>Road status &amp; access</h2><p>One <b>two</b></p><!-- note --><table><tr><td>Sun Road</td><td>Closed</td></tr></table>
  <div class="ArticleTextGroup x"><p>Outer</p><div class="ArticleTextGroup"><ul><li>Inner</li></ul></div></div>
  <a href="/yose/map.pdf?x=1&amp;y=2" title="Park map"><img src="/i.jpg" alt="Valley map"></a><a href="/yose/index.htm">Home</a>
</div></body></html>`;

describe('htmlQuery', () => {
  const $ = load(page);

  it('selects by id, class, tag list and attribute substring', () => {
    expect($('#main').length).toBe(1);
    expect($('.ArticleTextGroup').length).toBe(2);
    expect($('h2, li').toArray().map((el) => el.tagName)).toEqual(['h2', 'li']);
    expect($('a[href*=".pdf"]').attr('href')).toBe('/yose/map.pdf?x=1&y=2');
    expect($('.missing').length).toBe(0);
  });

  it('reads decoded text and attributes, undefined when there is no match', () => {
    expect($('h2').text()).toBe('Road status & access');
    expect($('p').first().text()).toBe('One two');
    expect($('a').first().find('img').attr('alt')).toBe('Valley map');
    expect($('.missing').attr('href')).toBeUndefined();
    expect($('.missing').text()).toBe('');
  });

  it('finds descendants once each when matches are nested', () => {
    expect($('.ArticleTextGroup').find('p, li').toArray().map((el) => $(el).text())).toEqual(['Outer', 'Inner']);
  });

  it('walks to the next element and stops at the end', () => {
    let node = $('h2').next();
    const names = [];
    while (node.length) {
      names.push(node[0].name);
      node = node.next();
    }
    expect(names).toEqual(['p', 'table', 'div', 'a', 'a']);
  });

  it('passes the index and node to each', () => {
    const seen = [];
    $('td').each((i, el) => seen.push([i, $(el).text()]));
    expect(seen).toEqual([[0, 'Sun Road'], [1, 'Closed']]);
  });

  it('returns inner HTML, null without a match, and copes with empty input', () => {
    expect($('p').first().html()).toBe('One <b>two</b>');
    expect($('.missing').html()).toBeNull();
    expect($.root().html()).toContain('<div id="main">');
    expect(load('').root().html()).toBe('<html><head></head><body></body></html>');
    expect(load(undefined)('p').length).toBe(0);
  });

  it('reads very deeply nested pages without overflowing', () => {
    const deep = `${'<div>'.repeat(5000)}<p>bottom</p>`;
    expect(load(deep)('p').text()).toBe('bottom');
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recallReturnPath, rememberReturnPath } from '../returnNavigation';

function clickLink(href) {
  const anchor = document.createElement('a');
  anchor.setAttribute('href', href);
  document.body.appendChild(anchor);
  anchor.addEventListener('click', (event) => event.preventDefault());
  anchor.click();
  anchor.remove();
}

describe('click-time return memory', () => {
  beforeEach(() => window.sessionStorage.clear());
  afterEach(() => window.sessionStorage.clear());

  it('recalls the caller for the clean destination path', () => {
    rememberReturnPath('/parks/zion-national-park', '/parks/state/utah');
    expect(recallReturnPath('/parks/zion-national-park')).toBe('/parks/state/utah');
  });

  it('keeps the caller query string and ignores the destination query', () => {
    rememberReturnPath('/parks/zion-national-park?tab=activities', '/explore?state=UT');
    expect(recallReturnPath('/parks/zion-national-park')).toBe('/explore?state=UT');
  });

  it('returns null for other pages', () => {
    rememberReturnPath('/parks/zion-national-park', '/parks/state/utah');
    expect(recallReturnPath('/parks/bryce-canyon-national-park')).toBeNull();
  });

  it('remembers several destinations at once', () => {
    rememberReturnPath('/parks/zion-national-park', '/parks/state/utah');
    rememberReturnPath('/guides', '/parks/zion-national-park');
    expect(recallReturnPath('/parks/zion-national-park')).toBe('/parks/state/utah');
    expect(recallReturnPath('/guides')).toBe('/parks/zion-national-park');
  });

  it('rejects unsafe or report caller paths, like ?from=', () => {
    rememberReturnPath('/parks/zion-national-park', '//evil.example');
    expect(recallReturnPath('/parks/zion-national-park')).toBeNull();
    rememberReturnPath('/parks/zion-national-park', 'https://evil.example/x');
    expect(recallReturnPath('/parks/zion-national-park')).toBeNull();
    rememberReturnPath('/parks/zion-national-park', '/reports/when-to-go.html');
    expect(recallReturnPath('/parks/zion-national-park')).toBeNull();
  });

  it('forgets a destination when a plain same-site link to it is clicked', () => {
    rememberReturnPath('/parks/zion-national-park', '/parks/state/utah');
    clickLink('/parks/zion-national-park');
    expect(recallReturnPath('/parks/zion-national-park')).toBeNull();
  });

  it('keeps other destinations when an unrelated link is clicked', () => {
    rememberReturnPath('/parks/zion-national-park', '/parks/state/utah');
    clickLink('/parks/bryce-canyon-national-park');
    clickLink('https://www.nps.gov/zion/index.htm');
    expect(recallReturnPath('/parks/zion-national-park')).toBe('/parks/state/utah');
  });

  it('survives broken stored data', () => {
    window.sessionStorage.setItem('tv:return-nav', 'not json');
    expect(recallReturnPath('/parks/zion-national-park')).toBeNull();
    rememberReturnPath('/parks/zion-national-park', '/explore');
    expect(recallReturnPath('/parks/zion-national-park')).toBe('/explore');
  });
});

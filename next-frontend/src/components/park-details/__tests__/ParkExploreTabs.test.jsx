import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import ParkExploreTabs from '../ParkExploreTabs';

const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'camping', label: 'Where to Stay' },
];

// A 300px row holding 1000px of buttons; the row's own position is `scrollStart` before React arrives.
let scrollStart;
let positions;

beforeEach(() => {
  scrollStart = 0;
  positions = new WeakMap();
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
  vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockImplementation(function read() {
    return positions.get(this) ?? scrollStart;
  });
  vi.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation(function write(value) {
    positions.set(this, Math.max(0, value));
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
    const row = this.closest('[role="tablist"]');
    const left = this.dataset.tabId === 'camping' ? 700 : 0;
    return { left: this === row ? 0 : left - row.scrollLeft };
  });
});

afterEach(() => vi.restoreAllMocks());

const show = (activeTab) => <ParkExploreTabs tabs={tabs} activeTab={activeTab} onTabChange={() => {}} />;

describe('ParkExploreTabs row position', () => {
  it('leaves a row alone that was swiped before the page was ready', () => {
    scrollStart = 600;
    const { getByRole } = render(show('overview'));
    expect(getByRole('tablist').scrollLeft).toBe(600);
  });

  it('brings the open section into view on load and on every change', () => {
    const { getByRole, rerender } = render(show('camping'));
    expect(getByRole('tablist').scrollLeft).toBe(600);
    rerender(show('overview'));
    expect(getByRole('tablist').scrollLeft).toBe(0);
  });
});

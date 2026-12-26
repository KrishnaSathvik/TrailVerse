import { fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { presentChecklists } from '@/utils/blogPresentation';
import { useChecklistTicks } from '../useChecklistTicks';

function Post({ slug, items }) {
  const ref = useRef(null);
  const html = presentChecklists(`<ul>${items.map((item) => `<li><p>${item}</p></li>`).join('')}</ul>`);
  useChecklistTicks(ref, slug, html);
  return <div ref={ref} dangerouslySetInnerHTML={{ __html: html }} />;
}
const box = (name) => screen.getByRole('checkbox', { name });

describe('useChecklistTicks', () => {
  beforeEach(() => localStorage.clear());

  it('keeps ticks for the next visit, by item, even when the list changes', () => {
    const { unmount } = render(<Post slug="packing" items={['[ ] Water', '[x] Hat']} />);
    fireEvent.click(box('Water'));
    fireEvent.click(box('Hat'));
    unmount();

    render(<Post slug="packing" items={['[ ] Map', '[x] Hat', '[ ] Water']} />);
    expect(['Map', 'Hat', 'Water'].map((name) => box(name).checked)).toEqual([false, false, true]);
  });

  it('keeps each post separate', () => {
    localStorage.setItem('tv-checklist:other', '{"Water":true}');
    render(<Post slug="packing" items={['[ ] Water']} />);
    expect(box('Water').checked).toBe(false);
  });
});

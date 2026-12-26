import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import BrowsePager from '../BrowsePager';

/** Numbers and gaps left on a phone, where the wide-only ones are hidden by CSS. */
const phoneRow = (page, totalPages) => {
  const { container } = render(<BrowsePager page={page} totalPages={totalPages} onPageChange={() => {}} />);
  return [...container.querySelectorAll('.browse-pager__numbers > :not(.browse-pager__wide)')].map((n) => n.textContent).join(' ');
};

describe('BrowsePager', () => {
  it('never shows more than one phone row', () => {
    expect(phoneRow(1, 6)).toBe('1 2 … 6');
    expect(phoneRow(4, 12)).toBe('1 … 4 … 12');
    expect(phoneRow(6, 6)).toBe('1 … 5 6');
    expect(phoneRow(2, 4)).toBe('1 2 3 4');
  });

  it('names its arrows and marks the current page', () => {
    const onPageChange = vi.fn();
    render(<BrowsePager page={1} totalPages={6} onPageChange={onPageChange} />);
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});

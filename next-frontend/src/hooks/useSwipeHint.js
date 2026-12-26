import { useEffect } from 'react';

/**
 * Marks a sideways-scrolling row with `data-more` while there is more to see on the right.
 * styles/look.css fades that edge, so a cut-off row reads as one that moves.
 */
export function useSwipeHint(rowRef) {
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;
    const update = () => {
      row.toggleAttribute('data-more', row.scrollWidth - row.clientWidth - row.scrollLeft > 8);
    };
    update();
    row.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(row);
    return () => {
      row.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  });
}

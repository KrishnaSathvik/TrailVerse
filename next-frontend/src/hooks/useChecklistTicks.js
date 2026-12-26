import { useEffect } from 'react';

const keyFor = (slug) => `tv-checklist:${slug}`;
const itemKey = (box) => box.closest('label').textContent.trim().slice(0, 80);

function readTicks(slug) {
  try {
    return JSON.parse(localStorage.getItem(keyFor(slug))) || {};
  } catch {
    return {};
  }
}

/** Keeps the ticks of a post's checklists on this device. Items are remembered by their text, so edits elsewhere in the list don't move them. */
export function useChecklistTicks(ref, slug, html) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !slug || !html.includes('blog-check')) return undefined;

    const ticks = readTicks(slug);
    root.querySelectorAll('.blog-check input').forEach((box) => {
      box.checked = ticks[itemKey(box)] ?? box.defaultChecked;
    });

    const save = ({ target }) => {
      if (!target.matches?.('.blog-check input')) return;
      try {
        localStorage.setItem(keyFor(slug), JSON.stringify({ ...readTicks(slug), [itemKey(target)]: target.checked }));
      } catch {
        // Storage is off (private mode): the tick lasts until the page closes.
      }
    };
    root.addEventListener('change', save);
    return () => root.removeEventListener('change', save);
  }, [ref, slug, html]);
}

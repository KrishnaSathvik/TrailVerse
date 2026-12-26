'use client';

import { useEffect, useState } from 'react';

/** Id of the section being read: the last one whose top has passed a third of the screen. */
export function useActiveSection(ids) {
  const key = ids.join('\n');
  const [active, setActive] = useState(null);

  useEffect(() => {
    if (!key) return undefined;
    const list = key.split('\n');
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = list[0];
      for (const id of list) {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top < window.innerHeight * 0.35) current = id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [key]);

  return active;
}

/** Scrolls the list itself, never the page, so the marked link stays in view. */
export function useKeepActiveInView(ref, active) {
  useEffect(() => {
    const list = ref.current;
    const link = list?.querySelector('[aria-current]');
    if (!link) return;
    const outer = list.getBoundingClientRect();
    const inner = link.getBoundingClientRect();
    list.scrollTop += inner.top - outer.top - (list.clientHeight - inner.height) / 2;
    list.scrollLeft += inner.left - outer.left - (list.clientWidth - inner.width) / 2;
  }, [ref, active]);
}

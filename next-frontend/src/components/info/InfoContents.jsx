'use client';

import { useEffect, useRef } from 'react';
import { ChevronDown } from '@components/icons';

/**
 * Links to the sections of the page: on the left on desktop, an open panel on
 * tablets, closed on phones. CSS keeps it open until this runs (styles/look/info.css).
 */
export default function InfoContents({ items }) {
  const listRef = useRef(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.open = window.matchMedia?.('(min-width: 641px)')?.matches ?? true;
    list.dataset.ready = '';
  }, []);

  return (
    <details ref={listRef} className="tv-toc tv-rail tv-rail--sticky info-toc">
      <summary>
        On this page
        <ChevronDown className="h-5 w-5" />
      </summary>
      <nav aria-label="On this page">
        {items.map(({ id, title }) => (
          <a key={id} href={`#${id}`}>{title}</a>
        ))}
      </nav>
    </details>
  );
}

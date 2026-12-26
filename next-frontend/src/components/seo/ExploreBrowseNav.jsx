'use client';

import { useEffect, useRef } from 'react';
import { ChevronDown } from '@components/icons';

/**
 * On phones: a closed panel. Wider: always open, no chrome.
 * Open in the server HTML, so the links work without JavaScript.
 */
export default function ExploreBrowseNav({ children }) {
  const detailsRef = useRef(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 761px)');
    const syncOpen = () => {
      if (detailsRef.current) {
        detailsRef.current.open = mq.matches;
      }
    };
    syncOpen();
    mq.addEventListener('change', syncOpen);
    return () => mq.removeEventListener('change', syncOpen);
  }, []);

  return (
    <details ref={detailsRef} className="browse-index" open>
      <summary>
        <span>Browse by state, activity &amp; more</span>
        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
      </summary>
      {children}
    </details>
  );
}

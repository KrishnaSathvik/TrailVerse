'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from '@components/icons';
import { useActiveSection, useKeepActiveInView } from './useActiveSection';

const PHONE = '(max-width: 640px)';
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Contents list for long articles: stays in view on the left on desktop, an open
 * panel on tablet, closed on phones. The links are in the server HTML; CSS hides
 * them on phones until this has closed the panel (data-ready).
 */
export default function ArticleContents({ items }) {
  const railRef = useRef(null);
  const [open, setOpen] = useState(true);
  const [ready, setReady] = useState(false);
  const active = useActiveSection(items.map((item) => item.id));
  useKeepActiveInView(railRef, active);

  useIsomorphicLayoutEffect(() => {
    const phone = window.matchMedia?.(PHONE);
    const update = () => setOpen(!phone?.matches);
    update();
    setReady(true);
    phone?.addEventListener?.('change', update);
    return () => phone?.removeEventListener?.('change', update);
  }, []);

  return (
    <details
      ref={railRef}
      className="tv-toc tv-rail tv-rail--sticky"
      data-ready={ready || undefined}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        In this guide
        <ChevronDown className="h-5 w-5" aria-hidden="true" />
      </summary>
      <nav aria-label="In this guide">
        {items.map((item) => (
          <a key={item.id} href={`#${item.id}`} aria-current={active === item.id ? 'location' : undefined}>
            {item.label}
          </a>
        ))}
      </nav>
    </details>
  );
}

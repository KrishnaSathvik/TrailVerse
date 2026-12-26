'use client';

import { ChevronDown } from '@components/icons';

/** One bar above a long page that opens to a list of its sections. The links are in the server HTML. */
export default function ContentsBar({ label = 'On this page', items }) {
  return (
    <details className="tv-toc">
      <summary>
        {label}
        <ChevronDown className="h-5 w-5" aria-hidden="true" />
      </summary>
      <nav aria-label={label}>
        {items.map(({ id, title }) => (
          <a key={id} href={`#${id}`}>{title}</a>
        ))}
      </nav>
    </details>
  );
}

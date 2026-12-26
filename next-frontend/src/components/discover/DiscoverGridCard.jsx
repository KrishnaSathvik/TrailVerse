'use client';

import Link from 'next/link';
import { ArrowRight } from '@components/icons';
import { recordDiscoverVisit } from './RecentChips';
import { logDiscoverClick } from '@/utils/analytics';

export default function DiscoverGridCard({ href, label, count, dimension, slug }) {
  const handleClick = () => {
    if (dimension && slug) {
      recordDiscoverVisit({ dimension, slug, label });
      logDiscoverClick({ dimension, slug, label });
    }
  };

  return (
    <Link href={href} onClick={handleClick} className="browse-link">
      <span>
        {label}
        {typeof count === 'number' && <span className="browse-note ml-2 tabular-nums">{count}</span>}
      </span>
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

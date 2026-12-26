'use client';

import Link from 'next/link';
import { ArrowRight } from '@components/icons';
import { ActivityIcon } from '@/lib/discoverActivityIcons';
import { StateIcon } from '@/lib/discoverStateIcons';
import { recordDiscoverVisit } from './RecentChips';
import { logDiscoverClick } from '@/utils/analytics';

export default function DiscoverGridCard({ href, label, count, iconKey, stateCode, dimension, slug }) {
  const handleClick = () => {
    if (dimension && slug) {
      recordDiscoverVisit({ dimension, slug, label });
      logDiscoverClick({ dimension, slug, label });
    }
  };

  return (
    <Link href={href} onClick={handleClick} className="browse-link">
      <span className="browse-link__name">
        {iconKey && <ActivityIcon iconKey={iconKey} className="h-5 w-5 sm:h-6 sm:w-6" />}
        {stateCode && <StateIcon stateCode={stateCode} className="h-5 w-5 shrink-0 sm:h-6 sm:w-6" style={{ color: 'var(--icon-discovery)' }} />}
        <span className="min-w-0">
          {label}
          {typeof count === 'number' && <span className="browse-note ml-2 tabular-nums">{count}</span>}
        </span>
      </span>
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

'use client';

import Link from 'next/link';
import { ArrowLeft } from '@components/icons';
import PageTop from '@/components/common/PageTop';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import DiscoverGridCard from './DiscoverGridCard';
import { BROWSE_HUB_BACK_LABEL, BROWSE_HUB_PATH } from '@/lib/browseHub';

function hrefForItem(gridKind, item) {
  switch (gridKind) {
    case 'activities':
      return `/discover/activity/${item.slug}`;
    case 'topics':
      return `/discover/topic/${item.slug}`;
    case 'types':
      return `/discover/type/${item.slug}`;
    case 'states':
      return `/parks/state/${item.slug}`;
    default:
      return BROWSE_HUB_PATH;
  }
}

function dimensionForKind(gridKind) {
  if (gridKind === 'activities') return 'activity';
  if (gridKind === 'topics') return 'topic';
  if (gridKind === 'types') return 'type';
  if (gridKind === 'states') return 'state';
  return gridKind;
}

function sortGridItems(items, gridKind) {
  const sorted = [...items].sort((a, b) => b.parkCount - a.parkCount || a.name.localeCompare(b.name));
  if (gridKind === 'activities' || gridKind === 'topics') {
    const withParks = sorted.filter((item) => item.parkCount > 0);
    const withoutParks = sorted.filter((item) => item.parkCount === 0);
    return [...withParks, ...withoutParks];
  }
  return sorted;
}

export default function DiscoverFullGridPage({
  title,
  items = [],
  gridKind,
  loading = false
}) {
  const dimension = dimensionForKind(gridKind);
  const sortedItems = sortGridItems(items, gridKind);

  return (
    <div className="browse-page">
      <PageTop
        title={title}
        back={
          <Link href={BROWSE_HUB_PATH} className="browse-back">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {BROWSE_HUB_BACK_LABEL}
          </Link>
        }
      />
      <div className="public-shell">
        {loading && !items.length ? (
          <div className="flex justify-center py-16">
            <LoadingSpinner size="md" />
          </div>
        ) : (
          <div className="browse-links browse-links--3">
            {sortedItems.map((item) => (
              <DiscoverGridCard
                key={item.slug}
                href={hrefForItem(gridKind, item)}
                label={item.name}
                count={gridKind === 'topics' ? item.parkCount : undefined}
                iconKey={gridKind === 'activities' ? item.iconKey : undefined}
                stateCode={gridKind === 'states' ? item.code : undefined}
                dimension={dimension}
                slug={item.slug}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

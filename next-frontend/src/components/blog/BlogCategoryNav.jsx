import SwipeRow from '@/components/common/SwipeRow';
import Link from 'next/link';

function categoryHref(category) {
  return category.id === 'all' ? '/blog' : `/blog/category/${category.id}`;
}

export default function BlogCategoryNav({
  categories,
  activeId = null,
  sectionLabel = 'Browse by topic',
}) {
  if (!categories?.length) return null;

  return (
    <div>
      <p className="mb-3 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
        {sectionLabel}
      </p>
      <SwipeRow role="navigation" aria-label="Blog categories" className="tv-chips article-chips">
        {categories.map((category) => (
          <Link
            key={category.id}
            href={categoryHref(category)}
            aria-current={category.id === activeId ? 'page' : undefined}
            className="tv-chip"
          >
            {category.label}
            {typeof category.count === 'number' ? <span className="opacity-70">({category.count})</span> : null}
          </Link>
        ))}
      </SwipeRow>
    </div>
  );
}

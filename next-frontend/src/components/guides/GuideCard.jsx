'use client';

import { memo } from 'react';
import Link from 'next/link';

const GuideCard = memo(({ guide, href, ctaLabel = 'Read guide →' }) => {
  const linkHref = href ?? `/guides/${guide.slug}`;
  const excerpt = guide.hubExcerpt ?? guide.metaDescription;

  return (
    <Link href={linkHref} className="guide-card group">
      {guide.category ? (
        <span className="mb-2 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
          {guide.category}
        </span>
      ) : null}

      <h3 className="tv-h3">{guide.title}</h3>

      <p className="guide-card__text">{excerpt}</p>

      <span className="tv-more mt-2 group-hover:underline">{ctaLabel}</span>
    </Link>
  );
});

GuideCard.displayName = 'GuideCard';

export default GuideCard;

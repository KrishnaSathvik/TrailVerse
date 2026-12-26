'use client';

import Link from 'next/link';
import { ArrowRight } from '@components/icons';

/** One way to browse: its name on the left, its links on the right. */
export default function DiscoverSection({ title, seeAllHref, children }) {
  return (
    <section className="tv-section tv-duo">
      <div className="mb-4 flex items-end justify-between gap-6 min-[1000px]:block">
        <h2 className="tv-h2">{title}</h2>
        {seeAllHref && (
          <Link href={seeAllHref} className="tv-more min-[1000px]:mt-2">
            See all
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>
      <div className="browse-links">{children}</div>
    </section>
  );
}

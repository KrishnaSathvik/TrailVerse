'use client';

import Link from 'next/link';
import OptimizedImage from '@/components/common/OptimizedImage';

/** Photo (when there is one), title and source line, with text or links below. */
export default function DiscoverMediaCard({ href, external = false, onClick, image, imageAlt, title, meta, children }) {
  const top = (
    <>
      {image && (
        <div className="tv-pic mb-4 aspect-[3/2]">
          <OptimizedImage src={image} alt={imageAlt || title} className="h-full w-full" />
        </div>
      )}
      <h3 className="tv-h3">{title}</h3>
      {meta && <p className="browse-note mt-1">{meta}</p>}
    </>
  );

  return (
    <article className="min-w-0">
      {href ? (
        <Link
          href={href}
          onClick={onClick}
          target={external ? '_blank' : undefined}
          rel={external ? 'noopener noreferrer' : undefined}
          className="block"
        >
          {top}
        </Link>
      ) : (
        top
      )}
      {children}
    </article>
  );
}

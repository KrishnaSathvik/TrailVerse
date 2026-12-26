import Image from 'next/image';

/**
 * One photo card for parks and posts: picture, then the name, then the place in gray.
 * Wrap it in a link; hover zoom comes from styles/look.css.
 */
export default function PhotoCard({
  src,
  alt = '',
  title,
  soft,
  text,
  meta,
  tag,
  ratio = '4 / 3',
  sizes = '(max-width: 640px) 100vw, (max-width: 1000px) 50vw, 33vw',
  priority = false,
  media,
  as: Heading = 'h3',
}) {
  return (
    <>
      <div className="tv-pic mb-4" style={{ aspectRatio: ratio }}>
        {media || <Image src={src || '/og-image-trailverse.jpg'} alt={alt} fill sizes={sizes} priority={priority} />}
        {tag && <span className="tv-tag">{tag}</span>}
      </div>
      <Heading className="tv-h3">
        {title}
        {soft && <> <span className="tv-soft">{soft}</span></>}
      </Heading>
      {text && (
        <p className="mt-1.5 line-clamp-2 text-[0.9375rem] leading-normal" style={{ color: 'var(--text-tertiary)' }}>
          {text}
        </p>
      )}
      {meta && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" style={{ color: 'var(--text-tertiary)' }}>
          {meta}
        </div>
      )}
    </>
  );
}

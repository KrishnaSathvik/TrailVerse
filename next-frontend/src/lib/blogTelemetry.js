/**
 * Blog engagement telemetry decisions — pure, so they are unit-tested without
 * mounting a blog post. Analytics only: nothing here changes what a post shows.
 */

/** Share of the article the reader has scrolled past (0..1). */
export function articleReadProgress(rect, viewportHeight) {
  if (!rect || !Number.isFinite(rect.height) || rect.height <= 0 || !Number.isFinite(viewportHeight)) return 0;
  const seen = viewportHeight - rect.top;
  return Math.max(0, Math.min(1, seen / rect.height));
}

export const BLOG_READ_THRESHOLD = 0.5;

/**
 * Classify a link clicked inside a post.
 * - park: a TrailVerse park page (/parks/...)
 * - cta: any other TrailVerse page (Trailie, guides, compare, other posts...)
 * - null: external links, anchors on the same post, mailto/tel, or unparseable
 * The destination is the path only (no query or hash).
 */
export function classifyBlogLink(href, origin) {
  if (typeof href !== 'string' || !href.trim() || href.startsWith('#')) return null;
  let url;
  try {
    url = new URL(href, origin);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  if (origin && url.origin !== new URL(origin).origin) return null;
  const destination = url.pathname || '/';
  if (destination.startsWith('/parks/') && destination.length > '/parks/'.length) {
    return { kind: 'park', destination };
  }
  return { kind: 'cta', destination };
}

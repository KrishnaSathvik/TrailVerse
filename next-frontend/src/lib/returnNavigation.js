import { BROWSE_HUB_PATH, BROWSE_HUB_TITLE } from '@/lib/browseHub';

/** Landing page return path — public marketing home at `/` (not logged-in `/home`). */
export const LANDING_RETURN_PATH = '/';

/** Build a return path from pathname + query string. */
export function buildReturnPath(pathname, search = '') {
  if (!pathname) return LANDING_RETURN_PATH;
  const params = new URLSearchParams(typeof search === 'string' ? search : String(search || ''));
  // Preserve filters/tab state, but never embed the previous return chain.
  params.delete('from');
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/**
 * Park detail URL with optional ?from= and ?tab=.
 * @param {string} slug Park slug
 * @param {string | null | undefined} fromPath Caller page to return to
 * @param {{ tab?: string }} [options]
 */
export function parkDetailHref(slug, fromPath, { tab } = {}) {
  if (!slug) return '/explore';
  const base = tab
    ? `/parks/${slug}?tab=${encodeURIComponent(tab)}`
    : `/parks/${slug}`;
  return fromPath ? hrefWithFrom(base, fromPath) : base;
}

/** Append ?from= so destination pages can link back to the caller. */
export function hrefWithFrom(href, fromPath) {
  if (!fromPath || !href) return href;
  const [path, existingQs] = href.split('?');
  const params = new URLSearchParams(existingQs || '');
  params.set('from', fromPath);
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * Click-time return memory.
 *
 * Crawlable links (park cards, hub links) point at clean URLs so Google sees
 * one address per page instead of a ?from= variant per caller. The caller path
 * is remembered per destination on click, and the destination's back link
 * reads it when the URL has no ?from=. ?from= in the URL still wins, so links
 * that keep it (map pushes, shared links) behave as before.
 *
 * A click on any other same-site link to a destination forgets that
 * destination's entry, so a later plain link (e.g. "You might also like")
 * shows the default back link exactly as it did when it had no ?from=.
 */
const RETURN_MEMORY_KEY = 'tv:return-nav';
const RETURN_MEMORY_MAX = 50;
let forgetListenerInstalled = false;

function pathOnly(href) {
  if (!href || typeof href !== 'string') return null;
  return href.split(/[?#]/)[0] || null;
}

function readReturnMemory() {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(RETURN_MEMORY_KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeReturnMemory(memory) {
  try {
    const keys = Object.keys(memory);
    if (keys.length > RETURN_MEMORY_MAX) {
      keys.slice(0, keys.length - RETURN_MEMORY_MAX).forEach((key) => delete memory[key]);
    }
    window.sessionStorage.setItem(RETURN_MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // Storage blocked (private mode, quota): back link falls back to defaults.
  }
}

/**
 * Capture-phase listener: runs before React's onClick, so a plain link clears
 * the destination's entry and a remembering link sets it again right after.
 */
function installForgetListener() {
  if (forgetListenerInstalled || typeof document === 'undefined') return;
  forgetListenerInstalled = true;
  document.addEventListener(
    'click',
    (event) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!anchor) return;
      let url;
      try {
        url = new URL(anchor.getAttribute('href'), window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      const memory = readReturnMemory();
      if (memory[url.pathname] === undefined) return;
      delete memory[url.pathname];
      writeReturnMemory(memory);
    },
    true
  );
}

/** Remember that a click to `href` came from `fromPath` (session only). */
export function rememberReturnPath(href, fromPath) {
  if (typeof window === 'undefined') return;
  installForgetListener();
  const to = pathOnly(href);
  const from = sanitizeFromPath(fromPath);
  if (!to || !from) return;
  const memory = readReturnMemory();
  delete memory[to];
  memory[to] = from;
  writeReturnMemory(memory);
}

/** The caller remembered for `pathname`, or null. */
export function recallReturnPath(pathname) {
  if (typeof window === 'undefined' || !pathname) return null;
  installForgetListener();
  const to = pathOnly(pathname);
  return sanitizeFromPath(readReturnMemory()[to]);
}

/** Sanitize ?from= paths — mirrors public/reports/report-back-nav.js */
export function sanitizeFromPath(from) {
  if (!from || typeof from !== 'string') return null;
  try {
    from = decodeURIComponent(from);
  } catch {
    return null;
  }
  if (!from.startsWith('/') || from.startsWith('//')) return null;
  if (from.startsWith('/reports/')) return null;
  return from;
}

const FROM_LABEL_BY_PREFIX = [
  ['/explore', 'Explore'],
  ['/discover/activities', 'All activities'],
  ['/discover/topics', 'All topics'],
  ['/discover/types', 'All park types'],
  ['/discover/states', 'All states'],
  ['/discover', BROWSE_HUB_TITLE],
  ['/guides', 'All planning guides'],
  ['/itineraries', 'All sample itineraries'],
  ['/map', 'Map'],
  ['/compare', 'Compare'],
  ['/plan-ai', 'Trailie'],
  ['/blog', 'Blog'],
  ['/events', 'Events'],
  ['/home', 'Home'],
  ['/magazine', 'Magazine'],
  ['/features', 'Features'],
  ['/about', 'About'],
  ['/faq', 'FAQ'],
  ['/testimonials', 'Testimonials'],
  ['/newsletter', 'Newsletter'],
];

/** User-facing label for a return path (pathname + optional search). */
export function backLabelForPath(path) {
  if (!path || path === '/') return 'TrailVerse';
  const pathname = path.split('?')[0];
  const match = FROM_LABEL_BY_PREFIX.find(([prefix]) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (match) return match[1];
  if (pathname.startsWith('/parks/state/')) {
    return 'State parks';
  }
  if (pathname.startsWith('/parks/') && !pathname.startsWith('/parks/state/')) {
    return 'Back to park';
  }
  return 'TrailVerse';
}

/** Resolve back navigation from ?from= with safe fallbacks. */
export function resolveReturnNavigation(fromParam, { defaultHref, defaultLabel } = {}) {
  const from = sanitizeFromPath(fromParam);
  if (from) {
    return { backHref: from, backLabel: backLabelForPath(from) };
  }
  return {
    backHref: defaultHref ?? BROWSE_HUB_PATH,
    backLabel: defaultLabel ?? BROWSE_HUB_TITLE,
  };
}

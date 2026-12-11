/**
 * Query parameters that only carry navigation or campaign context and never
 * change a page's indexable content. URLs that differ only by these parameters
 * are consolidated through the page's rel=canonical instead of being noindexed,
 * so internal links like /parks/zion-national-park?from=/explore pass their
 * signals to the canonical URL.
 *
 * Kept dependency-free: imported by the edge proxy and by page metadata.
 */
export const TRACKING_ONLY_PARAMS = new Set([
  'from',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
  'fbclid',
  'msclkid',
]);

function hasValue(value) {
  if (Array.isArray(value)) return value.some(hasValue);
  return value != null && String(value).trim() !== '';
}

/**
 * True when the query string has a non-empty parameter that may change page
 * content (filters, tabs, search terms). Tracking-only parameters are ignored.
 *
 * @param {URLSearchParams | Record<string, string | string[] | undefined> | null | undefined} params
 */
export function hasContentQueryParams(params) {
  if (!params) return false;
  const entries = typeof params.entries === 'function' && !(params instanceof Map)
    ? [...params.entries()]
    : Object.entries(params);
  return entries.some(([key, value]) => !TRACKING_ONLY_PARAMS.has(key) && hasValue(value));
}

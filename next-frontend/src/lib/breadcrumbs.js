import { SITE_URL } from '@/lib/seo';
import { getStateHub } from '@/lib/stateHubs';

function breadcrumbList(entries) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: entries.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.name,
      item: entry.item,
    })),
  };
}

/**
 * Home > state hub > park. The state hub is the page the park links to as
 * "View All Parks in <state>"; parks without a hub get Home > park.
 */
export function buildParkBreadcrumbList({ parkName, parkSlug, stateHubSlug }) {
  const stateHub = stateHubSlug ? getStateHub(stateHubSlug) : null;
  return breadcrumbList([
    { name: 'Home', item: SITE_URL },
    ...(stateHub ? [{ name: stateHub.name, item: `${SITE_URL}/parks/state/${stateHubSlug}` }] : []),
    { name: parkName, item: `${SITE_URL}/parks/${parkSlug}` },
  ]);
}

/** Home > state hub. */
export function buildStateBreadcrumbList({ stateName, stateSlug }) {
  return breadcrumbList([
    { name: 'Home', item: SITE_URL },
    { name: stateName, item: `${SITE_URL}/parks/state/${String(stateSlug).toLowerCase()}` },
  ]);
}

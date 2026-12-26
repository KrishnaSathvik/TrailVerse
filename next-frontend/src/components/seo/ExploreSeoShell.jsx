import PageTop from '@/components/common/PageTop';
import SeoBrowseLinks from './SeoBrowseLinks';
import { EXPLORE_SEO_HEADLINE, exploreSeoSubtitle } from '@/lib/exploreSeoCopy';

/** Server-rendered Explore intro: crawlable h1 above the client grid. */
export default function ExploreSeoShell({ nationalParksCount = 64, totalSitesCount }) {
  return (
    <PageTop
      id="explore-page-hero"
      title={EXPLORE_SEO_HEADLINE}
      soft="National Parks"
      description={exploreSeoSubtitle({ nationalParksCount, totalSitesCount })}
    />
  );
}

/** Links by state, activity, type and trip style, kept in the server HTML for crawlers.
 * Readers get the same links in the filters, which only render in the browser. */
export function ExploreBrowseIndex() {
  return <div hidden><SeoBrowseLinks fromPath="/explore" /></div>;
}

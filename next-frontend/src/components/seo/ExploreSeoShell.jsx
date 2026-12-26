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

/** Server-rendered links by state, activity, type and trip style, under the results.
 * On phones CSS hides this copy; the Filters window shows the same links. */
export function ExploreBrowseIndex() {
  return (
    <div className="public-shell browse-index-wide mt-14">
      <div className="browse-index">
        <SeoBrowseLinks fromPath="/explore" />
      </div>
    </div>
  );
}

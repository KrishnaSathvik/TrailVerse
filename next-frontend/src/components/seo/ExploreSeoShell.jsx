import PageTop from '@/components/common/PageTop';
import ExploreBrowseNav from './ExploreBrowseNav';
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

/** Server-rendered links by state, activity, type and trip style, under the results. */
export function ExploreBrowseIndex() {
  return (
    <div className="public-shell mt-14">
      <ExploreBrowseNav>
        <SeoBrowseLinks fromPath="/explore" />
      </ExploreBrowseNav>
    </div>
  );
}

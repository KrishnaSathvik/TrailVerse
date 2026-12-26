'use client';

import DiscoverSection from '@/components/discover/DiscoverSection';
import DiscoverGridCard from '@/components/discover/DiscoverGridCard';
import { useDiscoverCatalog } from '@/hooks/useDiscoverCatalog';
import { BROWSE_HUB_DESCRIPTION, BROWSE_HUB_HEADLINE, BROWSE_HUB_NAV_LABEL } from '@/lib/browseHub';
import PageTop from '@/components/common/PageTop';
import LoadingSpinner from '@/components/common/LoadingSpinner';

const PREVIEW = 6;

export default function DiscoverPageClient({ initialCatalog }) {
  const { data: catalog, isLoading, error } = useDiscoverCatalog({ initialData: initialCatalog });
  const data = catalog || initialCatalog;

  if (isLoading && !data) {
    return (
      <div className="flex justify-center py-24">
        <LoadingSpinner size="md" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="public-shell py-16">
        <p className="tv-lead">Unable to load browse catalog. Please try again later.</p>
      </div>
    );
  }

  const sortByCount = (items) =>
    [...items].sort((a, b) => b.parkCount - a.parkCount || a.name.localeCompare(b.name));

  const activities = sortByCount((data?.activities || []).filter((item) => item.parkCount > 0));
  const types = sortByCount(data?.types || []);
  const states = sortByCount(data?.states || []);
  const topics = sortByCount((data?.topics || []).filter((item) => item.parkCount > 0));

  return (
    <div className="browse-page">
      <PageTop
        read
        className="tv-read--wide"
        title={BROWSE_HUB_HEADLINE}
        soft="kind of park"
        description={BROWSE_HUB_DESCRIPTION}
        eyebrow={BROWSE_HUB_NAV_LABEL}
        icon="Compass"
        iconColor="var(--icon-discovery)"
      />
      <div className="public-shell">

        <DiscoverSection title="Activities" seeAllHref="/discover/activities">
          {activities.slice(0, PREVIEW).map((item) => (
            <DiscoverGridCard
              key={item.slug}
              href={`/discover/activity/${item.slug}`}
              label={item.name}
              iconKey={item.iconKey}
              dimension="activity"
              slug={item.slug}
            />
          ))}
        </DiscoverSection>

        <DiscoverSection title="Type" seeAllHref="/discover/types">
          {types.slice(0, PREVIEW).map((item) => (
            <DiscoverGridCard
              key={item.slug}
              href={`/discover/type/${item.slug}`}
              label={item.name}
              dimension="type"
              slug={item.slug}
            />
          ))}
        </DiscoverSection>

        <DiscoverSection title="States" seeAllHref="/discover/states">
          {states.slice(0, PREVIEW).map((item) => (
            <DiscoverGridCard
              key={item.slug}
              href={`/parks/state/${item.slug}`}
              label={item.name}
              stateCode={item.code}
              dimension="state"
              slug={item.slug}
            />
          ))}
        </DiscoverSection>

        <DiscoverSection title="Topics" seeAllHref="/discover/topics">
          {topics.slice(0, PREVIEW).map((item) => (
            <DiscoverGridCard
              key={item.slug}
              href={`/discover/topic/${item.slug}`}
              label={item.name}
              count={item.parkCount}
              dimension="topic"
              slug={item.slug}
            />
          ))}
        </DiscoverSection>
      </div>
    </div>
  );
}

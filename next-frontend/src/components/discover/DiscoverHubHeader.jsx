'use client';

import PageTop from '@/components/common/PageTop';
import ReturnNavLink from '@/components/common/ReturnNavLink';
import { BROWSE_HUB_PATH, BROWSE_HUB_TITLE } from '@/lib/browseHub';
import ExpandableDescription from './ExpandableDescription';

export default function DiscoverHubHeader({
  backHref = BROWSE_HUB_PATH,
  backLabel = BROWSE_HUB_TITLE,
  title,
  intro,
  parkCount,
  parkCountSuffix = 'parks and sites (NPS)',
}) {
  return (
    <PageTop
      title={title}
      className={intro?.length > 170 && title?.length <= 24 ? 'tv-top--long' : ''}
      back={<ReturnNavLink defaultHref={backHref} defaultLabel={backLabel} className="browse-back" style={{}} />}
    >
      <ExpandableDescription text={intro} collapsedChars={400} className="tv-lead whitespace-pre-line" style={{}} />
      {parkCount != null && (
        <p className="browse-note mt-3">
          {parkCount} {parkCountSuffix}
        </p>
      )}
    </PageTop>
  );
}

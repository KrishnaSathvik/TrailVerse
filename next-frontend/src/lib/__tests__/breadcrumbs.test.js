import { describe, expect, it } from 'vitest';
import { buildParkBreadcrumbList, buildStateBreadcrumbList } from '../breadcrumbs';

const SITE = 'https://www.nationalparksexplorerusa.com';

describe('park and state breadcrumbs', () => {
  it('builds Home > state hub > park for a park with a hub', () => {
    expect(
      buildParkBreadcrumbList({ parkName: 'Zion National Park', parkSlug: 'zion-national-park', stateHubSlug: 'utah' })
    ).toEqual({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE },
        { '@type': 'ListItem', position: 2, name: 'Utah', item: `${SITE}/parks/state/utah` },
        { '@type': 'ListItem', position: 3, name: 'Zion National Park', item: `${SITE}/parks/zion-national-park` },
      ],
    });
  });

  it('skips the state step when the park has no hub', () => {
    const list = buildParkBreadcrumbList({ parkName: 'Some Site', parkSlug: 'some-site', stateHubSlug: null });
    expect(list.itemListElement.map((item) => item.name)).toEqual(['Home', 'Some Site']);
    expect(list.itemListElement[1].position).toBe(2);
  });

  it('skips an unknown state hub rather than inventing a name', () => {
    const list = buildParkBreadcrumbList({ parkName: 'Some Site', parkSlug: 'some-site', stateHubSlug: 'atlantis' });
    expect(list.itemListElement.map((item) => item.name)).toEqual(['Home', 'Some Site']);
  });

  it('builds Home > state for a state hub with a lowercase URL', () => {
    expect(buildStateBreadcrumbList({ stateName: 'Utah', stateSlug: 'Utah' }).itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE },
      { '@type': 'ListItem', position: 2, name: 'Utah', item: `${SITE}/parks/state/utah` },
    ]);
  });
});

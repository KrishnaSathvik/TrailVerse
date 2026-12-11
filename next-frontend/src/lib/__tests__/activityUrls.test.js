import { describe, expect, it } from 'vitest';
import { activityParkSlugs, resolveActivityUrl } from '../activityUrls';

const ID = 'CB694D0C-CCE2-429E-B928-372089073000';
const twoParks = {
  relatedParks: [
    { parkCode: 'cany', fullName: 'Canyonlands National Park' },
    { parkCode: 'arch', fullName: 'Arches National Park' },
  ],
};

describe('activity URLs', () => {
  it('maps related parks to slugs in NPS order', () => {
    expect(activityParkSlugs(twoParks)).toEqual(['canyonlands-national-park', 'arches-national-park']);
  });

  it('renders in place under a park the activity belongs to, canonical to the first park', () => {
    expect(resolveActivityUrl('arches-national-park', twoParks, ID)).toEqual({
      canonicalPath: `/parks/canyonlands-national-park/activity/${ID}`,
      redirectPath: null,
    });
    expect(resolveActivityUrl('canyonlands-national-park', twoParks, ID).redirectPath).toBeNull();
  });

  it('redirects short codes to the slug of the same park', () => {
    expect(resolveActivityUrl('arch', twoParks, ID).redirectPath).toBe(`/parks/arches-national-park/activity/${ID}`);
  });

  it('redirects parks the activity does not belong to', () => {
    expect(resolveActivityUrl('yellowstone-national-park', twoParks, ID).redirectPath)
      .toBe(`/parks/canyonlands-national-park/activity/${ID}`);
    expect(resolveActivityUrl('not-a-park', twoParks, ID).redirectPath)
      .toBe(`/parks/canyonlands-national-park/activity/${ID}`);
  });

  it('keeps pages without a park list where they are', () => {
    expect(resolveActivityUrl('zion-national-park', {}, ID)).toEqual({
      canonicalPath: `/parks/zion-national-park/activity/${ID}`,
      redirectPath: null,
    });
  });
});

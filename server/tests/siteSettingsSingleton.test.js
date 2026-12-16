const SiteSettings = require('../src/models/SiteSettings');

describe('SiteSettings.getSettings singleton creation', () => {
  it('returns the singleton to every concurrent first caller on an empty collection', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => SiteSettings.getSettings()));
    for (const settings of results) {
      expect(settings._id).toBe('singleton');
      expect(settings.enableAI).toBe(true);
    }
    expect(await SiteSettings.countDocuments()).toBe(1);
  });
});

const mockEmpty = async () => [];
jest.mock('../npsService', () => ({
  getNpsService: () => ({ getParkActivities: mockEmpty, getParkAlerts: mockEmpty }),
}));
jest.mock('../ridbService', () => ({ getPermitsForPark: mockEmpty }));
jest.mock('../enhancedParkService', () => ({
  getBestTimeToVisit: async () => ({ months: ['May', 'June'], reasons: [] }),
}));

const { buildParkPlanningContent } = require('../parkPlanningService');
const parkCrowdFacts = require('../../data/parkCrowdFacts.json');

/** The park page and the crowd calendar take the busiest month from the same file. */
describe('busiest month on park pages', () => {
  const answerFor = async (parkCode) => {
    const { faqItems } = await buildParkPlanningContent({ parkCode, fullName: 'Test National Park' });
    return faqItems.find((item) => item.q.endsWith('busiest?')).a;
  };

  it('matches the crowd calendar for every park', async () => {
    for (const [code, { peakMonth }] of Object.entries(parkCrowdFacts)) {
      expect(`${code}: ${await answerFor(code)}`).toContain(`${code}: ${peakMonth} is usually the busiest month`);
    }
  });

  it('says August for Yosemite and Isle Royale', async () => {
    expect(await answerFor('yose')).toMatch(/^August is/);
    expect(await answerFor('isro')).toMatch(/^August is/);
  });
});

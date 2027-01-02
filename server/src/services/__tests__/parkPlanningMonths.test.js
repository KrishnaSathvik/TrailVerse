const mockEmpty = async () => [];
jest.mock('../npsService', () => ({
  getNpsService: () => ({ getParkActivities: mockEmpty, getParkAlerts: mockEmpty }),
}));
jest.mock('../ridbService', () => ({ getPermitsForPark: mockEmpty }));
// Months from a formula: only parks without a crowd calendar may show them
jest.mock('../enhancedParkService', () => ({
  getBestTimeToVisit: async () => ({ months: ['June', 'July', 'August'], reasons: ['Warm days'] }),
}));

const { buildParkPlanningContent } = require('../parkPlanningService');
const parkCrowdFacts = require('../../data/parkCrowdFacts.json');
const parkVisitFacts = require('../../data/parkVisitFacts.json');

/** The park page and the crowd calendar take the best and busiest months from the same file. */
describe('best and busiest months on park pages', () => {
  const planningFor = async (parkCode) => {
    const { snapshot, faqItems } = await buildParkPlanningContent({ parkCode, fullName: 'Test National Park' });
    return { bestTime: snapshot.bestTime, answer: faqItems.find((item) => item.q.endsWith('busiest?')).a };
  };

  it('match the crowd calendar for every park, in the summary and in the question', async () => {
    expect(Object.keys(parkCrowdFacts)).toHaveLength(66);
    for (const [code, facts] of Object.entries(parkCrowdFacts)) {
      const { bestTime, answer } = await planningFor(code);
      expect(`${code}: ${bestTime}`).toBe(`${code}: ${facts.bestTime}`);
      expect(`${code}: ${answer}`).toContain(
        `${code}: ${facts.peakMonth} is usually the busiest month at Test. The best time for fewer people is ${facts.bestTime.replace(/, (?=[^,]*$)/, ' and ')}.${facts.goodToKnow ? ` ${facts.goodToKnow}` : ''}`
      );
    }
  });

  it('answers the reservation question with the crowd calendar note, for every park', async () => {
    for (const [code, facts] of Object.entries(parkCrowdFacts)) {
      const { faqItems } = await buildParkPlanningContent({ parkCode: code, fullName: 'Test National Park' });
      const answer = faqItems.find((item) => item.q.startsWith('Do you need reservations')).a;
      expect(`${code}: ${answer}`).toContain(`${code}: ${facts.reservations} `);
    }
  });

  it('says August is busiest at Yosemite and Isle Royale', async () => {
    expect((await planningFor('yose')).answer).toMatch(/^August is/);
    expect((await planningFor('isro')).answer).toMatch(/^August is/);
  });

  it('never suggests the hot months at Death Valley or hurricane season at Dry Tortugas', async () => {
    expect((await planningFor('DEVA')).bestTime).toBe('November to January');
    expect((await planningFor('DRTO')).bestTime).toBe('February');
  });

  it('leaves parks without a crowd calendar as they were', async () => {
    const { bestTime, answer } = await planningFor('cana');
    expect(bestTime).toBe('June–August');
    expect(answer).toMatch(/^Crowds and weather vary by season at Test\. Warm days\./);
  });

  it('says Ocmulgee Mounds is a day visit with nowhere to stay inside', async () => {
    const { snapshot, faqItems } = await buildParkPlanningContent({
      parkCode: 'ocmu', fullName: 'Ocmulgee Mounds National Park', designation: 'National Park', states: 'GA',
    });
    expect(snapshot.tripLength).toBe('Half day–1 day');
    expect(faqItems.find((item) => item.q.startsWith('Where should you book lodging')).a)
      .toMatch(/^There is no lodging or camping inside Ocmulgee Mounds\./);
  });

  it('takes the trip length and where to stay from parkVisitFacts.json, for every national park', async () => {
    expect(Object.keys(parkVisitFacts)).toHaveLength(64);
    for (const [code, facts] of Object.entries(parkVisitFacts)) {
      const { snapshot, faqItems } = await buildParkPlanningContent({
        parkCode: code, fullName: 'Test National Park', designation: 'National Park', states: 'UT',
      });
      expect(`${code}: ${snapshot.tripLength}`).toBe(`${code}: ${facts.tripLength}`);
      expect(faqItems.find((item) => item.q.startsWith('Where should you book lodging')).a.startsWith(facts.stay)).toBe(true);
    }
  });

  it('claims no lodge inside Gateway Arch, or inside a place we have no facts for', async () => {
    const lodging = async (parkCode) => (await buildParkPlanningContent({ parkCode, fullName: 'Test National Park', states: 'FL' }))
      .faqItems.find((item) => item.q.startsWith('Where should you book lodging')).a;
    expect(await lodging('jeff')).toMatch(/^Gateway Arch has no lodging or camping\./);
    expect(await lodging('cana')).toMatch(/^Around This Park on this page lists hotels, food, and services in FL\. If Test has its own lodge/);
  });
});

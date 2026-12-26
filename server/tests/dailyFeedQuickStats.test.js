let mockGenerate;
const mockChat = jest.fn();
jest.mock('../src/services/dailyFeedCoordinator', () => ({
  createDailyFeedCoordinator: (options) => {
    mockGenerate = options.generate;
    return { get: jest.fn(), status: jest.fn() };
  },
}));
jest.mock('../src/services/openaiService', () => ({ chat: mockChat }));
jest.mock('../src/models/DailyFeed', () => {
  const query = Object.assign(Promise.resolve([]), { limit: async () => [] });
  return { find: () => ({ sort: () => query }) };
});
jest.mock('../src/services/npsService', () => ({
  getNpsService: () => ({
    getAllParks: async () => [{
      parkCode: 'jotr', fullName: 'Joshua Tree National Park', designation: 'National Park',
      states: 'CA', description: 'Two deserts meet here.', latitude: '33.9', longitude: '-115.9',
    }],
  }),
}));
jest.mock('../src/services/enhancedParkService', () => ({
  getWeatherData: async () => ({ current: { temperature: 55, condition: 'clear sky', humidity: 32, windSpeed: 3, visibility: 6 } }),
}));
jest.mock('../src/services/reliableAstronomicalService', () => ({
  getAstronomicalData: async () => ({ sunrise: '6:47 AM', sunset: '4:40 PM', moonPhase: 'Waning Gibbous', dayLength: 9.9 }),
}));
jest.mock('axios', () => ({ get: async () => { throw new Error('offline'); }, create: () => ({}) }));

require('../src/controllers/dailyFeedController');
const { quickStatsTopics, knownParkFacts, missingDataRule } = require('../src/utils/quickStatsTopics');

const quickStatsPrompt = () => mockChat.mock.calls
  .map(([messages]) => messages[0].content)
  .find((prompt) => prompt.includes('**Park Scale**'));

test('the daily writer is not asked about elevation or crowds it has no data for', async () => {
  mockChat.mockResolvedValue('["Optimal Timing: go early.", "Park Scale: pick one side."]');
  const feed = await mockGenerate('2026-12-25');
  const prompt = quickStatsPrompt();
  expect(prompt).not.toContain('Elevation Impact');
  expect(prompt).not.toContain('Crowd Analysis');
  expect(prompt).toContain('Generate 2 dynamic insights');
  expect(prompt).toContain('Do not mention elevation or crowds: no data was provided.');
  // Same shape as before: a list of strings.
  expect(feed.quickStatsInsights).toEqual(['Optimal Timing: go early.', 'Park Scale: pick one side.']);
});

test('the fallback lines leave elevation and crowds out too', async () => {
  mockChat.mockRejectedValue(new Error('provider offline'));
  const feed = await mockGenerate('2026-12-25');
  expect(feed.quickStatsInsights.length).toBeGreaterThan(0);
  expect(feed.quickStatsInsights.join(' ')).not.toMatch(/elevation|crowd/i);
});

test('elevation and crowds come back when the park record carries them', () => {
  const park = { elevation: '4,000 ft', crowdLevel: 'Low' };
  expect(quickStatsTopics(park).count).toBe(4);
  expect(quickStatsTopics(park).list).toMatch(/1\. \*\*Elevation Impact[\s\S]*2\. \*\*Crowd Analysis[\s\S]*3\. \*\*Optimal Timing[\s\S]*4\. \*\*Park Scale/);
  expect(knownParkFacts(park)).toContain('- Elevation: 4,000 ft');
  expect(knownParkFacts(park)).toContain('- Usual crowds this month (from past visitor numbers, not live): Low');
  expect(missingDataRule(park)).toBe('');
  expect(quickStatsTopics({ elevation: '4,000 ft' }).count).toBe(3);
});

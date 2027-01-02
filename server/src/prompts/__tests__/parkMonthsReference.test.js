const { PARK_MONTHS_REFERENCE } = require('../parkMonthsReference');
const { TRAILIE_TRAVEL_POLICY } = require('../trailieModelFirstPolicy');
const { TRAILIE_LIVE_BACKEND_INSTRUCTIONS, TRAILIE_LIVE_INSTRUCTIONS } = require('../voiceLivePrompt');
const parkCrowdFacts = require('../../data/parkCrowdFacts.json');
const parkCrowdScores = require('../../data/parkCrowdScores.json');

test('has the same months as the park pages, for every park with a crowd calendar', () => {
  const codes = Object.keys(parkCrowdScores);
  expect(codes.sort()).toEqual(Object.keys(parkCrowdFacts).sort());
  for (const code of codes) {
    const { bestTime, peakMonth } = parkCrowdFacts[code];
    expect(PARK_MONTHS_REFERENCE).toContain(`\n${parkCrowdScores[code].name}: ${bestTime}; busiest ${peakMonth}`);
  }
});

test('chat and voice give the fewer-people months and the best-weather months, each with its reason', () => {
  for (const prompt of [TRAILIE_TRAVEL_POLICY, TRAILIE_LIVE_BACKEND_INSTRUCTIONS]) {
    expect(prompt).toContain(PARK_MONTHS_REFERENCE);
  }
  expect(PARK_MONTHS_REFERENCE).toMatch(/give both answers and say which reason each one is for/);
  expect(PARK_MONTHS_REFERENCE).toMatch(/Never present one set as the only best time/);
  expect(TRAILIE_LIVE_INSTRUCTIONS).toMatch(/Hand over requests [^\n]*the best time of year to visit/);
});

test('says December to February for Ocmulgee Mounds', () => {
  expect(PARK_MONTHS_REFERENCE).toContain('Ocmulgee Mounds: December to February; busiest September');
});

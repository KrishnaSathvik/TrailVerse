const { countedCrowdLevel, calendarBestTime } = require('../crowdCalendar');
const { CROWD_SCORES, preflightCheck } = require('../constraintEngine');
const { CROWD_CALENDAR } = require('../../prompts/coreTrailiePolicy');
const enhancedParkService = require('../../services/enhancedParkService');
const parkCrowdScores = require('../../data/parkCrowdScores.json');
const parkCrowdFacts = require('../../data/parkCrowdFacts.json');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "January to February, October" -> ["January", "February", "October"] */
function monthsIn(range) {
  return range.split(', ').flatMap((part) => {
    const [from, to = from] = part.split(' to ').map((name) => MONTHS.indexOf(name));
    const run = [];
    for (let month = from; ; month = (month + 1) % 12) {
      run.push(MONTHS[month]);
      if (month === to) return run;
    }
  });
}

const starting = (start) => ({ dates: { start }, interests: [] });

describe('one crowd calendar for the park pages, the comparison and Trailie', () => {
  it('covers the same parks', () => {
    expect(Object.keys(parkCrowdScores).sort()).toEqual(Object.keys(parkCrowdFacts).sort());
    expect(Object.keys(CROWD_SCORES)).toHaveLength(65);
  });

  it('gives the comparison the best months that the park page shows, for every park', async () => {
    for (const [code, facts] of Object.entries(parkCrowdFacts)) {
      const { months, source } = await enhancedParkService.getBestTimeToVisit({ parkCode: code });
      expect(`${code}: ${[...months].sort()}`).toBe(`${code}: ${monthsIn(facts.bestTime).sort()}`);
      expect(source).toBe('crowd_calendar');
    }
  });

  it('scores the busiest month 10, for every park', () => {
    for (const [code, facts] of Object.entries(parkCrowdFacts)) {
      expect(`${code}: ${CROWD_SCORES[code][MONTHS.indexOf(facts.peakMonth)]}`).toBe(`${code}: 10`);
    }
  });

  it('uses the words that the apps already know', () => {
    expect(countedCrowdLevel('ZION', new Date(2027, 5, 15))).toMatchObject({ level: 'Very High', source: 'visitor_counts' });
    expect(countedCrowdLevel('acad', new Date(2027, 0, 15)).level).toBe('Very Low');
    expect(countedCrowdLevel('cana')).toBeNull();
    expect(calendarBestTime('cana')).toBeNull();
  });

  it('only calls a park closed in a month when nobody is counted there', () => {
    expect(preflightCheck(starting('2027-01-15T12:00:00'), 'acad').blockers).toEqual([]);
    expect(preflightCheck(starting('2027-01-15T12:00:00'), 'yell').blockers).toEqual([]);
    expect(preflightCheck(starting('2027-01-15T12:00:00'), 'isro').blockers).toHaveLength(1);
  });

  it('gives Trailie the same months, with 2025 totals called 2025', () => {
    expect(CROWD_CALENDAR).toContain('Great Smoky Mountains [');
    expect(CROWD_CALENDAR).toMatch(/Dry Tortugas \[[\d,]+\] fewer people: Feb\n/);
    expect(CROWD_CALENDAR).toContain('TOP 10 MOST VISITED (2025 data)');
    expect(CROWD_CALENDAR).not.toContain('2024');
  });
});

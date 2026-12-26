import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import PARK_CROWD_SCORES from '@/data/parkCrowdScores.json';
import { bestMonths, buildCompareRows, compareParkName, isSameRow, monthRanges } from '../compareFacts';

const zion = {
  parkCode: 'zion',
  fullName: 'Zion National Park',
  designation: 'National Park',
  states: 'UT',
  latitude: '37.2',
  description: 'Follow the paths.',
  addresses: [{ city: 'Springdale', stateCode: 'UT' }],
  activities: [{ name: 'Astronomy' }, { name: 'Biking' }],
  entranceFees: [{ cost: '35.00', title: 'Entrance - Private Vehicle' }],
  operatingHours: [{ description: 'Open 9 a.m. to 5 p.m. daily. Closed for storms.' }],
  weather: { current: { temp: 34, condition: 'clear sky' }, seasonal: { summer: { avg: 75 }, winter: { avg: 30 } } },
  crowdLevel: { level: 'Low', confidence: 0.9, source: 'predictive_model' },
  facilities: {
    visitorCenters: { count: 4, locations: ['Zion Canyon Visitor Center'] },
    camping: { count: 1, locations: ['Watchman'] },
    lodging: { available: true },
    foodServices: false,
    accessibility: { wheelchairAccessible: true },
  },
  reviews: { totalReviews: 1, averageRating: 5 },
};
const brca = {
  ...zion,
  parkCode: 'brca',
  fullName: 'Bryce Canyon National Park',
  weather: { current: { temp: 30, condition: 'clear sky' } },
};
const settled = { isLoading: false, parkingByCode: { zion: [], brca: [] } };
const rowsFor = (parks, state = settled) =>
  Object.fromEntries(buildCompareRows(parks, state).map((row) => [row.key, row]));

describe('compare facts', () => {
  it('shows only facts that rest on data, never the made-up ones the API still sends', () => {
    const text = JSON.stringify(buildCompareRows([zion, brca], settled));
    expect(text).not.toMatch(/lodging|food|wheelchair|accessib|confidence|summer|winter|best overall/i);
    expect(rowsFor([zion, brca]).fee.cells[0]).toEqual({ status: 'ok', value: '$35', note: 'per vehicle' });
    expect(rowsFor([zion, brca]).hours.cells[0].value).toBe('Open 9 a.m. to 5 p.m. daily.');
    expect(rowsFor([zion, brca]).facilities.cells[0].value).toBe('4 visitor centers, 1 campground');
  });

  it('says weather could not load instead of using an invented temperature', () => {
    const fallback = { ...zion, weather: { current: { temp: 70, condition: 'Partly Cloudy' }, source: 'fallback' } };
    const { weather: missing, ...noWeather } = zion;
    expect(missing).toBeDefined();
    [fallback, noWeather, { ...zion, weather: null }].forEach((park) => {
      expect(rowsFor([park, brca]).weather.cells[0]).toEqual({ status: 'failed', value: 'Couldn’t load' });
    });
    expect(rowsFor([noWeather, brca], { ...settled, isLoading: true }).weather.cells[0].status).toBe('loading');
  });

  it('does not pass off stand-in crowds, facilities or a failed parking request as facts', () => {
    const park = {
      ...zion,
      crowdLevel: { level: 'High', source: 'basic_model' },
      facilities: {
        visitorCenters: { count: 1, locations: ['Main Visitor Center'] },
        camping: { count: 1, locations: ['Main Campground'] },
      },
    };
    const rows = rowsFor([park, brca], { isLoading: false, parkingFailedByCode: { zion: true, brca: true } });
    ['crowds', 'facilities', 'parking'].forEach((key) => expect(rows[key].cells[0].status).toBe('failed'));
  });

  it('takes best months from monthly visits, like park pages, and says so when a park has none', () => {
    const elsewhere = { ...zion, parkCode: 'xxxx', bestTimeToVisit: { months: ['March'] } };
    const { bestMonths: row } = rowsFor([zion, elsewhere]);
    expect(row.cells.map((cell) => cell.value)).toEqual(['November to March', 'Not listed']);
    expect(bestMonths('ever')).toContain('May');
  });

  it('keeps the monthly crowd scores in step with the server', () => {
    const file = resolve(process.cwd(), '../server/src/utils/constraintEngine.js');
    if (!existsSync(file)) return;
    const body = readFileSync(file, 'utf8').split('const CROWD_SCORES = {')[1].split('};')[0];
    const server = Object.fromEntries(
      [...body.matchAll(/^\s*(\w+):\s*(\[[^\]]+\])/gm)].map(([, code, scores]) => [code, JSON.parse(scores)])
    );
    expect(PARK_CROWD_SCORES).toEqual(server);
  });

  it('marks a row as the same only when every loaded value matches', () => {
    const rows = rowsFor([zion, brca]);
    expect(rows.fee.same).toBe(true);
    expect(rows.weather.same).toBe(false);
    expect(isSameRow([{ status: 'ok', value: 'Low' }, { status: 'ok', value: 'Low' }, { status: 'ok', value: 'High' }])).toBe(false);
    expect(isSameRow([{ status: 'ok', value: '2 lots' }, { status: 'ok', value: '2 lots', note: '1 live' }])).toBe(false);
    expect(isSameRow([{ status: 'loading', value: 'Loading…' }, { status: 'loading', value: 'Loading…' }])).toBe(false);
  });

  it('shortens park names for the columns', () => {
    expect(compareParkName('Sequoia & Kings Canyon National Parks')).toBe('Sequoia & Kings Canyon');
    expect(compareParkName('National Park of American Samoa')).toBe('National Park of American Samoa');
  });
});

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '../page';
import { bestStargazingTime, readConditions, splitLabel, toLines } from '../homeFeed';

const mocks = vi.hoisted(() => ({ feed: null, alerts: [] }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/common/Header', () => ({ default: () => <nav>Header</nav> }));
vi.mock('@/components/common/Footer', () => ({ default: () => <footer>Footer</footer> }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { _id: 'u1' }, loading: false, isAuthenticated: true }) }));
vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }) => (queryKey[0] === 'dailyFeed'
    ? { data: mocks.feed, isLoading: false, error: null }
    : { data: mocks.alerts }),
}));

const feed = {
  parkOfDay: { parkCode: 'jotr', name: 'Joshua Tree National Park', states: 'CA', image: 'https://www.nps.gov/jotr.jpg' },
  natureFact: 'Two deserts meet here.',
  personalizedRecommendations: ['Walk the Hidden Valley loop early.', 'Be at Keys View before sunset.'],
  parkInfoInsights: ['**Park Highlights:** Boulder country.'],
  weatherInsights: '- Clothing & Gear: bring a fleece.\n- Current conditions: Unknown, Unknown°F.',
  quickStatsInsights: ['Optimal Timing: go early.'],
  rawWeatherData: { source: 'openweather-api', processedData: { current: { temperature: 55, condition: 'clear sky', windSpeed: 3, humidity: 32, visibility: 6 } } },
  rawAstroData: { source: 'sunrise-sunset-api', localTimes: { sunrise: '6:47 AM', sunset: '4:40 PM', timezone: 'PST' } },
  astroData: { moonPhase: 'Waning Gibbous' },
};

beforeEach(() => { mocks.feed = feed; mocks.alerts = []; });
afterEach(cleanup);

describe('Home', () => {
  it('leads with the park, its conditions and Trailie, then what to do, alerts and the rest', () => {
    mocks.alerts = [
      { id: 'a', title: 'Trail closed', category: 'Park Closure', description: 'Closed until April.', url: 'https://www.nps.gov/a' },
      { id: 'b', title: 'Busy lots', category: 'Caution', description: 'Lots fill by 9.' },
    ];
    render(<HomePage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Joshua Tree National ParkToday’s park, /);
    expect(screen.getByRole('link', { name: 'Plan with Trailie' })).toHaveAttribute('href', '/plan-ai?park=jotr&name=Joshua%20Tree%20National%20Park');
    expect(screen.getByRole('link', { name: 'Park details' })).toHaveAttribute('href', '/parks/joshua-tree-national-park');
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'What to dotoday.', '2 active alertsfrom the park.', 'Nature fact', 'Park insights', 'More detailif you’re going.',
    ]);
    expect(screen.getByText('Footer')).toBeInTheDocument();

    const [first, second] = screen.getAllByRole('group').filter((node) => node.querySelector('.home-alert__kind'));
    expect(first).toHaveAttribute('open');
    expect(second).not.toHaveAttribute('open');
    expect(within(first).getByRole('link', { name: 'NPS details' })).toHaveAttribute('href', 'https://www.nps.gov/a');
  });

  it('shows each condition once', () => {
    render(<HomePage />);
    for (const value of ['55°F', '6:47 AM', '4:40 PM', '6:10 PM', 'Waning Gibbous', '3 mph', '32%', '6 mi', 'PST']) {
      expect(screen.getAllByText(value)).toHaveLength(1);
    }
  });

  it('leaves out what is missing instead of filling it in', () => {
    mocks.feed = { parkOfDay: { parkCode: 'jotr', name: 'Joshua Tree National Park', image: '/background1.png' } };
    const { container } = render(<HomePage />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.home-now')).toBeNull();
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
    expect(container.textContent).not.toMatch(/unavailable|not available|will appear here|—/i);
  });
});

describe('daily feed values', () => {
  it('ignores the values the server fills in when a provider fails', () => {
    const conditions = readConditions({
      rawWeatherData: { source: 'openweather-api', rawResponse: { source: 'fallback' }, processedData: { current: { temperature: 70 } } },
      rawAstroData: { source: 'error', localTimes: { sunrise: '6:30 AM', sunset: '6:30 PM' } },
      astroData: { moonPhase: 'Waxing Crescent' },
    });
    expect(conditions).toEqual({ temperature: null, summary: '', facts: [] });
  });

  it('reads lists, fenced lists and plain lines without repeats, markers or unknowns', () => {
    expect(toLines('```json\n["One: a", "Two: b"]\n```', ['One: a'])).toEqual(['One: a', 'Two: b']);
    expect(toLines('1. First\n• Second\n- 68: Unknown°F')).toEqual(['First', 'Second']);
    expect(toLines(['8:00 AM is a good start.'])).toEqual(['8:00 AM is a good start.']);
  });

  it('splits labels but not clock times', () => {
    expect(splitLabel('**Safety:** carry water.')).toEqual({ label: 'Safety', body: 'carry water.' });
    expect(splitLabel('Arrive by 8:30 for parking.').label).toBeNull();
  });

  it('works out stargazing time across midnight', () => {
    expect(bestStargazingTime('4:40 PM')).toBe('6:10 PM');
    expect(bestStargazingTime('11:15 PM')).toBe('12:45 AM');
    expect(bestStargazingTime(null)).toBeNull();
  });
});

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCompareLanding } from '@/data/compareLandings';

const mocks = vi.hoisted(() => ({ replace: vi.fn(), comparison: {}, parks: {} }));

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => mocks.searchParams,
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, user: null }) }));
vi.mock('@/hooks/useVisitedParks', () => ({ useVisitedParks: () => ({ isParkVisited: () => false }) }));
vi.mock('@/hooks/useFavorites', () => ({ useFavorites: () => ({ isParkFavorited: () => false }) }));
vi.mock('@/hooks/useParks', () => ({
  useAllParksLite: () => ({ data: { data: Object.values(mocks.parks) }, isLoading: false }),
}));
vi.mock('@/hooks/useEnhancedParks', () => ({ useParkComparison: () => mocks.comparison }));
vi.mock('@/hooks/useCompareParkingLots', () => ({
  useCompareParkingLots: () => ({ parkingByCode: { zion: [], brca: [] }, parkingFailedByCode: {} }),
}));
vi.mock('@/services/npsApi', () => ({
  default: {
    fetchParksByCodes: async (codes) => codes.map((code) => mocks.parks[code]),
    getParkByCode: async (code) => mocks.parks[code],
  },
}));
vi.mock('@/utils/analytics', () => ({ logEvent: vi.fn() }));

import ComparePageClient from '@/app/compare/ComparePageClient';
import { CompareExplainer, ComparePageTop } from '@/app/compare/ComparePageSeo';
import { CompareLandingTop } from '../CompareLandingSeo';

const park = (parkCode, name) => ({
  parkCode,
  fullName: `${name} National Park`,
  designation: 'National Park',
  states: 'UT',
  description: 'A park.',
  activities: [{ name: 'Biking' }],
  entranceFees: [{ cost: '35.00', title: 'Entrance - Private Vehicle' }],
});
const enhanced = (parkCode, name, weather) => ({
  ...park(parkCode, name),
  weather,
  crowdLevel: { level: 'Low', confidence: 0.9, source: 'predictive_model' },
  facilities: {
    visitorCenters: { count: 1 }, camping: { count: 2 }, lodging: { available: true }, accessibility: { wheelchairAccessible: true },
  },
  reviews: { totalReviews: 0, averageRating: 0 },
});
const row = (label) => screen.getByRole('rowheader', { name: new RegExp(`^${label}`) }).closest('[role="row"]');

const landing = getCompareLanding('zion-vs-bryce');

beforeEach(() => {
  mocks.replace.mockReset();
  mocks.router = { replace: mocks.replace };
  mocks.searchParams = new URLSearchParams();
  mocks.parks = { zion: park('zion', 'Zion'), brca: park('brca', 'Bryce Canyon'), arch: park('arch', 'Arches') };
  mocks.comparison = {
    isLoading: false,
    data: {
      parks: [
        enhanced('zion', 'Zion', { current: { temp: 34, condition: 'clear sky' }, seasonal: { summer: { avg: 75 } } }),
        enhanced('brca', 'Bryce Canyon', { current: { temp: 55, condition: 'Partly Cloudy' }, source: 'fallback' }),
      ],
      commonActivities: { commonToAll: [{ title: 'Hiking' }] },
    },
  };
  sessionStorage.clear();
  window.history.replaceState({}, '', '/compare/zion-vs-bryce');
});

async function renderPair() {
  render(
    <>
      <CompareLandingTop landing={landing} />
      <ComparePageClient initialParkCodes={landing.codes} landingSlug={landing.slug} />
    </>
  );
  await screen.findByRole('table');
}

describe('Compare page', () => {
  it('leaves out the made-up facts and the winner verdict', async () => {
    await renderPair();
    const page = document.body.textContent;
    expect(page).not.toMatch(/lodging|food services|wheelchair|confidence|summer|winter|best overall/i);
    expect(page).toContain('In common: Hiking.');
    expect(within(row('Best time to visit')).getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      'November to December', 'March to April, October',
    ]);
  });

  it('says so when weather could not load', async () => {
    await renderPair();
    const [zionCell, bryceCell] = within(row('Weather now')).getAllByRole('cell');
    expect(zionCell).toHaveTextContent('34°F');
    expect(bryceCell).toHaveTextContent('Couldn’t load');
    expect(document.body.textContent).not.toMatch(/55°F|70°F/);
  });

  it('grays the rows that are the same and not the ones that differ', async () => {
    await renderPair();
    expect(row('Entrance fee')).toHaveClass('cmp-fact--same');
    expect(row('Weather now')).not.toHaveClass('cmp-fact--same');
  });

  it('keeps a ready-made pair on its own address, headline and intro after its parks load', async () => {
    await renderPair();
    // The pair is saved by an effect that can run just after the table appears. The same
    // effect decides whether to change the address, so check the address after it has run.
    await waitFor(() => expect(sessionStorage.getItem('trailverse-compare-selection')).toBe('zion,brca'));
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(landing.headline);
    expect(screen.getByText(landing.intro)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: landing.label })).toHaveAttribute('aria-current', 'page');
  });

  it('moves to a shareable address once the visitor changes the pair', async () => {
    await renderPair();
    fireEvent.click(screen.getByRole('button', { name: 'Add park' }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Arches/ }));
    });
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/compare?parks=zion%2Cbrca%2Carch', { scroll: false }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks for a second park when only one is picked', async () => {
    window.history.replaceState({}, '', '/compare?parks=zion');
    render(<ComparePageClient initialParkCodes={['zion']} />);
    expect(await screen.findByText('Add one more park to compare')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add park' })).toHaveLength(1);
  });

  it('goes back to two open spots and nothing else to press after Clear all', async () => {
    await renderPair();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(await screen.findByText('Select at least 2 parks to compare')).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Add park', 'Add park']);
  });

  it('server-renders the headline and the explainer', () => {
    const html = renderToStaticMarkup(<><ComparePageTop /><CompareExplainer /></>);
    const text = new DOMParser().parseFromString(html, 'text/html').body.textContent;
    expect(text).toContain('Compare Parks & Sites');
    ['Entrance Fees & Parking', 'Crowds & Best Times', 'Activities & Facilities'].forEach((heading) => {
      expect(text).toContain(heading);
    });
    expect(text).toContain('Compare top activities, visitor centers, and campgrounds side by side for any park or site.');
  });
});

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BlogContentRenderer from '../BlogContentRenderer';
import TrailTableWidget from '../TrailTableWidget';
import { alertPostedDate, sortAlertsNewestFirst } from '../ParkAlertsWidget';
import { campgroundRows, LODGING_SEARCH_NOTE, sideLabel, townParts } from '../ParkLodgingWidget';
import { splitBlogContent } from '@/lib/blogWidgets';

const getParkAlerts = vi.fn();
const apiGet = vi.fn();

vi.mock('@/services/npsApi', () => ({
  default: { getParkAlerts: (...args) => getParkAlerts(...args) },
}));

vi.mock('@/services/enhancedApi', () => ({
  default: { get: (...args) => apiGet(...args) },
}));

const ALERTS = [
  { id: 'a1', title: 'Old notice', category: 'Information', description: '<p>Old</p>', lastIndexedDate: '2024-03-11 09:00:00.0' },
  { id: 'a2', title: 'Cholla Cactus Garden closed', category: 'Park Closure', description: 'Closed for work.', url: 'https://www.nps.gov/jotr/learn/news/x.htm', lastIndexedDate: '2026-12-01 10:00:00.0' },
];

const CAMPGROUNDS = [
  { id: 'c1', name: 'Hidden Valley Campground', url: 'https://www.nps.gov/jotr/planyourvisit/hidden-valley.htm', reservationUrl: '', reservationInfo: 'Hidden Valley Campground is first-come, first-served year round.', campsites: { totalSites: '44' } },
  { id: 'c2', name: 'Jumbo Rocks Campground', reservationUrl: 'https://www.recreation.gov/camping/campgrounds/272300', campsites: { totalSites: '124' } },
  { id: 'c3', name: 'Ryan Campground', reservationUrl: 'https://www.recreation.gov/camping/campgrounds/10056207', campsites: { totalSites: '31' } },
  { id: 'c4', name: 'Mystery Camp', reservationUrl: 'javascript:alert(1)', campsites: { totalSites: '5' } },
];

const LODGING = {
  parkCode: 'jotr',
  lodging: [
    { place: 'Twentynine Palms, California', searchUrl: 'https://www.booking.com/searchresults.html?ss=Twentynine%20Palms', airbnbSearchUrl: 'https://www.airbnb.com/s/homes?query=Twentynine%20Palms' },
    { place: 'Joshua Tree, California', side: "West side, by the park's Park Overview (West Entrance)", searchUrl: 'https://www.booking.com/searchresults.html?ss=Joshua%20Tree', airbnbSearchUrl: 'https://evil.example.com/x' },
  ],
};

function renderWithQuery(ui) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const TABLE_HTML = '<table><thead><tr><th>Trail</th><th>Distance</th><th>Difficulty</th></tr></thead><tbody>'
  + '<tr><td>Ryan Mountain</td><td>3 mi</td><td>Strenuous</td></tr>'
  + '<tr><td>Cap Rock</td><td>0.4 mi</td><td>Easy</td></tr>'
  + '<tr><td>Mastodon Peak</td><td>2.9 mi</td><td>Moderate</td></tr>'
  + '<tr><td>Keys View</td><td>0.25 mi</td><td>Easy</td></tr></tbody></table>';

beforeEach(() => {
  getParkAlerts.mockReset();
  apiGet.mockReset();
});

afterEach(cleanup);

describe('BlogContentRenderer', () => {
  it('renders a post without markers as one HTML block, as before', () => {
    const { container } = renderWithQuery(<BlogContentRenderer html="<p>Hello</p><h2>Two</h2>" className="blog-prose w-full" />);
    const root = container.firstChild;
    expect(root.className).toBe('blog-prose w-full');
    expect(root.innerHTML).toBe('<p>Hello</p><h2>Two</h2>');
    expect(getParkAlerts).not.toHaveBeenCalled();
  });

  it('swaps markers for widgets and never shows marker text', async () => {
    getParkAlerts.mockResolvedValue(ALERTS);
    const html = `<p>Intro</p><p>{{tv:alerts jotr compact}}</p><p>Middle</p>${TABLE_HTML}<p>{{tv:trails}}</p><p>{{tv:alerts jotr}}</p><p>{{tv:bogus jotr}}</p><p>End</p>`;
    const { container } = renderWithQuery(<BlogContentRenderer html={html} />);

    expect(container.textContent).not.toContain('{{');
    expect(container.textContent).toContain('Intro');
    expect(container.textContent).toContain('End');
    // The trail table renders once, as the widget.
    expect(container.querySelectorAll('table')).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'Filter by difficulty' })).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('2 active NPS alerts for this park right now.')).toBeInTheDocument());
    expect(screen.getByText('See the alerts below').getAttribute('href')).toBe('#tv-park-alerts');
    expect(container.querySelector('#tv-park-alerts')).not.toBeNull();
    expect(screen.getByText('Cholla Cactus Garden closed')).toBeInTheDocument();
    // Newest first.
    const titles = [...container.querySelectorAll('#tv-park-alerts .tv-alert-title')].map((n) => n.textContent);
    expect(titles[0]).toBe('Cholla Cactus Garden closed');
    expect(getParkAlerts).toHaveBeenCalledWith('jotr');
    // Only the first HTML piece keeps the lead paragraph style.
    const pieces = container.querySelectorAll('.blog-prose-segment');
    expect(pieces[0].classList.contains('blog-prose-segment--cont')).toBe(false);
    expect(pieces[1].classList.contains('blog-prose-segment--cont')).toBe(true);
  });

  it('renders nothing for alerts when the request fails', async () => {
    getParkAlerts.mockRejectedValue(new Error('down'));
    const { container } = renderWithQuery(<BlogContentRenderer html="<p>A</p><p>{{tv:alerts jotr}}</p>" />);
    await waitFor(() => expect(getParkAlerts).toHaveBeenCalled());
    expect(container.querySelector('.tv-blog-widget')).toBeNull();
    expect(container.textContent).toBe('A');
  });

  it('shows campgrounds first, then plain lodging searches', async () => {
    apiGet.mockImplementation(async (url) => {
      if (url === '/parks/jotr/campgrounds') return { data: { success: true, data: CAMPGROUNDS } };
      if (url === '/parks/jotr/booking-links') return { data: { success: true, data: LODGING } };
      throw new Error(`unexpected ${url}`);
    });
    const { container } = renderWithQuery(<BlogContentRenderer html="<p>Stay</p><p>{{tv:lodging jotr}}</p>" />);
    await waitFor(() => expect(screen.getByText('Jumbo Rocks Campground')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('Twentynine Palms')).toBeInTheDocument());

    expect(apiGet).toHaveBeenCalledWith('/parks/jotr/booking-links', { categories: 'lodging' }, expect.any(Object));
    const text = container.textContent;
    expect(text.indexOf('Official campgrounds')).toBeLessThan(text.indexOf('Hotels and rentals near the park'));
    expect(text.indexOf('Jumbo Rocks')).toBeLessThan(text.indexOf('Ryan Campground'));
    expect(text.indexOf('Ryan Campground')).toBeLessThan(text.indexOf('Hidden Valley'));
    expect(text).toContain('First come, first served');
    expect(text).toContain(LODGING_SEARCH_NOTE);
    expect(text).toContain('West side');
    expect(text).not.toMatch(/\$\d/);

    const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('https://www.recreation.gov/camping/campgrounds/272300');
    expect(hrefs).toContain('https://www.nps.gov/jotr/planyourvisit/hidden-valley.htm');
    expect(hrefs.some((h) => h.startsWith('javascript:'))).toBe(false);
    expect(hrefs.some((h) => h.includes('evil.example.com'))).toBe(false);
    expect(container.querySelectorAll('a[target="_blank"]:not([rel*="noopener"])')).toHaveLength(0);
  });
});

describe('TrailTableWidget', () => {
  const table = splitBlogContent(`${TABLE_HTML}<p>{{tv:trails}}</p>`)[0].props.table;
  const firstColumn = (container) => [...container.querySelectorAll('tbody tr')].map((tr) => tr.firstChild.textContent);

  it('sorts by a column as numbers and toggles direction', () => {
    const { container } = render(<TrailTableWidget table={table} />);
    expect(firstColumn(container)).toEqual(['Ryan Mountain', 'Cap Rock', 'Mastodon Peak', 'Keys View']);
    fireEvent.click(screen.getByTitle('Sort by Distance'));
    expect(firstColumn(container)).toEqual(['Keys View', 'Cap Rock', 'Mastodon Peak', 'Ryan Mountain']);
    fireEvent.click(screen.getByTitle('Sort by Distance'));
    expect(firstColumn(container)).toEqual(['Ryan Mountain', 'Mastodon Peak', 'Cap Rock', 'Keys View']);
    fireEvent.click(screen.getByTitle('Sort by Difficulty'));
    expect(firstColumn(container)).toEqual(['Cap Rock', 'Keys View', 'Mastodon Peak', 'Ryan Mountain']);
  });

  it('filters by difficulty', () => {
    const { container } = render(<TrailTableWidget table={table} />);
    const group = screen.getByRole('group', { name: 'Filter by difficulty' });
    fireEvent.click(within(group).getByText('Easy'));
    expect(firstColumn(container)).toEqual(['Cap Rock', 'Keys View']);
    expect(container.textContent).toContain('2 of 4 trails shown');
    fireEvent.click(within(group).getByText('All'));
    expect(firstColumn(container)).toHaveLength(4);
  });
});

describe('widget helpers', () => {
  it('reads NPS posted dates and sorts alerts newest first', () => {
    expect(alertPostedDate({ lastIndexedDate: '2026-12-01 10:00:00.0' })).toBe('2026-12-01');
    expect(alertPostedDate({})).toBeNull();
    const sorted = sortAlertsNewestFirst([{ title: 'none' }, ...ALERTS]);
    expect(sorted.map((a) => a.title)).toEqual(['Cholla Cactus Garden closed', 'Old notice', 'none']);
  });

  it('orders campgrounds and keeps unsafe links out', () => {
    const rows = campgroundRows(CAMPGROUNDS);
    expect(rows.map((r) => r.name)).toEqual(['Jumbo Rocks Campground', 'Ryan Campground', 'Hidden Valley Campground', 'Mystery Camp']);
    expect(rows[2].firstComeOnly).toBe(true);
    expect(rows[3].reservationUrl).toBeNull();
    expect(rows[3].firstComeOnly).toBe(false);
  });

  it('formats town names and sides', () => {
    expect(townParts('Yucca Valley, California')).toEqual({ town: 'Yucca Valley', region: 'California' });
    expect(sideLabel("West side, by the park's Park Overview (West Entrance)")).toBe('West side');
    expect(sideLabel('')).toBeNull();
  });
});

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ItineraryCatalog from '../ItineraryCatalog';
import PublicItinerary from '../[slug]/PublicItinerary';
import ItineraryPage from '../[slug]/page';
import { PUBLIC_ITINERARIES } from '@/data/publicItineraries';
import { renderToString } from 'react-dom/server';

vi.mock('@/components/common/Header', () => ({ default: () => null }));
vi.mock('@/components/common/Footer', () => ({ default: () => null }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not-found'); } }));
vi.mock('@/components/itinerary/ItineraryMapView', () => ({ DAY_COLORS: ['green'], default: ({ activeDayId }) => <div data-testid="trip-map">{activeDayId}</div> }));
afterEach(cleanup);
const sample = { slug: 'test-trip', title: 'Example park', description: 'A relaxed trip.', prompt: 'Plan a relaxed park trip.', tags: ['Weekend', 'Fall'], images: [], plan: { days: [{ dayNumber: 1, label: 'Coast', stops: [{ id: 'cove', name: 'Quiet Cove', type: 'viewpoint', note: 'Go at low tide.', latitude: 40, longitude: -110, coordinateSource: 'trailverse_catalog' }] }, { dayNumber: 2, label: 'Mountains', stops: [] }], tripGuidance: [{ text: 'Check park access.', source: 'https://www.nps.gov/' }] } };

describe('public itinerary library', () => {
  it('separates the frozen itinerary link from a new personalized conversation', () => {
    render(<ItineraryCatalog samples={[sample]} />);
    expect(screen.getByRole('link', { name: 'View itinerary →' })).toHaveAttribute('href', '/itineraries/test-trip');
    const href = screen.getByRole('link', { name: 'Plan a similar trip' }).getAttribute('href');
    const url = new URL(href, 'https://example.com');
    expect(url.searchParams.get('entry')).toBe('new-trip');
    expect(url.searchParams.get('ask')).toContain(sample.prompt);
    expect(url.searchParams.has('tripId')).toBe(false);
  });
  it('filters without turning unavailable results into fake itinerary links', () => {
    render(<ItineraryCatalog samples={[sample]} />);
    fireEvent.click(screen.getByRole('button', { name: '7+ days' }));
    expect(screen.queryByRole('link', { name: 'View itinerary →' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fall' }));
    expect(screen.getByRole('link', { name: 'View itinerary →' })).toBeInTheDocument();
  });
  it('shows every day at once and the exact public question without a personalization form', () => {
    const before = JSON.stringify(sample);
    render(<PublicItinerary sample={sample} />);
    expect(screen.getByRole('heading', { name: 'Day 1 Coast' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Day 2 Mountains' })).toBeInTheDocument();
    expect(screen.getByText('Go at low tide.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Before you go' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent('Sample itineraries');
    expect(screen.getByText(`“${sample.prompt}”`)).toBeInTheDocument();
    expect(screen.getByText('What we asked Trailie')).toBeVisible();
    expect(screen.getByText('What we asked Trailie').closest('details')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Make this trip yours' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Browse more sample/ })).toHaveAttribute('href', '/itineraries');
    expect(JSON.stringify(sample)).toBe(before);
  });
  it('loads the map only when asked, for the whole trip or one day', () => {
    render(<PublicItinerary sample={sample} />);
    expect(screen.queryByTestId('trip-map')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View map' }));
    expect(screen.getByRole('dialog', { name: 'Trip map · Example park' })).toBeInTheDocument();
    expect(screen.getByTestId('trip-map')).toHaveTextContent('all');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('trip-map')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'See Day 1 on the map' }));
    expect(screen.getByTestId('trip-map')).toHaveTextContent('day-1');
    fireEvent.click(screen.getByRole('button', { name: 'Close trip map' }));
    expect(screen.queryByTestId('trip-map')).not.toBeInTheDocument();
  });
  it('writes the full text of every published trip into the server HTML', () => {
    for (const trip of PUBLIC_ITINERARIES) {
      const page = document.createElement('div');
      page.innerHTML = renderToString(<PublicItinerary sample={trip} />);
      for (const day of trip.plan.days) {
        expect(page.textContent).toContain(day.dayStructure.summary);
        for (const stop of day.stops) expect(page.textContent).toContain(stop.name);
      }
      expect(page.querySelectorAll('section.trip-day')).toHaveLength(trip.plan.days.length);
    }
  });
  it('offers one Trailie link under the question, with the trip typed in', () => {
    render(<PublicItinerary sample={sample} />);
    const link = screen.getByRole('link', { name: /Ask Trailie/ });
    expect(link).toHaveAttribute('rel', 'nofollow');
    const url = new URL(link.getAttribute('href'), 'https://example.com');
    expect(url.pathname).toBe('/plan-ai');
    expect(url.searchParams.get('entry')).toBe('new-trip');
    expect(url.searchParams.get('ask')).toContain(sample.prompt);
  });
  it('keeps the captured answer available without replacing the itinerary', () => {
    render(<PublicItinerary sample={{ ...sample, response: 'Arrival travel is outside these two days.', plan: { ...sample.plan, generatedAt: '2026-10-15T12:00:00Z' } }} />);
    const answer = screen.getByText('Trailie’s original answer').closest('details');
    expect(answer).not.toHaveAttribute('open');
    expect(answer).toHaveTextContent('Arrival travel is outside these two days.');
    expect(answer).toHaveTextContent('Recorded October 15, 2026.');
    expect(screen.getByRole('heading', { name: 'Day 1 Coast' })).toBeInTheDocument();
  });
  it('returns 404 for unpublished samples without querying account APIs', async () => {
    await expect(ItineraryPage({ params: Promise.resolve({ slug: 'unpublished' }) })).rejects.toThrow('not-found');
  });
});

import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { TripGuidance } from '../TripWorkspaceView';

afterEach(cleanup);

it('omits guidance when there is nothing relevant', () => {
  const { container } = render(<TripGuidance plan={{ days: [] }} />);
  expect(container).toBeEmptyDOMElement();
});

it.each([
  ['Shuttle', 'https://www.nps.gov/zion/planyourvisit/zion-canyon-shuttle-system.htm'],
  ['Hotel', 'https://hotel.example/reservations'],
  ['Permit', 'https://www.recreation.gov/permits/123456'],
  ['Restaurant', 'https://restaurant.example/reserve'],
  ['Rental car', 'https://rental.example/locations/springdale'],
  ['Attraction', 'https://museum.example/tickets'],
  ['Tour', 'https://operator.example/book'],
  ['Camping', 'https://www.recreation.gov/camping/campgrounds/232447'],
])('renders %s as a clickable resource in one Things to Know section after reload', (heading, url) => {
  const plan = JSON.parse(JSON.stringify({ days: [], narrativeSections: [{ placement: 'after_plan', heading, markdown: `Check [official information](${url}). Availability is not confirmed.` }] }));
  render(<TripGuidance plan={plan} />);
  expect(screen.getAllByRole('heading', { name: 'Things to Know' })).toHaveLength(1);
  expect(screen.queryByText('Before booking')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'official information' })).toHaveAttribute('href', url);
});

it('says once, under Things to Know, which drives depend on seasonal roads in an undated trip', () => {
  const stops = [{ id: 's0', name: 'West Thumb Geyser Basin' }, { id: 's1', name: 'Old Faithful' }, { id: 's2', name: 'Grand Prismatic Spring' }];
  const plan = { days: [{ id: 'd1', dayNumber: 1, stops, travelEdges: [
    { sourceStopId: 's0', targetStopId: 's1', relationship: 'transfer', status: 'unverified', durationSeconds: null, source: null,
      routeTiming: { basis: 'current_roads', seasonalRoadAccess: true } },
    { sourceStopId: 's1', targetStopId: 's2', relationship: 'transfer', status: 'verified', travelMode: 'driving', durationSeconds: 900,
      source: { evidenceId: 'route', provider: 'google_maps' }, routeTiming: { basis: 'current_roads' } },
  ] }] };
  render(<TripGuidance plan={plan} />);
  expect(screen.getAllByRole('heading', { name: 'Things to Know' })).toHaveLength(1);
  expect(screen.getByText(/West Thumb Geyser Basin to Old Faithful depends on seasonal road openings/)).toBeInTheDocument();
  expect(screen.getByText(/measured on today's roads because this trip has no dates/)).toBeInTheDocument();
});

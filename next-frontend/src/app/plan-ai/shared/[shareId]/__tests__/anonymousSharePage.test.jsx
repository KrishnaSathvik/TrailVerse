import { afterEach, expect, it, vi } from 'vitest';
import SharedTripPage, { generateMetadata } from '../page';
import { getSharedTrip } from '@/lib/sharedTrips';

vi.mock('@/lib/sharedTrips', () => ({ getSharedTrip: vi.fn() }));
vi.mock('@/components/shared-trip/SharedTripPageClient', () => ({ default: () => null }));
vi.mock('next/navigation', () => ({
  redirect: (url) => { throw new Error(`redirect:${url}`); },
  notFound: () => { throw new Error('not-found'); },
}));

afterEach(() => vi.clearAllMocks());

// An API that still sends the owner (before the server change is deployed).
const olderApiTrip = {
  title: 'Zion weekend',
  parkName: 'Zion National Park',
  conversation: [{ role: 'user', content: 'Plan Zion' }],
  plan: { days: [{ id: 'd1', stops: [] }] },
  sharedBy: { name: 'Owner Name', firstName: 'Owner', avatar: 'https://example.com/owner.png' },
};

it('never passes the owner into the client page, even from an older API response', async () => {
  getSharedTrip.mockResolvedValue(olderApiTrip);
  const element = await SharedTripPage({ params: Promise.resolve({ shareId: 'abc123' }) });
  expect(element.props.trip).not.toHaveProperty('sharedBy');
  expect(JSON.stringify(element.props)).not.toMatch(/Owner Name|owner\.png/);
  expect(element.props.trip.title).toBe('Zion weekend');
});

it('keeps the owner out of the page metadata', async () => {
  getSharedTrip.mockResolvedValue(olderApiTrip);
  const metadata = await generateMetadata({ params: Promise.resolve({ shareId: 'abc123' }) });
  expect(JSON.stringify(metadata)).not.toMatch(/Owner/);
});

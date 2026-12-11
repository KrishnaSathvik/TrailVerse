import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ContinueSharedTripButton from '../ContinueSharedTripButton';

const mocks = vi.hoisted(() => ({
  auth: {},
  push: vi.fn(),
  toast: vi.fn(),
  copy: vi.fn(),
  guest: vi.fn(),
  ensure: vi.fn(),
  log: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.toast }) }));
vi.mock('@/services/tripService', () => ({
  default: { copySharedTrip: mocks.copy, continueSharedTripAsGuest: mocks.guest },
}));
vi.mock('@/lib/guestSessionIdentity', () => ({ ensureGuestSessionIdentity: mocks.ensure }));
vi.mock('@/utils/analytics', () => ({ logSharedTripContinued: mocks.log }));

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  mocks.ensure.mockReturnValue({ anonymousId: 'guest_v2_11111111-1111-4111-8111-111111111111' });
});
afterEach(cleanup);

it('signed in: copies the shared trip and opens the private copy in Trailie', async () => {
  mocks.auth = { isAuthenticated: true, loading: false };
  mocks.copy.mockResolvedValue({ tripId: 'copy-1', ownTrip: false });
  render(<ContinueSharedTripButton shareId="share-1" />);
  fireEvent.click(screen.getByRole('button', { name: /Continue this trip/ }));
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/plan-ai/copy-1?chat=true'));
  expect(mocks.copy).toHaveBeenCalledWith('share-1');
  expect(mocks.guest).not.toHaveBeenCalled();
  expect(mocks.log).toHaveBeenCalledWith({ viewer: 'signed_in', ownTrip: false });
});

it('guest: seeds a guest chat and opens that conversation', async () => {
  mocks.auth = { isAuthenticated: false, loading: false };
  mocks.guest.mockResolvedValue({ conversationId: 'conv-9' });
  render(<ContinueSharedTripButton shareId="share-1" />);
  fireEvent.click(screen.getByRole('button', { name: /Continue this trip/ }));
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/plan-ai?entry=continue&conversation=conv-9'));
  expect(mocks.guest).toHaveBeenCalledWith('share-1', 'guest_v2_11111111-1111-4111-8111-111111111111');
  expect(sessionStorage.getItem('trailieActiveConversation')).toBe('conv-9');
  expect(mocks.copy).not.toHaveBeenCalled();
  expect(mocks.log).toHaveBeenCalledWith({ viewer: 'guest' });
});

it('shows an error and stays on the page when continuing fails', async () => {
  mocks.auth = { isAuthenticated: false, loading: false };
  mocks.guest.mockRejectedValue({ response: { status: 429 } });
  render(<ContinueSharedTripButton shareId="share-1" />);
  fireEvent.click(screen.getByRole('button', { name: /Continue this trip/ }));
  await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Sign in to keep more shared trips.', 'error'));
  expect(mocks.push).not.toHaveBeenCalled();
});

it('waits for sign-in state before acting', () => {
  mocks.auth = { isAuthenticated: false, loading: true };
  render(<ContinueSharedTripButton shareId="share-1" />);
  fireEvent.click(screen.getByRole('button', { name: /Continue this trip/ }));
  expect(mocks.guest).not.toHaveBeenCalled();
  expect(mocks.copy).not.toHaveBeenCalled();
});

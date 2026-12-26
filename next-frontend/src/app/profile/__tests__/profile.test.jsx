import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ProfilePage from '../page';

const mocks = vi.hoisted(() => ({
  tab: 'account',
  replace: vi.fn(),
  push: vi.fn(),
  user: { _id: 'u1', email: 'sam@example.com', name: 'Sam Lee', createdAt: '2026-01-01T00:00:00Z' },
  update: vi.fn(),
  removeFavorite: vi.fn(),
  toast: vi.fn(),
}));
const router = { replace: mocks.replace, push: mocks.push };
const auth = { user: mocks.user, isAuthenticated: true, userDataLoaded: true, updateUser: vi.fn() };
const toast = { showToast: mocks.toast };
const socket = { subscribe: vi.fn(), unsubscribe: vi.fn(), subscribeToProfile: vi.fn(), subscribeToBlogs: vi.fn() };
const profile = { firstName: 'Sam', lastName: 'Lee', email: 'sam@example.com', phone: '', bio: '', website: '', location: 'Moab, UT', avatar: '/a.png' };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/profile',
  useSearchParams: () => new URLSearchParams(`tab=${mocks.tab}`),
}));
vi.mock('@components/common/Header', () => ({ default: () => <nav>Header</nav> }));
vi.mock('@components/common/Footer', () => ({ default: () => <footer>Footer</footer> }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => toast }));
vi.mock('@hooks/useWebSocket', () => ({ useWebSocket: () => socket }));
vi.mock('@hooks/useFavorites', () => {
  const value = { favorites: [{ parkCode: 'zion', parkName: 'Zion', createdAt: '2026-05-01' }], removeFavorite: mocks.removeFavorite, loading: false };
  return { useFavorites: () => value };
});
vi.mock('@hooks/useVisitedParks', () => {
  const value = { visitedParks: [], removeVisited: vi.fn(), loading: false };
  return { useVisitedParks: () => value };
});
vi.mock('@hooks/useSavedEvents', () => {
  const value = { savedEvents: [], loading: false };
  return { useSavedEvents: () => value };
});
vi.mock('@hooks/useUserReviews', () => {
  const value = { data: { data: [{ _id: 'r1', parkCode: 'zion', rating: 4, title: 'Great', comment: 'Go early.', visitYear: 2025, createdAt: '2026-05-01' }] }, isLoading: false, error: null, refetch: vi.fn() };
  return { useUserReviews: () => value };
});
vi.mock('../../../hooks/useParks', () => {
  const value = { data: { data: [{ parkCode: 'zion', fullName: 'Zion National Park', states: 'UT', description: 'Canyon.' }] }, isLoading: false };
  return { useAllParksLite: () => value };
});
vi.mock('../../../hooks/useParkRatings', () => ({ useParkRatings: () => ({ data: {} }) }));
vi.mock('@/services/userService', () => ({ default: { getProfile: async () => profile, updateProfile: mocks.update } }));

const open = async (tab) => {
  mocks.tab = tab;
  await act(async () => { render(<ProfilePage />); });
  await screen.findByRole('heading', { level: 1, name: 'Sam Lee' });
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ success: true, data: { emailNotifications: true } }),
  }));
  window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  mocks.update.mockResolvedValue({ ...profile, firstName: 'Samuel' });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('keeps its sections as tabs tied to their panel, in the URL', async () => {
  await open('account');
  const tab = screen.getByRole('tab', { name: 'Account' });
  expect(tab).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tabpanel')).toHaveAttribute('id', tab.getAttribute('aria-controls'));
  fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
  expect(mocks.replace).toHaveBeenCalledWith('/profile?tab=settings', { scroll: false });
  fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowDown' });
  expect(mocks.replace).toHaveBeenLastCalledWith('/profile?tab=favorites', { scroll: false });
});

it('edits and saves account details', async () => {
  await open('account');
  expect(screen.getByLabelText('First Name')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
  fireEvent.change(screen.getByLabelText('First Name'), { target: { value: 'Samuel' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Samuel', location: 'Moab, UT' }));
});

it('shows saved parks as photo cards that can be removed without opening the park', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await open('favorites');
  const card = screen.getByRole('article');
  const link = screen.getByRole('link', { name: /Zion National Park/ });
  expect(card).toContainElement(link);
  expect(link).toHaveAttribute('href', '/parks/zion-national-park');
  const remove = screen.getByRole('button', { name: 'Remove from favorites' });
  expect(link).not.toContainElement(remove);
  await act(async () => { fireEvent.click(remove); });
  expect(mocks.removeFavorite).toHaveBeenCalledWith('zion');
});

it('lists reviews as rows with a delete dialog', async () => {
  await open('reviews');
  expect(screen.getByRole('img', { name: '4 out of 5 stars' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Delete review' }));
  expect(screen.getByRole('dialog', { name: 'Delete Review' })).toBeInTheDocument();
});

it('changes the password in a dialog that names each error beside its field', async () => {
  await open('settings');
  await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Blog Notifications' })).toBeChecked());
  fireEvent.click(screen.getByRole('button', { name: 'Change Password' }));
  const dialog = screen.getByRole('dialog', { name: 'Change Password' });
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'short' } });
  const submit = [...dialog.querySelectorAll('button')].find((button) => button.textContent === 'Change Password');
  await act(async () => { fireEvent.click(submit); });
  expect(screen.getByLabelText('New Password')).toHaveAccessibleDescription('Password must be at least 8 characters');
  fireEvent.click(screen.getByRole('button', { name: 'Close change password dialog' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

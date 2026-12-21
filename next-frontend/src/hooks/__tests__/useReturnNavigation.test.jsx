import { renderHook, waitFor } from '@testing-library/react';
import { rememberReturnPath } from '@/lib/returnNavigation';
import { useReturnNavigation } from '../useReturnNavigation';

const nav = { pathname: '/parks/state/utah', search: '' };
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

describe('useReturnNavigation', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    nav.pathname = '/parks/state/utah';
    nav.search = '';
  });

  it('uses the defaults when nothing says where the visitor came from', () => {
    const { result } = renderHook(() => useReturnNavigation({ defaultHref: '/discover', defaultLabel: 'Discover' }));
    expect(result.current).toEqual({ backHref: '/discover', backLabel: 'Discover' });
  });

  it('uses the caller remembered on click when the URL has no ?from=', async () => {
    rememberReturnPath('/parks/state/utah', '/explore');
    const { result } = renderHook(() => useReturnNavigation({ defaultHref: '/discover', defaultLabel: 'Discover' }));
    await waitFor(() => expect(result.current).toEqual({ backHref: '/explore', backLabel: 'Explore' }));
  });

  it('lets ?from= in the URL win over the remembered caller', async () => {
    rememberReturnPath('/parks/state/utah', '/explore');
    nav.search = 'from=%2Fmap';
    const { result } = renderHook(() => useReturnNavigation({ defaultHref: '/discover', defaultLabel: 'Discover' }));
    await waitFor(() => expect(result.current).toEqual({ backHref: '/map', backLabel: 'Map' }));
  });
});

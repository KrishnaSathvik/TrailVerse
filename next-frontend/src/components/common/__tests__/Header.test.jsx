import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Header from '../Header';

const mockUseAuth = vi.fn();
const mockUsePathname = vi.fn(() => '/');

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }) => <a href={href} {...props}>{children}</a>,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../ThemeSwitcher', () => ({
  default: () => <div>Theme Switcher</div>,
  SegmentedThemeSkeleton: () => <div>Theme Skeleton</div>,
}));

vi.mock('../Button', () => ({
  default: ({ children, onClick, className }) => (
    <button type="button" onClick={onClick} className={className}>
      {children}
    </button>
  ),
}));

vi.mock('@components/icons', () => ({
  Menu: (props) => <svg {...props} />,
  X: (props) => <svg {...props} />,
  LogOut: (props) => <svg {...props} />,
  Sparkles: (props) => <svg {...props} />,
  ChevronDown: (props) => <svg {...props} />,
}));

describe('Header mobile navigation', () => {
  beforeEach(() => {
    vi.stubGlobal('scrollTo', vi.fn());
    mockUsePathname.mockReturnValue('/');
    mockUseAuth.mockReturnValue({
      isAuthenticated: false,
      authReady: false,
      initialAuthHint: false,
      user: null,
      logout: vi.fn(),
      loading: false,
    });
  });

  it('shows primary mobile links inline without opening a menu', () => {
    render(<Header />);

    const mobileNav = within(screen.getByTestId('mobile-inline-nav'));

    expect(mobileNav.getByRole('link', { name: 'Explore' })).toBeInTheDocument();
    expect(mobileNav.getByRole('link', { name: 'Blog' })).toBeInTheDocument();
    expect(mobileNav.queryByRole('link', { name: 'Events' })).not.toBeInTheDocument();
    expect(mobileNav.getByRole('link', { name: 'Map' })).toBeInTheDocument();
    expect(mobileNav.getByRole('link', { name: 'Trailie' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'TrailVerse home' })).toBeInTheDocument();
  });

  it('shows auth mobile nav immediately when SSR auth cookie hint is present', () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      authReady: false,
      initialAuthHint: true,
      user: null,
      logout: vi.fn(),
      loading: true,
    });

    render(<Header />);

    const mobileNav = within(screen.getByTestId('mobile-inline-nav'));
    expect(mobileNav.getByRole('link', { name: 'Home' })).toBeInTheDocument();
  });

  it('marks the current mobile nav link as selected', () => {
    mockUsePathname.mockReturnValue('/explore');

    render(<Header />);

    const exploreLink = within(screen.getByTestId('mobile-inline-nav')).getByRole('link', {
      name: 'Explore',
    });
    expect(exploreLink).toHaveAttribute('aria-current', 'page');
    expect(exploreLink.className).toContain('header-mobile-nav-item');
    expect(exploreLink).not.toHaveAttribute('style');
  });

  it('opens the mobile more menu with secondary links', async () => {
    render(<Header />);

    const mobileNav = within(screen.getByTestId('mobile-inline-nav'));
    await userEvent.click(mobileNav.getByRole('button', { name: /more/i }));

    const moreMenu = document.getElementById('more-navigation-menu-mobile');

    expect(moreMenu).toBeInTheDocument();
    expect(within(moreMenu).queryByRole('menuitem', { name: 'Map' })).not.toBeInTheDocument();
    expect(within(moreMenu).queryByRole('menuitem', { name: 'Trailie' })).not.toBeInTheDocument();
    expect(within(moreMenu).getByRole('menuitem', { name: 'Compare' })).toBeInTheDocument();
    expect(within(moreMenu).queryByRole('menuitem', { name: 'Blog' })).not.toBeInTheDocument();
    expect(within(moreMenu).getByRole('menuitem', { name: 'Events' })).toBeInTheDocument();
    expect(within(moreMenu).queryByRole('menuitem', { name: 'Log out' })).not.toBeInTheDocument();
  });

  it.each([false, true])('has itineraries, planning guides and the Crowd Calendar in More (signed in: %s)', async (isAuthenticated) => {
    mockUseAuth.mockReturnValue({
      isAuthenticated,
      authReady: isAuthenticated,
      initialAuthHint: isAuthenticated,
      user: isAuthenticated ? { role: 'user' } : null,
      logout: vi.fn(),
      loading: false,
    });
    render(<Header />);
    await userEvent.click(within(screen.getByTestId('mobile-inline-nav')).getByRole('button', { name: /more/i }));

    for (const id of ['more-navigation-menu-mobile', 'more-navigation-menu-desktop']) {
      const menu = within(document.getElementById(id));
      expect(menu.getByRole('menuitem', { name: 'Sample Itineraries' })).toHaveAttribute('href', '/itineraries');
      expect(menu.getByRole('menuitem', { name: 'Planning Guides' })).toHaveAttribute('href', '/guides');
      expect(menu.getByRole('menuitem', { name: 'Crowd Calendar' })).toHaveAttribute('href', '/reports/when-to-go.html');
    }
  });

  it('keeps blog inside more for authenticated users', async () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      authReady: true,
      initialAuthHint: true,
      user: { role: 'user' },
      logout: vi.fn(),
      loading: false,
    });

    render(<Header />);

    const mobileNav = within(screen.getByTestId('mobile-inline-nav'));

    await waitFor(() => {
      expect(mobileNav.getByRole('link', { name: 'Home' })).toBeInTheDocument();
    });
    expect(mobileNav.queryByRole('link', { name: 'Blog' })).not.toBeInTheDocument();
    expect(mobileNav.queryByRole('link', { name: 'Events' })).not.toBeInTheDocument();
    expect(mobileNav.getByRole('link', { name: 'Map' })).toBeInTheDocument();

    await userEvent.click(mobileNav.getByRole('button', { name: /more/i }));

    const moreMenu = document.getElementById('more-navigation-menu-mobile');
    expect(within(moreMenu).queryByRole('menuitem', { name: 'Map' })).not.toBeInTheDocument();
    expect(within(moreMenu).getByRole('menuitem', { name: 'Blog' })).toBeInTheDocument();
    expect(within(moreMenu).getByRole('menuitem', { name: 'Events' })).toBeInTheDocument();
    expect(within(moreMenu).getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument();
  });

  it('does not show logout while auth is optimistic (SSR cookie hint, user not loaded)', async () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      authReady: false,
      initialAuthHint: true,
      user: null,
      logout: vi.fn(),
      loading: true,
    });

    render(<Header />);

    const mobileNav = within(screen.getByTestId('mobile-inline-nav'));
    await waitFor(() => {
      expect(mobileNav.getByRole('link', { name: 'Home' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    await userEvent.click(mobileNav.getByRole('button', { name: /more/i }));

    const moreMenu = document.getElementById('more-navigation-menu-mobile');
    expect(within(moreMenu).queryByRole('menuitem', { name: 'Log out' })).not.toBeInTheDocument();
  });

  it('shows logout after client mount when auth is ready', async () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      authReady: true,
      initialAuthHint: true,
      user: { role: 'user' },
      logout: vi.fn(),
      loading: false,
    });

    render(<Header />);

    const mobileNav = within(screen.getByTestId('mobile-inline-nav'));
    await userEvent.click(mobileNav.getByRole('button', { name: /more/i }));

    await waitFor(() => {
      const moreMenu = document.getElementById('more-navigation-menu-mobile');
      expect(within(moreMenu).getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument();
    });
  });
});

describe('Header on /plan-ai matches other product pages', () => {
  beforeEach(() => {
    vi.stubGlobal('scrollTo', vi.fn());
    mockUsePathname.mockReturnValue('/plan-ai');
    mockUseAuth.mockReturnValue({
      isAuthenticated: false,
      authReady: false,
      initialAuthHint: false,
      user: null,
      logout: vi.fn(),
      loading: false,
    });
  });

  it('shows the same mobile links as Explore, Map, and Blog', () => {
    render(<Header />);

    const mobileNav = within(screen.getByTestId('mobile-inline-nav'));
    expect(mobileNav.getByRole('link', { name: 'Explore' })).toBeInTheDocument();
    expect(mobileNav.getByRole('link', { name: 'Map' })).toBeInTheDocument();
    expect(mobileNav.getByRole('link', { name: 'Trailie' })).toHaveAttribute('aria-current', 'page');
    expect(mobileNav.getByRole('link', { name: 'Blog' })).toBeInTheDocument();
    expect(mobileNav.getByRole('button', { name: /more/i })).toBeInTheDocument();
    expect(screen.queryByTestId('plan-ai-pinned-nav')).not.toBeInTheDocument();
  });

  it('keeps Home in the mobile row when signed in', () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      authReady: true,
      initialAuthHint: true,
      user: { role: 'user' },
      logout: vi.fn(),
      loading: false,
    });

    render(<Header />);

    const mobileNav = within(screen.getByTestId('mobile-inline-nav'));
    expect(mobileNav.getByRole('link', { name: 'Home' })).toBeInTheDocument();
    expect(mobileNav.getByRole('link', { name: 'Explore' })).toBeInTheDocument();
    expect(mobileNav.getByRole('link', { name: 'Map' })).toBeInTheDocument();
    expect(mobileNav.getByRole('link', { name: 'Trailie' })).toHaveAttribute('aria-current', 'page');
  });

  it('preserves the full desktop primary row including Home and Trailie', () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      authReady: true,
      initialAuthHint: true,
      user: { role: 'user' },
      logout: vi.fn(),
      loading: false,
    });

    render(<Header />);

    const desktopExplore = screen.getAllByRole('link', { name: 'Explore' });
    expect(desktopExplore.length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Trailie' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Home' }).length).toBeGreaterThan(0);
  });
});

describe('Header route-aware active state', () => {
  beforeEach(() => {
    vi.stubGlobal('scrollTo', vi.fn());
    mockUseAuth.mockReturnValue({
      isAuthenticated: false,
      authReady: false,
      initialAuthHint: false,
      user: null,
      logout: vi.fn(),
      loading: false,
    });
  });

  const currentLinks = () =>
    screen
      .queryAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page')
      .map((link) => link.textContent);

  it.each([
    ['/parks/yellowstone-national-park', 'Explore'],
    ['/parks/state/utah', 'Explore'],
    ['/blog/category/trip-planning', 'Blog'],
    ['/blog/kenai-fjords-day-trip', 'Blog'],
    ['/plan-ai/trip-123', 'Trailie'],
  ])('highlights %s as %s on mobile and desktop', (pathname, label) => {
    mockUsePathname.mockReturnValue(pathname);
    render(<Header />);

    const mobileLink = within(screen.getByTestId('mobile-inline-nav')).getByRole('link', { name: label });
    expect(mobileLink).toHaveAttribute('aria-current', 'page');
    // Desktop + mobile copies of the same item, nothing else.
    expect(currentLinks()).toEqual([label, label]);
  });

  it.each(['/compare/zion-vs-bryce', '/discover/activities/hiking', '/events'])(
    'marks More active and the nested menu item current on %s',
    async (pathname) => {
      mockUsePathname.mockReturnValue(pathname);
      render(<Header />);

      const moreButton = within(screen.getByTestId('mobile-inline-nav')).getByRole('button', { name: /more/i });
      expect(moreButton.className).toContain('header-mobile-nav-item--active');
      expect(currentLinks()).toEqual([]);

      await userEvent.click(moreButton);
      const moreMenu = document.getElementById('more-navigation-menu-mobile');
      const current = within(moreMenu)
        .getAllByRole('menuitem')
        .filter((item) => item.getAttribute('aria-current') === 'page');
      expect(current).toHaveLength(1);
    }
  );

  it.each(['/about', '/features', '/where-next'])(
    'leaves nothing active on footer-only page %s',
    (pathname) => {
      mockUsePathname.mockReturnValue(pathname);
      render(<Header />);

      expect(currentLinks()).toEqual([]);
      const moreButton = within(screen.getByTestId('mobile-inline-nav')).getByRole('button', { name: /more/i });
      expect(moreButton.className).not.toContain('header-mobile-nav-item--active');
    }
  );
});

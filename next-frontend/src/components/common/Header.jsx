"use client";

import React, { useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import { VoiceSessionContext } from '../../context/VoiceSessionContext';
import { LogOut, ChevronDown } from '@components/icons';
import ThemeSwitcher, { SegmentedThemeSkeleton } from './ThemeSwitcher';
import { BROWSE_HUB_NAV_LABEL, BROWSE_HUB_PATH } from '@/lib/browseHub';
import { resolveHeaderMobileNav } from '@/lib/planAiHeaderNav';
import { isNavPathActive } from '@/lib/headerNavActive';
import { captureNavigation } from '@/utils/analytics';

const AUTH_HOME_NAV_ITEM = { path: '/home', label: 'Home' };
const BLOG_NAV_ITEM = { path: '/blog', label: 'Blog' };

const CORE_PRIMARY_NAV_ITEMS = [
  { path: '/explore', label: 'Explore' },
  { path: '/map', label: 'Map' },
  { path: '/plan-ai', label: 'Trailie' },
];

const GUEST_PRIMARY_NAV_ITEMS = [...CORE_PRIMARY_NAV_ITEMS, BLOG_NAV_ITEM];

const SECONDARY_NAV_ITEMS = [
  { path: '/events', label: 'Events' },
  { path: '/compare', label: 'Compare' },
  { path: BROWSE_HUB_PATH, label: BROWSE_HUB_NAV_LABEL },
];

const AUTH_MORE_NAV_ITEMS = [
  { path: '/chat-history', label: 'My Trips' },
  { path: '/profile', label: 'Profile' },
];

/** Active visuals come from aria-current and .header-nav-item--active in styles/look.css. */
const NAV_ITEM_CLASS = 'header-nav-item';
const MOBILE_NAV_ITEM_CLASS = 'header-mobile-nav-item header-nav-item';

const Header = () => {
  const { isAuthenticated, authReady, initialAuthHint, user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const voice = useContext(VoiceSessionContext);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const showAuthChrome = hasMounted && authReady;
  // SSR + first paint: cookie hint only. After mount: full client auth state.
  const showAuthenticatedNav = hasMounted
    ? isAuthenticated
    : Boolean(initialAuthHint && isAuthenticated);

  const primaryNavItems = showAuthenticatedNav
    ? [AUTH_HOME_NAV_ITEM, ...CORE_PRIMARY_NAV_ITEMS]
    : GUEST_PRIMARY_NAV_ITEMS;

  const moreNavItems = showAuthenticatedNav
    ? [BLOG_NAV_ITEM, ...SECONDARY_NAV_ITEMS, ...AUTH_MORE_NAV_ITEMS]
    : SECONDARY_NAV_ITEMS;

  const isActive = (path) => isNavPathActive(path, pathname);


  const {
    inlineNavItems,
    mobileMoreNavItems: currentMoreNavItems,
  } = resolveHeaderMobileNav({
    primaryNavItems,
    moreNavItems,
  });

  const isMoreActive = (items = moreNavItems) => items.some((item) => isActive(item.path));

  const renderNavLink = (item, { onClick, mobileInline = false } = {}) => {
    const active = isActive(item.path);

    return (
      <Link
        key={item.path}
        href={item.path}
        onClick={(event) => {
          captureNavigation(mobileInline ? 'header_mobile' : 'header', item.path);
          onClick?.(event);
        }}
        className={mobileInline ? MOBILE_NAV_ITEM_CLASS : NAV_ITEM_CLASS}
        aria-current={active ? 'page' : undefined}
      >
        {item.label}
      </Link>
    );
  };

  const renderMoreMenuLink = (item, onClick) => (
    <Link
      key={item.path}
      href={item.path}
      onClick={(event) => {
        captureNavigation('header_more', item.path);
        onClick?.(event);
      }}
      className="header-menu__item"
      role="menuitem"
      aria-current={isActive(item.path) ? 'page' : undefined}
    >
      {item.label}
    </Link>
  );

  const handleLogout = () => {
    logout();
    router.push('/');
  };

  const closeMoreMenu = () => setMoreMenuOpen(false);

  const renderSegmentedThemeSwitcher = () =>
    hasMounted ? (
      <ThemeSwitcher variant="segmented" />
    ) : (
      <SegmentedThemeSkeleton />
    );

  useEffect(() => {
    setMoreMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreMenuOpen) return undefined;

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setMoreMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleEscape);

    return () => {
      window.removeEventListener('keydown', handleEscape);
    };
  }, [moreMenuOpen]);

  const renderMoreButton = ({ active = isMoreActive(), mobile = false } = {}) => (
    <button
      type="button"
      onClick={() => setMoreMenuOpen((open) => !open)}
      className={
        mobile
          ? `${MOBILE_NAV_ITEM_CLASS} ${active ? 'header-mobile-nav-item--active header-nav-item--active' : ''}`
          : `${NAV_ITEM_CLASS} ${active ? 'header-nav-item--active' : ''}`
      }
      aria-expanded={moreMenuOpen}
      aria-haspopup="menu"
      aria-controls={mobile ? 'more-navigation-menu-mobile' : 'more-navigation-menu-desktop'}
    >
      More
      <ChevronDown className={`h-4 w-4 transition-transform ${moreMenuOpen ? 'rotate-180' : ''}`} />
    </button>
  );

  const renderMoreDropdown = (align = 'center', items = moreNavItems) => (
    moreMenuOpen ? (
      <div
        id={align === 'right' ? 'more-navigation-menu-mobile' : 'more-navigation-menu-desktop'}
        className={`header-menu absolute right-0 top-full z-[70] mt-2.5 ${
          align === 'right' ? 'lg:hidden' : 'hidden lg:block'
        }`}
        role="menu"
        onClick={(event) => event.stopPropagation()}
      >
        {items.map((item) => renderMoreMenuLink(item, closeMoreMenu))}

        {align === 'right' && voice && !voice.hidden && voice.uiMode === 'closed' && (
          <button
            type="button"
            onClick={() => {
              closeMoreMenu();
              voice.startSession();
            }}
            className="header-menu__item"
            role="menuitem"
          >
            Talk to Trailie
          </button>
        )}

        {align === 'right' && (
          <div className="header-menu__group sm:hidden">
            {renderSegmentedThemeSwitcher()}
          </div>
        )}

        {align === 'right' && showAuthChrome && (
          <div className="header-menu__group">
            <button
              type="button"
              onClick={() => {
                closeMoreMenu();
                handleLogout();
              }}
              className="header-menu__item"
              role="menuitem"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              Log out
            </button>
          </div>
        )}
      </div>
    ) : null
  );

  return (
    <header
      className="sticky top-0 z-50 overflow-visible"
      style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
    >
      <nav className="public-shell relative flow-root">
        {moreMenuOpen && (
          <button
            type="button"
            className="fixed inset-0 z-[60] cursor-default bg-transparent"
            onClick={closeMoreMenu}
            aria-label="Close more menu"
          />
        )}

        <div className="header-bar grid w-full grid-cols-[auto_minmax(0,1fr)] items-center sm:h-16 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-3 lg:h-[4.75rem] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-4">
          <div className="flex shrink-0 items-center justify-self-start">
            <Link href="/" className="header-logo flex items-center gap-2.5" aria-label="TrailVerse home">
              {/* Phones: the mark without its square, inside the same bar as the links */}
              <span className="header-logo__mark sm:hidden" aria-hidden="true" />
              <img
                src="/brand/trailverse-logo-40.a8f681720be9.webp"
                srcSet="/brand/trailverse-logo-40.a8f681720be9.webp 1x, /brand/trailverse-logo-80.5ba3166e4f83.webp 2x, /brand/trailverse-logo-120.c31aee090dd3.webp 3x"
                width={40}
                height={40}
                alt=""
                aria-hidden="true"
                className="hidden h-11 w-11 shrink-0 rounded-[14px] object-contain sm:block lg:h-10 lg:w-10 lg:rounded-xl"
              />
              <span
                className="hidden truncate text-[1.25rem] font-semibold tracking-tighter lg:block"
                style={{ color: 'var(--text-primary)' }}
              >
                TrailVerse
              </span>
            </Link>
          </div>

          <div
            className="flex min-w-0 items-center justify-end sm:justify-center lg:justify-self-center"
            aria-label="Primary navigation"
          >
            <div className="header-pill header-pill--compact lg:hidden" data-testid="mobile-inline-nav">
              <div className="header-pill__links">
                {inlineNavItems.map((item) => renderNavLink(item, { mobileInline: true }))}
              </div>

              <div className={`header-pill__more relative ${moreMenuOpen ? 'z-[70]' : ''}`}>
                {renderMoreButton({ active: isMoreActive(currentMoreNavItems), mobile: true })}
                {renderMoreDropdown('right', currentMoreNavItems)}
              </div>
            </div>

            <div className="header-pill hidden lg:flex">
              {primaryNavItems.map((item) => renderNavLink(item))}

              <div className={`relative ${moreMenuOpen ? 'z-[70]' : ''}`}>
                {renderMoreButton({ active: isMoreActive(moreNavItems) })}
                {renderMoreDropdown('center', moreNavItems)}
              </div>
            </div>
          </div>

          <div className="hidden shrink-0 items-center justify-end justify-self-end sm:flex">
            <div className="flex items-center gap-1 lg:gap-2">
              {renderSegmentedThemeSwitcher()}
              {showAuthChrome ? (
                <div className="hidden items-center lg:flex">
                  {user.role === 'admin' && (
                    <Link href="/admin" className="header-nav-item !px-3">
                      Admin
                    </Link>
                  )}
                  <button type="button" onClick={handleLogout} className="header-nav-item !px-3">
                    Log out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </nav>
    </header>
  );
};

export default Header;

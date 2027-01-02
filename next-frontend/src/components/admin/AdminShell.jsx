'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import SwipeRow from '@components/common/SwipeRow';
import AdminRoute from '@components/admin/AdminRoute';
import { useToast } from '@/context/ToastContext';
import { FileText, Layout, LogOut, MessageSquare, Users } from '@components/icons';

const NAV_ITEMS = [
  { href: '/admin', label: 'Overview', icon: Layout, color: 'var(--icon-nature)', exact: true },
  { href: '/admin/content', label: 'Content', icon: FileText, color: 'var(--icon-discovery)' },
  { href: '/admin/community', label: 'Community', icon: MessageSquare, color: 'var(--icon-event)' },
  { href: '/admin/users', label: 'Users', icon: Users, color: 'var(--icon-travel)' },
];

function isNavActive(pathname, href, exact) {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

const AdminShell = ({ title, subtitle, actions, problem, children }) => {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  // The editor has its own green button (Publish), and New Post would only lose what's being written.
  const inEditor = pathname?.startsWith('/admin/blog');

  const handleLogout = async () => {
    try {
      const authService = (await import('@/services/authService')).default;
      authService.logout();
      showToast('Logged out successfully', 'success');
      router.push('/admin/login');
    } catch {
      showToast('Logout failed', 'error');
    }
  };

  return (
    <AdminRoute>
      <div className="admin">
        <aside className="admin-menu">
          <Link href="/admin" className="admin-menu__brand">
            TrailVerse <span className="tv-soft">Admin</span>
          </Link>
          <SwipeRow as="nav" className="admin-menu__nav" aria-label="Admin">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="admin-menu__item"
                aria-current={isNavActive(pathname, item.href, item.exact) ? 'page' : undefined}
              >
                <item.icon className="h-4 w-4" style={{ color: item.color }} aria-hidden="true" />
                {item.label}
              </Link>
            ))}
          </SwipeRow>
          <button type="button" onClick={handleLogout} className="admin-menu__item">
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Logout
          </button>
        </aside>

        <div className="admin-main">
          <header className="admin-top">
            <div className="admin-top__text">
              {title && <h1 className="admin-title">{title}</h1>}
              {subtitle && <p>{subtitle}</p>}
            </div>
            <div className="admin-top__side">
              <SwipeRow className="admin-actions">
                {actions}
                {!inEditor && <Link href="/admin/blog/new" className="tv-btn tv-btn--sm tv-btn--go">New Post</Link>}
              </SwipeRow>
              <div role="alert">{problem && <p className="admin-problem">{problem}</p>}</div>
            </div>
          </header>

          <main>{children}</main>
        </div>
      </div>
    </AdminRoute>
  );
};

export default AdminShell;

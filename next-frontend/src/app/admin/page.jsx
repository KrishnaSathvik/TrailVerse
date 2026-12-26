'use client';

import React from 'react';
import { Calendar, FileText, RefreshCw, Users, Zap } from '@components/icons';
import AdminShell from '@components/admin/AdminShell';
import { AdminKpi, AdminSection } from '@components/admin/AdminUI';
import { useAdminDashboard } from '@/hooks/useAdminDashboard';
import LoadingSpinner from '@/components/common/LoadingSpinner';

export default function AdminOverviewPage() {
  const { stats, recentActivity, loading, refreshing, fetchData } = useAdminDashboard();

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const offline = stats.apiConnected ? undefined : 'Offline';

  return (
    <AdminShell
      title="Overview"
      subtitle="Platform health and recent activity."
      actions={
        <button type="button" onClick={fetchData} className="tv-btn tv-btn--sm">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      }
    >
      {!stats.apiConnected && (
        <p className="admin-note !justify-start !gap-3 !flex-nowrap"><Zap className="h-5 w-5" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />Some statistics are stale. Use Refresh to retry the admin endpoints.</p>
      )}

      <div className="admin-stats">
        <AdminKpi icon={Users} iconColor="var(--icon-discovery)" label="Total Users" value={stats.totalUsers.toLocaleString()} hint={offline} />
        <AdminKpi icon={FileText} iconColor="var(--icon-travel)" label="Blog Posts" value={stats.totalPosts} hint={offline} />
        <AdminKpi icon={Calendar} iconColor="var(--icon-nature)" label="Trip Plans" value={stats.totalTrips} hint={offline} />
      </div>

      <div className="grid gap-10 min-[1000px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] min-[1000px]:gap-12">
        <AdminSection title="Recent Activity">
          {recentActivity.length > 0 ? (
            recentActivity.map((activity) => (
              <div key={activity.id} className="admin-row">
                <p className="line-clamp-2 font-medium">{activity.action || 'Unknown action'}</p>
                <p className="admin-meta break-words">
                  {activity.user || 'Unknown user'} • {activity.time || 'Unknown time'}
                </p>
              </div>
            ))
          ) : (
            <p className="admin-row admin-meta">No recent activity</p>
          )}
        </AdminSection>

        <AdminSection title="Active Users">
          <dl className="admin-facts">
            <div>
              <dt>Online (15 min)</dt>
              <dd className="admin-stat__value">{stats.onlineUsers}</dd>
            </div>
            <div>
              <dt>Active (30 days)</dt>
              <dd className="admin-stat__value">{stats.activeUsers30d}</dd>
            </div>
          </dl>
        </AdminSection>
      </div>
    </AdminShell>
  );
}

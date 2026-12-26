'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RefreshCw } from '@components/icons';
import AdminShell from '@components/admin/AdminShell';
import TestimonialsManagement from '@components/admin/TestimonialsManagement';
import { AdminKpi, AdminLoading } from '@components/admin/AdminUI';
import testimonialService from '@/services/testimonialService';

export default function AdminCommunityPage() {
  const [stats, setStats] = useState({ total: 0, pending: 0, approved: 0, featured: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadStats = async () => {
    try {
      setLoading(true);
      const data = await testimonialService.getTestimonialsStats();
      setStats({
        total: data.total || 0,
        pending: data.pending || 0,
        approved: data.approved || (data.total - data.pending) || 0,
        featured: data.featured || 0,
      });
    } catch {
      setStats({ total: 0, pending: 0, approved: 0, featured: 0 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, [refreshKey]);

  const refresh = () => setRefreshKey((k) => k + 1);

  const kpis = useMemo(() => ([
    { label: 'Total', value: stats.total },
    { label: 'Pending review', value: stats.pending },
    { label: 'Approved', value: stats.approved },
    { label: 'Featured', value: stats.featured },
  ]), [stats]);

  return (
    <AdminShell
      title="Community"
      subtitle="Review visitor testimonials before they appear on the site."
      actions={
        <button type="button" onClick={refresh} className="tv-btn tv-btn--sm">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      }
    >
      <div className="admin-stats">
        {kpis.map((kpi) => (
          <AdminKpi key={kpi.label} label={kpi.label} value={kpi.value} />
        ))}
      </div>

      {stats.pending > 0 && (
        <div className="admin-note">
          <span>{stats.pending} testimonial{stats.pending === 1 ? '' : 's'} waiting for approval</span>
          <Link href="/testimonials" className="tv-more">See public page →</Link>
        </div>
      )}

      {loading ? (
        <AdminLoading label="Loading testimonials…" />
      ) : (
        <TestimonialsManagement embedded refreshKey={refreshKey} onStatsChange={loadStats} />
      )}
    </AdminShell>
  );
}

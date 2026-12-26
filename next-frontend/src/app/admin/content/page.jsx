'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Edit, Eye, FileText, RefreshCw, Trash2 } from '@components/icons';
import { useToast } from '@/context/ToastContext';
import api from '@/services/api';
import blogService from '@/services/blogService';
import AdminShell from '@components/admin/AdminShell';
import {
  AdminLoading,
  AdminKpi,
  AdminSection,
  AdminTabs,
  AdminEmptyState,
  AdminBadge,
  AdminIconButton,
  AdminIconLink,
  AdminPager,
} from '@components/admin/AdminUI';
import { useAdminDashboard } from '@/hooks/useAdminDashboard';

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'published', label: 'Published' },
  { id: 'draft', label: 'Drafts' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'archived', label: 'Archived' },
];

function statusTone(status) {
  if (status === 'published') return 'success';
  if (status === 'scheduled') return 'info';
  if (status === 'archived') return 'neutral';
  return 'warning';
}

export default function AdminContentPage() {
  const { showToast } = useToast();
  const { posts, scheduledPosts, loading, refreshing, fetchData } = useAdminDashboard();
  const [statusTab, setStatusTab] = useState('all');
  const [page, setPage] = useState(1);
  const perPage = 12;

  const counts = useMemo(() => ({
    all: posts.length + scheduledPosts.length,
    published: posts.filter((p) => p.status === 'published').length,
    draft: posts.filter((p) => p.status === 'draft').length,
    scheduled: scheduledPosts.length,
    archived: posts.filter((p) => p.status === 'archived').length,
  }), [posts, scheduledPosts]);

  const filteredPosts = useMemo(() => {
    const pool = statusTab === 'scheduled'
      ? scheduledPosts
      : statusTab === 'all'
        ? [...posts, ...scheduledPosts]
        : posts.filter((p) => p.status === statusTab);
    return pool.sort((a, b) => {
      const dateA = a.scheduledAt || a.publishedAt || a.createdAt;
      const dateB = b.scheduledAt || b.publishedAt || b.createdAt;
      return new Date(dateB) - new Date(dateA);
    });
  }, [posts, scheduledPosts, statusTab]);

  const tabs = STATUS_TABS.map((t) => ({ ...t, count: counts[t.id] }));
  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / perPage));
  const visible = filteredPosts.slice((page - 1) * perPage, page * perPage);

  const formatDate = (date) =>
    date ? new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this post permanently?')) return;
    try {
      await blogService.deletePost(id);
      await fetchData();
      showToast('Post deleted', 'success');
    } catch {
      showToast('Failed to delete post', 'error');
    }
  };

  const handlePublishNow = async (postId) => {
    try {
      // publishedAt is server-owned (first publication only); don't send it.
      await blogService.updatePost(postId, { status: 'published', scheduledAt: null });
      showToast('Published', 'success');
      fetchData();
    } catch {
      showToast('Publish failed', 'error');
    }
  };

  const handlePublishOverdue = async () => {
    try {
      const response = await api.post('/blogs/publish-scheduled');
      if (response.data.success) {
        showToast(`Published ${response.data.data.length} post(s)`, 'success');
        fetchData();
      }
    } catch {
      showToast('Batch publish failed', 'error');
    }
  };

  if (loading) {
    return (
      <AdminShell title="Content" subtitle="Blog posts and publishing queue.">
        <AdminLoading label="Loading content…" />
      </AdminShell>
    );
  }

  return (
    <AdminShell
      title="Content"
      subtitle="Blog CMS — drafts, scheduled posts, and published articles."
      actions={
        <button type="button" onClick={fetchData} className="tv-btn tv-btn--sm">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      }
    >
      <div className="admin-stats">
        <AdminKpi label="Published" value={counts.published} />
        <AdminKpi label="Drafts" value={counts.draft} />
        <AdminKpi label="Scheduled" value={counts.scheduled} />
        <AdminKpi label="Archived" value={counts.archived} />
      </div>

      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <AdminTabs
          tabs={tabs}
          active={statusTab}
          onChange={(id) => { setStatusTab(id); setPage(1); }}
        />
        {counts.scheduled > 0 && statusTab === 'scheduled' && (
          <button type="button" onClick={handlePublishOverdue} className="tv-btn tv-btn--sm">
            Publish overdue
          </button>
        )}
      </div>

      <AdminSection
        title={STATUS_TABS.find((t) => t.id === statusTab)?.label || 'Posts'}
        description={`${filteredPosts.length} post${filteredPosts.length === 1 ? '' : 's'} in this view`}
        action={<Link href="/blog" className="tv-more">View public blog →</Link>}
      >
        {visible.length === 0 ? (
          <AdminEmptyState
            icon={FileText}
            title="No posts in this view"
            description="Create a new article or switch to another status tab."
            action={<Link href="/admin/blog/new" className="tv-btn tv-btn--sm">Write a post</Link>}
          />
        ) : (
          visible.map((post) => (
            <article key={post._id} className="admin-row flex flex-col gap-2 min-[761px]:flex-row min-[761px]:items-center min-[761px]:gap-6">
              <div className="min-w-0 flex-1">
                <h3 className="font-medium">{post.title}</h3>
                <p className="admin-meta">
                  {post.scheduledAt
                    ? `Scheduled ${formatDate(post.scheduledAt)}`
                    : post.publishedAt
                      ? `Published ${formatDate(post.publishedAt)}`
                      : `Created ${formatDate(post.createdAt)}`}
                  {post.views != null && ` · ${post.views} views`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 min-[761px]:justify-end">
                <AdminBadge tone={statusTone(post.status)}>
                  <span className="capitalize">{post.status}</span>
                </AdminBadge>
                {post.featured && <AdminBadge tone="featured">Featured</AdminBadge>}
              </div>
              <div className="flex items-center max-[760px]:-ml-3 min-[761px]:w-56 min-[761px]:justify-end">
                {post.status === 'scheduled' && (
                  <button type="button" onClick={() => handlePublishNow(post._id)} className="tv-btn tv-btn--sm mr-1">
                    Publish now
                  </button>
                )}
                <AdminIconLink href={`/admin/blog/edit/${post._id}`} title="Edit">
                  <Edit className="h-5 w-5" />
                </AdminIconLink>
                {post.status === 'published' && post.slug && (
                  <AdminIconLink href={`/blog/${post.slug}`} title="View live" target="_blank">
                    <Eye className="h-5 w-5" />
                  </AdminIconLink>
                )}
                <AdminIconButton title="Delete" tone="danger" onClick={() => handleDelete(post._id)}>
                  <Trash2 className="h-5 w-5" />
                </AdminIconButton>
              </div>
            </article>
          ))
        )}
        <AdminPager
          page={page}
          totalPages={totalPages}
          onPrevious={() => setPage((p) => p - 1)}
          onNext={() => setPage((p) => p + 1)}
        />
      </AdminSection>
    </AdminShell>
  );
}

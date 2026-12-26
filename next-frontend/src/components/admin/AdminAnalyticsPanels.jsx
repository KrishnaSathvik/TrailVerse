'use client';

import React, { useMemo, useState } from 'react';
import { AdminKpi, AdminSection, AdminTabs, AdminEmptyState } from '@components/admin/AdminUI';
import { Activity, Sparkle, ThumbsUp, TrendUp } from '@components/icons';

export const Sparkline = ({ data, height = 48, color = 'var(--accent-green)' }) => {
  if (!data || data.length === 0) return null;
  const max = Math.max(...data.map((d) => d.count), 1);
  const width = 100;
  const points = data
    .map((d, i) => {
      const x = (i / Math.max(data.length - 1, 1)) * width;
      const y = height - (d.count / max) * (height - 4);
      return `${x},${y}`;
    })
    .join(' ');
  const areaPoints = `0,${height} ${points} ${width},${height}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" style={{ height }} preserveAspectRatio="none">
      <polyline fill="none" stroke={color} strokeWidth="1.5" points={points} />
      <polygon fill={color} fillOpacity="0.1" points={areaPoints} />
    </svg>
  );
};

const MetricTile = ({ label, value, sub }) => <AdminKpi label={label} value={value} hint={sub} />;

const RankList = ({ items, labelKey, valueKey, empty = 'No data yet' }) => {
  if (!items?.length) return <p className="admin-row admin-meta">{empty}</p>;
  return (
    <div className="admin-facts">
      {items.slice(0, 8).map((item, idx) => (
        <div key={item[labelKey] || item._id || idx}>
          <span className="min-w-0 truncate" style={{ flexShrink: 1 }}>
            {item[labelKey] || item._id || item.tool || item.contentId}
          </span>
          <p className="tabular-nums">{item[valueKey] ?? item.count ?? item.calls ?? item.views}</p>
        </div>
      ))}
    </div>
  );
};

export default function AdminAnalyticsPanels({
  userGrowth,
  aiStats,
  anonymousStats,
  trafficData,
  searchData,
  errorData,
  satisfactionData,
  mcpData,
  performanceData,
  popularParks,
}) {
  const [tab, setTab] = useState('growth');

  const signupTotal = userGrowth.reduce((sum, d) => sum + d.count, 0);
  const pageViews = trafficData?.dailyViews?.reduce((s, d) => s + d.count, 0) || 0;

  const tabs = useMemo(() => ([
    { id: 'growth', label: 'Growth' },
    { id: 'ai', label: 'Trailie & AI' },
    { id: 'platform', label: 'Platform' },
    { id: 'mcp', label: 'MCP / ChatGPT' },
  ]), []);

  return (
    <div className="space-y-8">
      <div className="admin-stats">
        <AdminKpi label="Signups (30d)" value={signupTotal} hint="New registered users" />
        <AdminKpi
          label="AI chats (30d)"
          value={aiStats?.recentConversations ?? '—'}
          hint="Authenticated + trip plans"
        />
        <AdminKpi label="Page views (30d)" value={pageViews.toLocaleString()} hint="Tracked page_view events" />
        <AdminKpi
          label="MCP tool calls"
          value={mcpData?.overview?.totalCalls ?? '—'}
          hint="Last 30 days · ChatGPT / Claude"
        />
      </div>

      <AdminTabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'growth' && (
        <div className="grid gap-10 min-[1000px]:grid-cols-2 min-[1000px]:gap-12">
          <AdminSection title="User signups" description="Daily registrations — last 30 days">
            <div className="mb-4"><AdminKpi icon={TrendUp} iconColor="var(--icon-success)" label="total new users" value={signupTotal} /></div>
            <Sparkline data={userGrowth} />
          </AdminSection>

          {anonymousStats ? (
            <AdminSection title="Anonymous funnel" description="Pre-signup Trailie sessions (5-msg cap)">
              <div className="grid grid-cols-2 gap-5">
                <MetricTile label="Total sessions" value={anonymousStats.totalSessions} />
                <MetricTile label="Active (48h)" value={anonymousStats.activeSessions} />
                <MetricTile label="Hit 5-msg limit" value={`${anonymousStats.hitLimitRate}%`} />
                <MetricTile label="Conversion rate" value={`${anonymousStats.conversionRate}%`} sub={`${anonymousStats.convertedSessions} converted`} />
              </div>
            </AdminSection>
          ) : (
            <AdminEmptyState title="No anonymous data" description="Anonymous session analytics will appear once users chat without an account." />
          )}
        </div>
      )}

      {tab === 'ai' && (
        <div className="grid gap-10 min-[1000px]:grid-cols-2 min-[1000px]:gap-12">
          <AdminSection title="Conversation metrics" description="Trailie chat + saved trip plans">
            {aiStats ? (
              <>
                <div className="grid grid-cols-2 gap-5 mb-4">
                  <MetricTile label="Total conversations" value={aiStats.totalConversations} />
                  <MetricTile label="Last 30 days" value={aiStats.recentConversations} />
                  <MetricTile label="Avg msgs / chat" value={aiStats.avgMessagesPerChat} />
                  <MetricTile label="Satisfaction" value={aiStats.satisfactionRate != null ? `${aiStats.satisfactionRate}%` : '—'} />
                </div>
                {aiStats.topParks?.length > 0 && (
                  <>
                    <p className="mb-2 font-medium">Top parks asked</p>
                    <div className="flex flex-wrap gap-2">
                      {aiStats.topParks.filter((p) => p.parkCode).map((p) => (
                        <span key={p.parkCode} className="admin-badge">
                          {p.parkCode.toUpperCase()} · {p.count}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </>
            ) : (
              <AdminEmptyState icon={Sparkle} iconColor="var(--icon-trailie)" title="No AI analytics" description="Start collecting data from Trailie conversations." />
            )}
          </AdminSection>

          <AdminSection title="Feedback satisfaction" description="Thumbs up/down on AI responses">
            {satisfactionData ? (
              <div className="grid grid-cols-3 gap-5">
                <MetricTile label="Total feedback" value={satisfactionData.totalFeedback || 0} />
                <MetricTile label="Positive" value={satisfactionData.positiveFeedback || 0} />
                <MetricTile label="Negative" value={satisfactionData.negativeFeedback || 0} />
              </div>
            ) : (
              <AdminEmptyState icon={ThumbsUp} title="No feedback yet" description="User ratings on AI replies will show here." />
            )}
          </AdminSection>
        </div>
      )}

      {tab === 'platform' && (
        <div className="grid gap-10 min-[1000px]:grid-cols-2 min-[1000px]:gap-12">
          <AdminSection title="Traffic" description="Page views over the last 30 days">
            {trafficData?.dailyViews?.length > 0 ? (
              <>
                <Sparkline data={trafficData.dailyViews} color="var(--icon-discovery)" />
                <p className="admin-meta mt-3">
                  {pageViews > 0
                    ? `${pageViews.toLocaleString()} total page views`
                    : 'No page views recorded yet — browse the site as a visitor, then refresh.'}
                </p>
              </>
            ) : (
              <AdminEmptyState icon={Activity} iconColor="var(--icon-event)" title="Traffic unavailable" description="Could not load traffic analytics. Check your admin session and refresh." />
            )}
          </AdminSection>

          <AdminSection title="Top searches" description="What visitors search for on TrailVerse">
            <RankList items={searchData} labelKey="searchTerm" valueKey="count" />
          </AdminSection>

          <AdminSection title="Errors" description="Most frequent client/API errors">
            <RankList items={errorData} labelKey="errorCode" valueKey="count" empty="No errors tracked — nice!" />
          </AdminSection>

          <AdminSection title="Popular parks" description="Most viewed park pages">
            <RankList items={popularParks} labelKey="contentId" valueKey="views" />
          </AdminSection>

          <AdminSection title="API performance" description="Slowest endpoints (avg response time, last 24h)" className="min-[1000px]:col-span-2">
            <RankList
              items={(performanceData?.apiPerformance || []).map((row) => ({
                _id: row._id,
                count: `${Math.round(row.avgResponseTime || 0)}ms`,
              }))}
              labelKey="_id"
              valueKey="count"
              empty="No API timing data yet — server tracks calls automatically as traffic hits the API."
            />
          </AdminSection>
        </div>
      )}

      {tab === 'mcp' && (
        <AdminSection title="MCP connector usage" description="ChatGPT App & Claude tool calls via trailverse-mcp">
          {mcpData?.overview ? (
            <div className="grid gap-10 min-[1000px]:grid-cols-2 min-[1000px]:gap-12">
              <div className="grid grid-cols-2 gap-5">
                <MetricTile label="Total calls" value={mcpData.overview.totalCalls ?? 0} />
                <MetricTile label="Error rate" value={`${mcpData.overview.errorRate ?? 0}%`} />
                <MetricTile label="Avg execution" value={`${mcpData.overview.avgExecutionTimeMs ?? 0}ms`} />
                <MetricTile label="Period" value={mcpData.period || '30d'} />
              </div>
              <div>
                <p className="mb-2 font-medium">By tool</p>
                <RankList
                  items={(mcpData.toolBreakdown || []).map((row) => ({
                    tool: row.tool || row._id,
                    calls: row.calls || row.count,
                  }))}
                  labelKey="tool"
                  valueKey="calls"
                />
              </div>
            </div>
          ) : (
            <AdminEmptyState icon={Sparkle} iconColor="var(--icon-trailie)" title="No MCP data" description="Tool usage from the ChatGPT app and Claude connector appears here." />
          )}
        </AdminSection>
      )}
    </div>
  );
}

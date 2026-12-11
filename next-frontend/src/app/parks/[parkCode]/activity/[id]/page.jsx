import { notFound, permanentRedirect } from 'next/navigation';
import ActivityDetailClient from './ActivityDetailClient';

import { PARK_PAGE_REVALIDATE_SECONDS } from '@/lib/parkApi';
import { resolveActivityUrl } from '@/lib/activityUrls';
import { siteCanonical } from '@/lib/seo';

const API_URL = process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://trailverse.onrender.com/api'
    : 'http://localhost:5001/api');

async function getActivity(activityId) {
  try {
    const res = await fetch(`${API_URL}/activities/${activityId}`, {
      next: { revalidate: PARK_PAGE_REVALIDATE_SECONDS }
    });

    if (!res.ok) return null;

    const json = await res.json();
    return json?.data || null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }) {
  const { parkCode, id } = await params;
  const activity = await getActivity(id);

  if (!activity?.title) {
    return { title: '404 - Page Not Found | TrailVerse' };
  }

  const { canonicalPath } = resolveActivityUrl(parkCode, activity, id);
  const canonical = siteCanonical(canonicalPath);

  return {
    title: `${activity.title} | TrailVerse`,
    description: activity.shortDescription || activity.description || `Explore ${activity.title} on TrailVerse.`,
    alternates: { canonical },
  };
}

export default async function ActivityDetailPage({ params }) {
  const { parkCode, id } = await params;
  const activity = await getActivity(id);

  if (!activity) {
    notFound();
  }

  // One URL per activity: short codes and parks the activity doesn't belong to
  // redirect to a park it does belong to (prevents duplicate activity URLs).
  const { redirectPath } = resolveActivityUrl(parkCode, activity, id);
  if (redirectPath) {
    permanentRedirect(redirectPath);
  }

  return <ActivityDetailClient activity={activity} parkCode={parkCode} activityId={id} />;
}

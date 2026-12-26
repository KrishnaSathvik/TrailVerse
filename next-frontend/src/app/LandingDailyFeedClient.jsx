"use client";

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Mountain } from '@components/icons';
import OptimizedImage from '@/components/common/OptimizedImage';
import dailyFeedService from '@/services/dailyFeedService';
import { parkToSlug } from '@/utils/parkSlug';
import { LANDING_RETURN_PATH, parkDetailHref } from '@/lib/returnNavigation';
import { stateListLabel } from '@/utils/stateNames';
import { getFeedDateKey } from '@/utils/dailyFeedDate';
import { LANDING_SECTION } from '@/lib/landingLayout';
import { logCtaClick } from '@/utils/analytics';
import { monthCrowds } from '@/lib/crowdCalendar';

const MONTHS = 'January February March April May June July August September October November December'.split(' ');

export default function LandingDailyFeedClient({ initialDailyFeed = null }) {
  const feedDate = getFeedDateKey();

  const { data: dailyFeed, isLoading, isFetched } = useQuery({
    queryKey: ['landingDailyFeed', feedDate],
    queryFn: async () => {
      const feed = await dailyFeedService.getDailyFeed().catch(() => null);
      if (!feed?.parkOfDay) return null;
      return { parkOfDay: feed.parkOfDay, natureFact: feed.natureFact };
    },
    initialData: initialDailyFeed ?? undefined,
    staleTime: 30 * 60 * 1000, // 30 minutes
    gcTime: 60 * 60 * 1000, // 1 hour
    refetchOnMount: initialDailyFeed == null,
  });

  const feed = dailyFeed ?? initialDailyFeed;
  const showSkeleton = isLoading && !feed;
  const shouldHide = isFetched && !(feed?.parkOfDay && feed?.natureFact);

  if (shouldHide) {
    return null;
  }

  // Clean URL in the HTML; ?from=/ only matched the park page's default back
  // link. Analytics keeps the old destination string.
  const parkOfDayHref = feed?.parkOfDay?.name
    ? parkDetailHref(parkToSlug(feed.parkOfDay.name))
    : null;
  const parkOfDayAnalyticsDestination = feed?.parkOfDay?.name
    ? parkDetailHref(parkToSlug(feed.parkOfDay.name), LANDING_RETURN_PATH)
    : null;

  const park = feed?.parkOfDay;
  // The feed's own day, so that the server and the browser name the same month
  const feedMonth = Number(feedDate.slice(5, 7)) - 1;
  const crowds = monthCrowds(park?.parkCode, feedMonth);
  const parkFacts = [
    park?.bestTime ? `Best time of day: ${park.bestTime}` : null,
    crowds ? `Crowds in ${MONTHS[feedMonth]}: ${crowds}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <section className={LANDING_SECTION}>
      {park && feed?.natureFact ? (
        <div className="landing-day">
          <Link
            href={parkOfDayHref}
            className="block"
            aria-label={park.name}
            onClick={() => logCtaClick({
              ctaId: 'park_of_day',
              label: park.name,
              surface: 'landing_daily_feed',
              destination: parkOfDayAnalyticsDestination,
              parkCode: park.parkCode || null,
            })}
          >
            <div className="tv-pic" style={{ aspectRatio: '3 / 2' }}>
              <OptimizedImage src={park.image || '/background1.png'} alt={park.name} />
            </div>
          </Link>

          <div className="min-w-0">
            <h2 className="tv-h2">
              Park of the day{' '}<br />
              <span className="tv-soft">
                {park.name}{park.states ? `, ${stateListLabel(park.states)}` : ''}
              </span>
            </h2>
            {parkFacts && (
              <p className="mt-4 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>{parkFacts}</p>
            )}
            <div className="mb-7 mt-4 flex items-start gap-3">
              <Mountain className="mt-1 h-5 w-5" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
              <p className="min-w-0 text-[1.0625rem] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {feed.natureFact.replace(/\*\*(.*?)\*\*/g, '$1')}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <Link href={parkOfDayHref} className="tv-btn tv-btn--go justify-between">
                Explore today&apos;s park
                <span className="tv-btn__arrow"><ArrowRight className="h-5 w-5" /></span>
              </Link>
              {park.parkCode ? (
                <Link
                  href={`/plan-ai?park=${encodeURIComponent(park.parkCode)}&name=${encodeURIComponent(park.name)}`}
                  className="tv-btn"
                >
                  Plan with Trailie
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      ) : showSkeleton ? (
        <div className="landing-day animate-pulse" aria-hidden="true">
          <div className="tv-pic" style={{ aspectRatio: '3 / 2' }} />
          <div className="space-y-4">
            <div className="h-10 w-3/4 rounded-full" style={{ backgroundColor: 'var(--skeleton)' }} />
            <div className="h-10 w-1/2 rounded-full" style={{ backgroundColor: 'var(--skeleton)' }} />
            <div className="h-24 w-full rounded-2xl" style={{ backgroundColor: 'var(--skeleton)' }} />
          </div>
        </div>
      ) : null}
    </section>
  );
}

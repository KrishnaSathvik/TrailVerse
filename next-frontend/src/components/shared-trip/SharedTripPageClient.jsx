'use client';

import { useMemo } from 'react';
import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import ReturnNavLink from '@/components/common/ReturnNavLink';
import ShareButtons from '@/components/common/ShareButtons';
import SharedConversation from '@/components/ai-chat/SharedConversation';
import SharedTripDayCard from '@/components/shared-trip/SharedTripDayCard';
import TrailiePlanCtaCard from '@/components/plan-ai/TrailiePlanCtaCard';
import ContinueSharedTripButton from '@/components/shared-trip/ContinueSharedTripButton';
import { buildSharedTripMetaLines } from '@/utils/sharedTripFormat';
import {
  SHARED_TRAVELER_AVATAR,
  resolveSharedTripHeadline,
  resolveSharedTripParkLink,
} from '@/utils/sharedTripConversation';
import {
  getSampleItineraryByShareId,
} from '@/data/sampleItineraries';
import { Compass } from '@components/icons';

function SectionHeading({ children }) {
  return (
    <h2 className="tv-h2 mb-6 !text-[2rem]">{children}</h2>
  );
}

function BulletList({ items }) {
  if (!items?.length) return null;

  return (
    <ul>
      {items.map((item, index) => {
        const text = typeof item === 'string' ? item : (item.name || item.label || item.notes || String(item));
        return (
          <li key={`${text}-${index}`} className="border-t border-[var(--border)] py-3 text-base leading-relaxed text-[var(--text-primary)] first:border-t-0">
            {text}
          </li>
        );
      })}
    </ul>
  );
}

function EstimatedCostCard({ estimatedCost }) {
  if (!estimatedCost) return null;

  const rows = [
    estimatedCost.entranceFee ? ['Entrance fee', estimatedCost.entranceFee] : null,
    estimatedCost.camping ? ['Camping', estimatedCost.camping] : null,
    estimatedCost.total ? ['Total estimate', estimatedCost.total] : null,
  ].filter(Boolean);

  return (
    <section className="mb-10">
      <SectionHeading>Estimated cost</SectionHeading>
      <div className="tv-panel !py-2">
        {rows.map(([label, value], index) => {
          const isTotal = index === rows.length - 1 && estimatedCost.total;
          return (
            <div
              key={label}
              className="flex items-center justify-between gap-4 border-t border-[var(--border)] py-3.5 text-base first:border-t-0"
            >
              <span className={isTotal ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}>{label}</span>
              <span className="font-medium text-[var(--text-primary)]">{value}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function SharedTripPageClient({ trip, shareId }) {
  const formData = trip.formData || {};
  const plan = trip.plan || {};
  const days = plan.days || [];
  const highlights = plan.highlights || [];
  const packingList = plan.packingList || [];
  const permits = plan.permits || [];
  const meta = buildSharedTripMetaLines(formData, plan, trip.createdAt);
  // Shares are anonymous: the page never shows who shared the plan.
  const featuredPark = resolveSharedTripParkLink(trip);
  const tripTitle = resolveSharedTripHeadline(trip, featuredPark);
  const sampleItinerary = useMemo(
    () => getSampleItineraryByShareId(shareId),
    [shareId]
  );
  const conversation = trip.conversation;
  const shareUrl = useMemo(
    () => `https://www.nationalparksexplorerusa.com/plan-ai/shared/${shareId}`,
    [shareId]
  );
  const tripForShare = useMemo(
    () => ({
      title: tripTitle,
      parkName: trip.parkName || featuredPark?.name || null,
      parkCode: trip.parkCode || featuredPark?.parkCode || null,
      shareId,
      formData: trip.formData || {},
      plan: trip.plan || {},
    }),
    [tripTitle, trip.parkName, trip.parkCode, featuredPark, shareId, trip.formData, trip.plan]
  );
  const canExportPdf = days.some((day) => (day.stops || []).length > 0);
  const scheduleLine = meta.schedule?.length ? meta.schedule.join(' · ') : null;
  const hasSharedContent =
    days.length > 0 ||
    highlights.length > 0 ||
    packingList.length > 0 ||
    permits.length > 0 ||
    conversation?.length > 0;

  const metaLine = [
    meta.sharedOn || null,
    meta.details?.length ? meta.details.join(' · ') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const planCta = useMemo(() => {
    // A sample itinerary is a prompt starter, not a second demo system: its CTA
    // hands the curated prompt to live Trailie via `?ask=`, which replays it
    // through the normal send path rather than showing pre-generated content.
    if (sampleItinerary?.prompt) {
      const park = featuredPark?.shortLabel || sampleItinerary.parkName || 'trip';
      return {
        title: `Plan your own ${park} trip`,
        body: 'Trailie will build this same plan live for your dates, group, and pace — ask it yourself and adjust from there.',
        button: `Plan my ${park} trip`,
        href: `/plan-ai?entry=new-trip&ask=${encodeURIComponent(sampleItinerary.prompt)}`,
      };
    }

    if (featuredPark) {
      const park = featuredPark.shortLabel;
      return {
        title: `Plan your own ${park} trip`,
        body: 'Tell Trailie your dates, group size, and what you love — hiking, scenic drives, easy walks — and get a day-by-day plan built for you.',
        button: `Plan my ${park} trip`,
        href: `/plan-ai?park=${encodeURIComponent(featuredPark.parkCode)}&name=${encodeURIComponent(featuredPark.name)}`,
      };
    }

    return {
      title: 'Ready for your next trip?',
      body: 'Tell Trailie where you want to go, when, and what matters — and get a day-by-day itinerary built for you.',
      button: 'Plan with Trailie',
      href: '/plan-ai',
    };
  }, [featuredPark, sampleItinerary]);

  return (
    <div className="min-h-screen overflow-x-clip" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />

      <main className="min-w-0">
        <section className="py-6 sm:py-10">
          <div className="public-shell shell-read min-w-0">
            {sampleItinerary ? (
              <ReturnNavLink
                defaultHref="/itineraries"
                defaultLabel="All sample itineraries"
                className="mb-4 inline-flex max-w-full items-center gap-2 text-[0.9375rem] font-medium text-[var(--text-tertiary)] hover:text-[var(--text-primary)] sm:mb-5"
              />
            ) : null}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
              <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-4">
                <div
                  className="h-11 w-11 shrink-0 overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--bg-tertiary)' }}
                >
                  <img
                    src={SHARED_TRAVELER_AVATAR}
                    alt=""
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
                    Shared plan
                  </p>
                  <h1
                    className="tv-h1 tv-h1--text mt-1 break-words"
                  >
                    {tripTitle}
                  </h1>
                  <p className="mt-3 text-base leading-relaxed break-words" style={{ color: 'var(--text-secondary)' }}>
                    {metaLine}
                  </p>
                  {scheduleLine ? (
                    <p className="mt-1 text-base break-words" style={{ color: 'var(--text-secondary)' }}>
                      {scheduleLine}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="w-full shrink-0 sm:w-auto sm:pt-1">
                <ShareButtons
                  url={shareUrl}
                  title={tripTitle}
                  description={
                    sampleItinerary?.excerpt ||
                    `A ${trip.parkName || 'national park'} trip plan created with Trailie on TrailVerse.`
                  }
                  type="itinerary"
                  showPrint={canExportPdf}
                  trip={canExportPdf ? tripForShare : null}
                />
              </div>
            </div>
          </div>
        </section>

        <div className="public-shell shell-read min-w-0 pb-16 pt-2">
          {!hasSharedContent ? (
            <section
              className="tv-panel mb-10"
              data-testid="shared-trip-empty"
            >
              <h2 className="tv-h3">
                No itinerary in this plan yet
              </h2>
              <p className="mt-2 max-w-[44rem] text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                This plan was shared before Trailie finished a day-by-day itinerary. Ask whoever sent it
                to share it again once the itinerary is ready — or start your own below.
              </p>
            </section>
          ) : null}

          {days.length > 0 && !conversation?.length ? (
            <section className="mb-10">
              <SectionHeading>Day-by-day itinerary</SectionHeading>
              <div className="space-y-4">
                {days.map((day, index) => (
                  <SharedTripDayCard key={day.id || `day-${index}`} day={day} dayIndex={index} />
                ))}
              </div>
            </section>
          ) : null}

          {highlights.length > 0 ? (
            <section className="mb-10">
              <SectionHeading>Highlights</SectionHeading>
              <BulletList items={highlights} />
            </section>
          ) : null}

          {packingList.length > 0 ? (
            <section className="mb-10">
              <SectionHeading>Packing list</SectionHeading>
              <BulletList items={packingList} />
            </section>
          ) : null}

          {permits.length > 0 ? (
            <section className="mb-10">
              <SectionHeading>Permits & reservations</SectionHeading>
              <BulletList items={permits} />
            </section>
          ) : null}

          <EstimatedCostCard estimatedCost={plan.estimatedCost} />

          {conversation?.length > 0 ? (
            <section className="mb-10">
              <SharedConversation
                conversation={conversation}
                canonicalPlan={plan}
              />
            </section>
          ) : null}

          <TrailiePlanCtaCard
            title={planCta.title}
            body={planCta.body}
            buttonLabel={planCta.button}
            href={planCta.href}
            secondaryHref="/explore"
            secondaryLabel="Browse all parks"
            secondaryIcon={Compass}
            extraAction={hasSharedContent ? <ContinueSharedTripButton shareId={shareId} /> : null}
          />
        </div>
      </main>

      <Footer />
    </div>
  );
}

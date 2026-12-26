'use client';

import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import NewsletterWidget from '@/components/blog/NewsletterWidget';
import { SUPPORT_EMAIL } from '@/lib/publicEmails';

export default function NewsletterSignupSlot() {
  const searchParams = useSearchParams();
  const subscribed = searchParams.get('subscribed') === 'true';
  const unsubscribed = searchParams.get('unsubscribed') === 'true';
  const subscribeError = searchParams.get('subscribe_error');
  const unsubscribeError = searchParams.get('unsubscribe_error');

  if (subscribed) {
    return (
      <div role="status" aria-live="polite">
        <h2 className="tv-h3">You&apos;re in.</h2>
        <p className="info-small mt-1">
          Welcome to Where Next? Your subscription is confirmed. We’ll send you the newsletter when it launches.
        </p>
        <Link href="/explore" className="tv-more mt-2">Keep exploring TrailVerse →</Link>
      </div>
    );
  }

  return (
    <div>
      {unsubscribed ? (
        <p className="info-small mb-4" role="status">
          You&apos;ve been unsubscribed from Where Next?.
        </p>
      ) : null}
      {unsubscribeError ? (
        <p className="info-small mb-4 !text-[var(--error)]" role="alert">We couldn’t complete your unsubscribe request. Try the link in your email again, or contact {SUPPORT_EMAIL}.</p>
      ) : null}
      {subscribeError ? (
        <p className="info-small mb-4 !text-[var(--error)]" role="alert">
          {subscribeError === 'expired'
            ? 'That confirmation link has expired. Submit your email again to get a new one.'
            : subscribeError === 'server' ? 'We couldn’t confirm your subscription. Try the link again shortly.' : 'That confirmation link is invalid. Submit your email again to get a new one.'}
        </p>
      ) : null}
      <NewsletterWidget source="newsletter-page" containerClassName="wn-news" hideIntro />
    </div>
  );
}

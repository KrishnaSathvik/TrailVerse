'use client';

import { useEffect } from 'react';
import Button from '@/components/common/Button';
import TrailieAvatar from './TrailieAvatar';
import { buildGuestLimitIntro, buildGuestLimitReset } from '@/lib/guestLimitMessage';
import { logGuestLimitReached } from '@/utils/analytics';

export default function GuestLimitCard({ plan, onSignIn, timeUntilReset }) {
  useEffect(() => {
    logGuestLimitReached();
  }, []);
  const hasTrip = Boolean(plan?.days?.length);
  const [title, description] = buildGuestLimitIntro({ hasTrip }).split('\n\n');

  return (
    <>
      <section aria-label="Guest message limit" className="tv-panel w-full">
        <div className="mb-3 flex items-center gap-2">
          <TrailieAvatar className="!h-7 !w-7" />
          <span className="text-sm font-medium">Trailie</span>
        </div>
        <p className="tv-h3">{title}</p>
        <p className="mt-1.5 text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{description}</p>
        <Button onClick={onSignIn} variant="success" size="sm" className="mt-3 w-full sm:w-auto">
          Sign in to continue
        </Button>
        <p className="mt-3 text-sm leading-5" style={{ color: 'var(--text-tertiary)' }}>
          {buildGuestLimitReset({ timeUntilReset })}
        </p>
      </section>
    </>
  );
}

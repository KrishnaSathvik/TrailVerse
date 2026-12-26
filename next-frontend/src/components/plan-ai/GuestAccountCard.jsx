'use client';

import { buildGuestLimitReset } from '@/lib/guestLimitMessage';

/**
 * Shown only after the guest allowance is spent. Copy depends on whether a
 * canonical trip actually exists — never on reply prose.
 */
export default function GuestAccountCard({ plan, onCreateAccount, onSignIn, timeUntilReset }) {
  const hasPlan = Boolean(plan?.days?.length);
  const reset = buildGuestLimitReset({ timeUntilReset });
  return (
    <section aria-labelledby="guest-continuation-title" className="tv-panel">
      <p className="text-[0.9375rem] text-[var(--text-tertiary)]">
        {hasPlan ? 'Your trip is ready' : 'Keep planning with Trailie'}
      </p>
      <h2 id="guest-continuation-title" className="tv-h3 mt-2 break-words">
        {hasPlan
          ? `${plan.parkName ? `${plan.parkName} · ` : ''}${plan.days.length} ${plan.days.length === 1 ? 'day' : 'days'}`
          : 'You’ve used your free messages'}
      </h2>
      <p className="mt-2 text-base leading-relaxed text-[var(--text-secondary)]">
        {hasPlan
          ? 'Create a free account or sign in to keep this conversation, open your itinerary and map, and continue planning.'
          : 'Create a free account to continue this conversation.'}
      </p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={onCreateAccount}
          className="tv-btn tv-btn--go">
          Create free account
        </button>
        <button type="button" onClick={onSignIn}
          className="tv-btn">
          Sign in
        </button>
      </div>
      {reset && <p className="mt-3 text-sm leading-5 text-[var(--text-tertiary)]">{reset}</p>}
    </section>
  );
}

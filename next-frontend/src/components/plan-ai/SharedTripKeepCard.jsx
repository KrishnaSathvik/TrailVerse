'use client';

/**
 * Shown to a guest who continued someone's shared trip. The copy lives in
 * this device's guest session until they sign in; signing in moves it to
 * their account through the normal guest -> account path.
 */
export default function SharedTripKeepCard({ onCreateAccount, onSignIn }) {
  return (
    <section
      aria-labelledby="shared-trip-keep-title"
      data-testid="shared-trip-keep-card"
      className="tv-panel mb-3 flex flex-col gap-3 !p-4 sm:flex-row sm:items-center sm:justify-between sm:!px-6"
    >
      <div className="min-w-0">
        <h2 id="shared-trip-keep-title" className="text-base font-medium text-[var(--text-primary)]">
          Sign in to keep this trip
        </h2>
        <p className="mt-0.5 text-sm leading-5 text-[var(--text-secondary)]">
          It’s saved on this device for now. Sign in and it moves to your account.
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <button
          type="button"
          onClick={onSignIn}
          className="tv-btn tv-btn--sm tv-btn--go"
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={onCreateAccount}
          className="tv-btn tv-btn--sm"
        >
          Create free account
        </button>
      </div>
    </section>
  );
}

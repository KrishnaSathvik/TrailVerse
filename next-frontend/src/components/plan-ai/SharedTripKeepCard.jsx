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
      className="mb-3 flex flex-col gap-3 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
      style={{ borderColor: 'transparent', backgroundColor: 'var(--surface)' }}
    >
      <div className="min-w-0">
        <h2 id="shared-trip-keep-title" className="text-sm font-semibold text-[var(--text-primary)]">
          Sign in to keep this trip
        </h2>
        <p className="mt-0.5 text-xs leading-5 text-[var(--text-secondary)]">
          It’s saved on this device for now. Sign in and it moves to your account.
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={onSignIn}
          className="inline-flex min-h-10 items-center justify-center rounded-full bg-[var(--accent-green)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-green)] focus-visible:ring-offset-2"
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={onCreateAccount}
          className="inline-flex min-h-10 items-center justify-center rounded-full border px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-green)] focus-visible:ring-offset-2"
          style={{ borderColor: 'var(--border)' }}
        >
          Create free account
        </button>
      </div>
    </section>
  );
}

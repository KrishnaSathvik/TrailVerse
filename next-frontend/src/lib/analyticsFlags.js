/**
 * Build-time analytics flags with no SDK import, so server components (the
 * privacy page) can read them without loading posthog-js.
 */

/** Session replay is off unless NEXT_PUBLIC_POSTHOG_REPLAY=on is set at build time. */
export function isReplayConfigured() {
  return process.env.NEXT_PUBLIC_POSTHOG_REPLAY === 'on';
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { isReplayConfigured } from '../analyticsFlags';

describe('isReplayConfigured', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is off by default', () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_REPLAY', '');
    expect(isReplayConfigured()).toBe(false);
  });

  it('is on only for the exact value "on"', () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_REPLAY', 'true');
    expect(isReplayConfigured()).toBe(false);
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_REPLAY', 'on');
    expect(isReplayConfigured()).toBe(true);
  });
});

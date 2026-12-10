import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const posthog = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  identify: vi.fn(),
  stopSessionRecording: vi.fn(),
  startSessionRecording: vi.fn(),
  register: vi.fn(),
}));
vi.mock('posthog-js', () => ({ default: posthog }));

async function loadClient() {
  vi.resetModules();
  return import('../posthogClient');
}

describe('posthogClient', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_DEBUG', 'true');
    window.localStorage.clear();
    Object.values(posthog).forEach((fn) => fn.mockClear());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('starts PostHog on the first capture so the landing pageview is not dropped', async () => {
    const { capturePostHog } = await loadClient();
    capturePostHog('$pageview', { page_category: 'home' });

    expect(posthog.init).toHaveBeenCalledTimes(1);
    expect(posthog.capture).toHaveBeenCalledWith('$pageview', { page_category: 'home' });
    expect(posthog.init.mock.invocationCallOrder[0]).toBeLessThan(
      posthog.capture.mock.invocationCallOrder[0]
    );
  });

  it('initializes once across early and later calls', async () => {
    const { capturePostHog, initPostHog, identifyPostHog } = await loadClient();
    capturePostHog('$pageview', {});
    initPostHog();
    identifyPostHog('user-1');

    expect(posthog.init).toHaveBeenCalledTimes(1);
    expect(posthog.identify).toHaveBeenCalledWith('user-1');
  });

  it('sends nothing without a key', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', '');
    const { capturePostHog } = await loadClient();
    capturePostHog('$pageview', {});

    expect(posthog.init).not.toHaveBeenCalled();
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it('sends nothing after the visitor opts out', async () => {
    window.localStorage.setItem('analytics_opt_out', 'true');
    const { capturePostHog } = await loadClient();
    capturePostHog('$pageview', {});

    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it('registers the URL scrubber with PostHog', async () => {
    const { capturePostHog, scrubEvent } = await loadClient();
    capturePostHog('$pageview', {});

    expect(posthog.init.mock.calls[0][1].before_send).toBe(scrubEvent);
  });
});

describe('scrubEvent', () => {
  it('strips query strings and hashes from automatic URL properties', async () => {
    const { scrubEvent } = await loadClient();
    const event = scrubEvent({
      properties: {
        $current_url: 'https://www.nationalparksexplorerusa.com/explore?q=yellowstone#top',
        $pathname: '/explore',
        $referrer: 'https://www.google.com/search?q=private+words',
      },
    });

    expect(event.properties.$current_url).toBe('https://www.nationalparksexplorerusa.com/explore');
    expect(event.properties.$referrer).toBe('https://www.google.com/search');
    expect(JSON.stringify(event)).not.toMatch(/yellowstone|private/);
  });

  it('redacts auth tokens and private share ids in paths', async () => {
    const { scrubEvent } = await loadClient();
    const event = scrubEvent({
      properties: {
        $current_url: 'https://www.nationalparksexplorerusa.com/reset-password/abc123secret',
        $pathname: '/verify-email/tok456',
      },
      $set_once: { $initial_current_url: 'https://www.nationalparksexplorerusa.com/plan-ai/shared/share789' },
    });

    expect(event.properties.$current_url).toBe('https://www.nationalparksexplorerusa.com/reset-password/[redacted]');
    expect(event.properties.$pathname).toBe('/verify-email/[redacted]');
    expect(event.$set_once.$initial_current_url).toBe('https://www.nationalparksexplorerusa.com/plan-ai/shared/[redacted]');
  });

  it('keeps PostHog sentinels and park URLs intact', async () => {
    const { scrubEvent } = await loadClient();
    const event = scrubEvent({
      properties: {
        $referrer: '$direct',
        $current_url: 'https://www.nationalparksexplorerusa.com/parks/chiricahua-national-park',
      },
    });

    expect(event.properties.$referrer).toBe('$direct');
    expect(event.properties.$current_url).toBe('https://www.nationalparksexplorerusa.com/parks/chiricahua-national-park');
  });
});

describe('init options (tracking v2)', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_DEBUG', 'true');
    window.localStorage.clear();
    window.history.pushState({}, '', '/');
    Object.values(posthog).forEach((fn) => fn.mockClear());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.pushState({}, '', '/');
  });

  it('turns on page leaves and selective autocapture, keeps replay off at init', async () => {
    const { initPostHog } = await loadClient();
    initPostHog();
    const options = posthog.init.mock.calls[0][1];

    expect(options.capture_pageleave).toBe(true);
    expect(options.capture_pageview).toBe(false);
    expect(options.autocapture.dom_event_allowlist).toEqual(['click', 'submit']);
    expect(options.autocapture.element_allowlist).toEqual(['a', 'button', 'form']);
    expect(options.autocapture.capture_value_css_selector_allowlist).toEqual([]);
    expect(options.autocapture.element_attribute_ignorelist).toEqual(expect.arrayContaining(['href', 'value']));
    expect(options.autocapture.css_selector_ignorelist).toEqual(expect.arrayContaining(['.ph-no-autocapture', '[data-ph-mask]']));
    expect(options.autocapture.url_ignorelist.some((re) => re.test('/login'))).toBe(true);
    expect(options.autocapture.url_ignorelist.some((re) => re.test('/plan-ai/shared/abc'))).toBe(true);
    expect(options.autocapture.url_ignorelist.some((re) => re.test('/parks/yell'))).toBe(false);
    expect(options.capture_exceptions).toEqual(expect.objectContaining({ capture_unhandled_errors: true, capture_console_errors: false }));
    expect(options.disable_session_recording).toBe(true);
    expect(options.session_recording.maskAllInputs).toBe(true);
    expect(options.session_recording.recordHeaders).toBe(false);
    expect(options.session_recording.recordBody).toBe(false);
  });

  it('does not start replay when the build flag is off', async () => {
    const { initPostHog, syncSessionReplay } = await loadClient();
    initPostHog();
    syncSessionReplay('/parks/yell');
    expect(posthog.startSessionRecording).not.toHaveBeenCalled();
  });

  it('with the flag on, records public pages and stops on account and shared pages', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_REPLAY', 'on');
    const { initPostHog, syncSessionReplay } = await loadClient();
    initPostHog();
    posthog.startSessionRecording.mockClear();
    posthog.stopSessionRecording.mockClear();

    syncSessionReplay('/parks/yell');
    expect(posthog.startSessionRecording).toHaveBeenCalledTimes(1);

    for (const path of ['/login', '/signup', '/profile', '/reset-password/x', '/plan-ai/shared/x', '/chat-history', '/admin/blog']) {
      posthog.stopSessionRecording.mockClear();
      syncSessionReplay(path);
      expect(posthog.stopSessionRecording).toHaveBeenCalledTimes(1);
    }
  });

  it('with the flag on, an opted-out or Do Not Track browser is never recorded', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_REPLAY', 'on');
    const { initPostHog, syncSessionReplay } = await loadClient();
    initPostHog();
    posthog.startSessionRecording.mockClear();

    window.localStorage.setItem('analytics_opt_out', 'true');
    syncSessionReplay('/parks/yell');
    window.localStorage.clear();

    const dnt = Object.getOwnPropertyDescriptor(window.navigator, 'doNotTrack');
    Object.defineProperty(window.navigator, 'doNotTrack', { value: '1', configurable: true });
    syncSessionReplay('/parks/yell');
    if (dnt) Object.defineProperty(window.navigator, 'doNotTrack', dnt);
    else delete window.navigator.doNotTrack;

    expect(posthog.startSessionRecording).not.toHaveBeenCalled();
  });

  it('registers internal and automation flags as super properties', async () => {
    window.history.pushState({}, '', '/?tv_internal=1');
    const { initPostHog } = await loadClient();
    initPostHog();
    expect(posthog.register).toHaveBeenCalledWith({ internal_traffic: true, is_automation: false });
    expect(window.localStorage.getItem('analytics_internal')).toBe('true');
  });

  it('?tv_internal=0 clears the internal flag', async () => {
    window.localStorage.setItem('analytics_internal', 'true');
    window.history.pushState({}, '', '/?tv_internal=0');
    const { readInternalFlag } = await loadClient();
    expect(readInternalFlag()).toBe(false);
    expect(window.localStorage.getItem('analytics_internal')).toBeNull();
  });
});

describe('environment filtering', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('only the live site hosts count as production', async () => {
    const { isProductionHost } = await loadClient();
    expect(isProductionHost('www.nationalparksexplorerusa.com')).toBe(true);
    expect(isProductionHost('nationalparksexplorerusa.com')).toBe(true);
    expect(isProductionHost('localhost')).toBe(false);
    expect(isProductionHost('127.0.0.1')).toBe(false);
    expect(isProductionHost('trail-verse.vercel.app')).toBe(false);
    expect(isProductionHost('trail-verse-abc123-team.vercel.app')).toBe(false);
  });

  it('a production build served on localhost sends nothing', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_DEBUG', '');
    vi.stubEnv('NODE_ENV', 'production');
    const { trackingEnabled, capturePostHog } = await loadClient();
    posthog.init.mockClear();
    posthog.capture.mockClear();
    expect(trackingEnabled()).toBe(false);
    capturePostHog('$pageview', {});
    expect(posthog.init).not.toHaveBeenCalled();
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it('the host list can be overridden at build time', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_DEBUG', '');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_ALLOWED_HOSTS', `${window.location.hostname}, example.org`);
    const { trackingEnabled } = await loadClient();
    expect(trackingEnabled()).toBe(true);
  });

  it('development builds stay off without the debug flag', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_DEBUG', '');
    vi.stubEnv('NODE_ENV', 'development');
    const { trackingEnabled } = await loadClient();
    expect(trackingEnabled()).toBe(false);
  });
});

describe('privacy scrubbing (tracking v2)', () => {
  it('redacts emails, tokens and URL queries from exception messages and frames', async () => {
    const { scrubEvent } = await loadClient();
    const event = scrubEvent({
      event: '$exception',
      properties: {
        $exception_list: [{
          type: 'Error',
          value: 'Failed for jane.doe@example.com at https://www.nationalparksexplorerusa.com/reset-password/tok?x=1 with abcdefghijklmnopqrstuvwxyz0123456789ABCD',
          stacktrace: { frames: [{ filename: 'https://www.nationalparksexplorerusa.com/_next/app.js?v=secret', lineno: 3 }] },
        }],
        $exception_message: 'jane.doe@example.com broke it',
      },
    });

    const text = JSON.stringify(event);
    expect(text).not.toMatch(/jane\.doe|example\.com|abcdefghijklmnopqrstuvwxyz|tok\?|secret/);
    expect(event.properties.$exception_list[0].value).toMatch(/\[email\]/);
    expect(event.properties.$exception_list[0].stacktrace.frames[0]).toEqual(expect.objectContaining({
      filename: 'https://www.nationalparksexplorerusa.com/_next/app.js', lineno: 3,
    }));
  });

  it('removes clicked-element text from autocapture on Trailie pages', async () => {
    const { scrubEvent } = await loadClient();
    const event = scrubEvent({
      event: '$autocapture',
      properties: {
        $pathname: '/plan-ai/abc123',
        $el_text: 'Open my Zion trip with Mom',
        $elements_chain: 'button.chip:nth-child="1"text="Open my Zion trip with Mom"attr__class="chip";div',
        $elements: [{ tag_name: 'button', $el_text: 'Open my Zion trip with Mom', text: 'Open my Zion trip with Mom' }],
      },
    });
    expect(JSON.stringify(event)).not.toContain('Zion trip with Mom');
    expect(event.properties.$elements_chain).toContain('button.chip');
  });

  it('removes aria-labels and other content attributes on Trailie pages, keeping structure', async () => {
    const { scrubEvent } = await loadClient();
    const event = scrubEvent({
      event: '$autocapture',
      properties: {
        $pathname: '/plan-ai/abc123/plan',
        $elements_chain: 'button.min-h-10:attr__aria-label="Open the map for Zion with Mom"attr__class="min-h-10"attr__title="Zion with Mom"attr__data-trip="Zion with Mom"href="/plan-ai/abc/map"nth-child="3"nth-of-type="1"text="Open map";div.workspace:attr__id="workspace"nth-child="1"',
        $elements: [{
          tag_name: 'button',
          attr__class: 'min-h-10',
          'attr__aria-label': 'Open the map for Zion with Mom',
          attr__title: 'Zion with Mom',
          $el_text: 'Open map',
          nth_child: 3,
        }],
      },
    });
    expect(JSON.stringify(event)).not.toMatch(/Zion with Mom|Open map|\/plan-ai\/abc\/map/);
    expect(event.properties.$elements_chain).toContain('attr__class="min-h-10"');
    expect(event.properties.$elements_chain).toContain('attr__id="workspace"');
    expect(event.properties.$elements_chain).toContain('nth-child="3"');
    expect(event.properties.$elements[0]).toEqual({ tag_name: 'button', attr__class: 'min-h-10', nth_child: 3 });
  });

  it('keeps button text on public pages but redacts emails', async () => {
    const { scrubEvent } = await loadClient();
    const event = scrubEvent({
      event: '$autocapture',
      properties: { $pathname: '/parks/yell', $el_text: 'Email jane.doe@example.com' },
    });
    expect(event.properties.$el_text).toBe('Email [email]');
  });

  it('replay text masking hides every character on Trailie pages only', async () => {
    const { maskReplayText } = await loadClient();
    window.history.pushState({}, '', '/plan-ai');
    expect(maskReplayText('Zion with Mom')).toBe('**** **** ***');
    window.history.pushState({}, '', '/parks/zion');
    expect(maskReplayText('Zion National Park')).toBe('Zion National Park');
    window.history.pushState({}, '', '/');
  });

  it('replay network entries keep timing but lose queries, headers and bodies', async () => {
    const { maskReplayNetworkRequest } = await loadClient();
    const masked = maskReplayNetworkRequest({
      name: 'https://api.example.com/ai/chat?token=abc',
      requestHeaders: { authorization: 'Bearer x' },
      responseHeaders: { 'set-cookie': 'y' },
      requestBody: '{"message":"hi"}',
      responseBody: '{"reply":"hello"}',
      duration: 120,
    });
    expect(masked).toEqual(expect.objectContaining({ name: 'https://api.example.com/ai/chat', duration: 120 }));
    expect(masked.requestHeaders).toBeUndefined();
    expect(masked.responseHeaders).toBeUndefined();
    expect(masked.requestBody).toBeUndefined();
    expect(masked.responseBody).toBeUndefined();
  });
});

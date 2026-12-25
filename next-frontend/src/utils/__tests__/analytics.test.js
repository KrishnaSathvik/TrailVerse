import { beforeEach, describe, expect, it, vi } from 'vitest';

const capture = vi.fn();
const identify = vi.fn();
const reset = vi.fn();
const optOut = vi.fn();
const optIn = vi.fn();

vi.mock('@/lib/posthogClient', () => ({
  initPostHog: vi.fn(),
  capturePostHog: (...args) => capture(...args),
  identifyPostHog: (...args) => identify(...args),
  resetPostHog: (...args) => reset(...args),
  optOutPostHog: (...args) => optOut(...args),
  optInPostHog: (...args) => optIn(...args),
  syncSessionReplay: vi.fn(),
}));

import {
  captureParkSelected,
  captureSearch,
  logBlogLinkClick,
  logBlogRead,
  logBlogView,
  logParkEngagement,
  logParkView,
  logTrailieChatVisible,
  syncReplayForPage,
  isAnalyticsAllowed,
  logAIChat,
  logAIFeedback,
  logPageView,
  logShare,
  logTrailieFirstMessage,
  logTrailieMessageSubmitted,
  logTrailieResponseOutcome,
  logTrailieViewed,
  logTripSaved,
  logTripShareCreated,
  logUserVerified,
  identifyRestoredSession,
  resetAnalyticsIdentity,
  logSearch,
  logUserLogin,
  logUserLogout,
  optOutAnalytics,
  pageCategory,
  trackPageView,
} from '../analytics';

describe('analytics', () => {
  beforeEach(() => {
    capture.mockClear();
    identify.mockClear();
    reset.mockClear();
    window.localStorage.clear();
    window.gtag = vi.fn();
    window.history.pushState({}, '', '/explore?q=yellowstone');
  });

  it('sends one GA pageview and one PostHog $pageview without the query string', () => {
    logPageView();
    expect(window.gtag).toHaveBeenCalledTimes(1);
    expect(window.gtag).toHaveBeenCalledWith('event', 'page_view', expect.objectContaining({
      page_path: '/explore',
      page_location: expect.stringMatching(/\/explore$/),
    }));
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith('$pageview', expect.objectContaining({
      page_category: 'explore',
      signed_in: false,
    }));
    const payload = JSON.stringify(capture.mock.calls);
    expect(payload).not.toContain('yellowstone');
  });

  it('does not send a second pageview for the same explicit path helper beyond one call', () => {
    trackPageView('/parks/yellowstone-national-park?tab=alerts');
    expect(window.gtag).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith('$pageview', expect.objectContaining({
      page_category: 'park',
      content_key: 'yellowstone-national-park',
    }));
  });

  it('classifies the main site sections', () => {
    expect(pageCategory('/')).toBe('home');
    expect(pageCategory('/map')).toBe('map');
    expect(pageCategory('/plan-ai/abc')).toBe('trailie');
    expect(pageCategory('/blog/best-hikes')).toBe('blog');
    expect(pageCategory('/trailie-demo')).toBe('demo');
    expect(pageCategory('/itineraries/zion-weekend')).toBe('itineraries');
    expect(pageCategory('/discover/activity/hiking')).toBe('discover');
    expect(pageCategory('/compare')).toBe('compare');
    expect(pageCategory('/events')).toBe('events');
    expect(pageCategory('/where-next')).toBe('where_next');
    expect(pageCategory('/privacy')).toBe('info');
  });

  it('records search outcome without the query text', () => {
    logSearch('hidden canyon query', 4, 'parks');
    captureSearch({ surface: 'map', resultCount: 2, hasQuery: true });
    expect(capture).toHaveBeenNthCalledWith(1, 'search_performed', {
      surface: 'explore',
      result_count: 4,
      has_query: true,
    });
    expect(JSON.stringify(capture.mock.calls)).not.toContain('hidden canyon');
  });

  it('the legacy chat helper sends nothing (outcomes come only from logTrailieResponseOutcome)', () => {
    logAIChat('Meet me at the secret trailhead', 1200, true, { hasItinerary: true });
    expect(capture).not.toHaveBeenCalled();
  });

  it('identifies only the user id and resets on logout', () => {
    logUserLogin('507f1f77bcf86cd799439011');
    expect(identify).toHaveBeenCalledWith('507f1f77bcf86cd799439011');
    logUserLogout();
    expect(reset).toHaveBeenCalled();
  });

  it('opt-out blocks GA and PostHog', () => {
    optOutAnalytics();
    expect(isAnalyticsAllowed()).toBe(false);
    logPageView();
    logAIChat('hello', 10, false);
    expect(window.gtag).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
    expect(optOut).toHaveBeenCalled();
  });

  describe('Trailie funnel events', () => {
    it('trailie_viewed carries entry and park code, never the chat_started name', () => {
      logTrailieViewed({ entry: 'park_cta', parkCode: 'yell' });
      expect(capture).toHaveBeenCalledWith('trailie_viewed', { entry: 'park_cta', park_code: 'yell', signed_in: false });
      expect(capture.mock.calls.map((c) => c[0])).not.toContain('trailie_chat_started');
    });

    it('first message and submit share a turn id and never include text', () => {
      logTrailieMessageSubmitted({ messageLength: 12, turnIndex: 1, turnId: 'gtt_abc', input: 'composer' });
      logTrailieFirstMessage({ entry: 'direct', parkCode: null, turnId: 'gtt_abc', input: 'composer' });
      expect(capture).toHaveBeenCalledWith('trailie_message_submitted', expect.objectContaining({ turn_id: 'gtt_abc', turn_index: 1, input: 'composer' }));
      expect(capture).toHaveBeenCalledWith('trailie_first_message', { entry: 'direct', turn_id: 'gtt_abc', input: 'composer', signed_in: false });
    });

    it('records each supported outcome and drops unknown ones', () => {
      for (const outcome of ['success', 'retryable_failure', 'failed', 'connection_lost', 'aborted', 'guest_limit', 'unavailable']) {
        logTrailieResponseOutcome({ turnId: 't', outcome, durationMs: 1500.4, hasItinerary: outcome === 'success' });
      }
      logTrailieResponseOutcome({ turnId: 't', outcome: 'made_up' });
      expect(capture).toHaveBeenCalledTimes(7);
      expect(capture).toHaveBeenCalledWith('trailie_response_completed', { outcome: 'success', turn_id: 't', duration_ms: 1500, has_itinerary: true, signed_in: false });
    });

    it('omits an implausible duration instead of sending it', () => {
      logTrailieResponseOutcome({ turnId: 't', outcome: 'failed', durationMs: -5 });
      expect(capture.mock.calls[0][1]).not.toHaveProperty('duration_ms');
    });

    it('trip_saved reports only whether it was the first save', () => {
      logTripSaved({ firstSave: true });
      expect(capture).toHaveBeenCalledWith('trip_saved', { first_save: true, signed_in: false });
    });
  });

  describe('share and feedback', () => {
    it('content_shared sends the action and type, never the title or URL', () => {
      logShare('Twitter', 'My secret Zion route https://x.test/p', 'itinerary');
      logShare('copy_link', 'whatever', 'park');
      logShare('something-new', 'x', 'park');
      expect(capture).toHaveBeenNthCalledWith(1, 'content_shared', { action: 'twitter', content_type: 'itinerary', signed_in: false });
      expect(capture).toHaveBeenNthCalledWith(3, 'content_shared', expect.objectContaining({ action: 'other' }));
      expect(JSON.stringify(capture.mock.calls)).not.toContain('secret');
    });

    it('trip share and feedback events', () => {
      logTripShareCreated('copy_link');
      logAIFeedback('down');
      logAIFeedback('maybe');
      expect(capture).toHaveBeenCalledWith('trip_share_created', { action: 'copy_link', signed_in: false });
      expect(capture).toHaveBeenCalledWith('trailie_feedback', { rating: 'down', signed_in: false });
      expect(capture).toHaveBeenCalledTimes(2);
    });
  });

  describe('identity', () => {
    it('identifies on verification and session restore; resets on expiry', () => {
      logUserVerified('u1');
      expect(capture).toHaveBeenCalledWith('email_verified', { signed_in: true });
      expect(identify).toHaveBeenCalledWith('u1');
      identifyRestoredSession('u2');
      expect(identify).toHaveBeenCalledWith('u2');
      expect(capture).toHaveBeenCalledTimes(1);
      resetAnalyticsIdentity();
      expect(reset).toHaveBeenCalled();
    });
  });

  describe('tracking v2 events', () => {
    it('a park page load is park_viewed, not park_selected', () => {
      logParkView('YELL', 'Yellowstone National Park', 'direct', { searchTerm: 'secret words' });
      expect(capture).toHaveBeenCalledTimes(1);
      expect(capture).toHaveBeenCalledWith('park_viewed', { park_code: 'yell', source: 'direct' });
      expect(JSON.stringify(capture.mock.calls)).not.toMatch(/park_selected|secret words|Yellowstone National Park/);
    });

    it('park_selected stays for intentional choices', () => {
      captureParkSelected('ZION', 'map');
      expect(capture).toHaveBeenCalledWith('park_selected', { park_code: 'zion', source: 'map' });
    });

    it('favourite add and remove send park_favorited without the park name', () => {
      logParkEngagement({ action: 'favorite_add', parkCode: 'GRCA', parkName: 'Grand Canyon' });
      logParkEngagement({ action: 'favorite_remove', parkCode: 'grca', parkName: 'Grand Canyon' });
      logParkEngagement({ action: 'tab_view', parkCode: 'grca' });
      expect(capture.mock.calls).toEqual([
        ['park_favorited', { park_code: 'grca', action: 'added', signed_in: false }],
        ['park_favorited', { park_code: 'grca', action: 'removed', signed_in: false }],
      ]);
    });

    it('opening a post sends no extra event; the halfway read sends blog_viewed', () => {
      logBlogView('A title', 'id123', 'park-guides');
      expect(capture).not.toHaveBeenCalled();
      logBlogRead({ slug: 'joshua-tree-national-park-itinerary', category: 'park-guides' });
      expect(capture).toHaveBeenCalledWith('blog_viewed', { slug: 'joshua-tree-national-park-itinerary', content_type: 'park-guides' });
    });

    it('blog link clicks are split into park and CTA events', () => {
      logBlogLinkClick({ slug: 'geminids', kind: 'park', destination: '/parks/jotr' });
      logBlogLinkClick({ slug: 'geminids', kind: 'cta', destination: '/plan-ai' });
      logBlogLinkClick({ slug: 'geminids', kind: 'cta', destination: '/plan-ai', placement: 'intro' });
      logBlogLinkClick({ slug: 'geminids', kind: 'external', destination: '/x' });
      expect(capture.mock.calls).toEqual([
        ['blog_park_clicked', { slug: 'geminids', destination: '/parks/jotr' }],
        ['blog_cta_clicked', { slug: 'geminids', destination: '/plan-ai' }],
        ['blog_cta_clicked', { slug: 'geminids', destination: '/plan-ai', placement: 'intro' }],
      ]);
    });

    it('trailie_chat_visible carries entry and park code only', () => {
      logTrailieChatVisible({ entry: 'park_cta', parkCode: 'yose' });
      expect(capture).toHaveBeenCalledWith('trailie_chat_visible', { entry: 'park_cta', park_code: 'yose', signed_in: false });
    });

    it('response outcome sends real millisecond durations and drops invalid ones', () => {
      logTrailieResponseOutcome({ turnId: 't1', outcome: 'success', durationMs: 8123.4, firstResponseMs: 1500.2 });
      expect(capture).toHaveBeenLastCalledWith('trailie_response_completed', expect.objectContaining({
        duration_ms: 8123, first_response_ms: 1500,
      }));
      logTrailieResponseOutcome({ turnId: 't2', outcome: 'failed', durationMs: -1, firstResponseMs: null });
      const last = capture.mock.calls.at(-1)[1];
      expect(last).not.toHaveProperty('duration_ms');
      expect(last).not.toHaveProperty('first_response_ms');
    });

    it('opt-out blocks every new event', () => {
      optOutAnalytics();
      logParkView('yell');
      logParkEngagement({ action: 'favorite_add', parkCode: 'yell' });
      logBlogRead({ slug: 'x' });
      logBlogLinkClick({ slug: 'x', kind: 'park', destination: '/parks/yell' });
      logTrailieChatVisible({});
      expect(capture).not.toHaveBeenCalled();
    });

    it('syncReplayForPage is safe to call on every navigation', () => {
      expect(() => syncReplayForPage('/parks/yell')).not.toThrow();
    });
  });
});

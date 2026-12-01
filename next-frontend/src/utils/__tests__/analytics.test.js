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
}));

import {
  captureSearch,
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

  it('records Trailie outcome without message text and identifies only the user id', () => {
    logAIChat('Meet me at the secret trailhead', 1200, true, { hasItinerary: true });
    expect(capture).toHaveBeenCalledWith('trailie_response_completed', expect.objectContaining({
      outcome: 'success',
      message_length: 'Meet me at the secret trailhead'.length,
      has_itinerary: true,
      duration_ms: 1200,
    }));
    expect(JSON.stringify(capture.mock.calls)).not.toContain('secret trailhead');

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
});

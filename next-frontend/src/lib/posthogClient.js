import posthog from 'posthog-js';
import { isReplayConfigured } from './analyticsFlags';

export { isReplayConfigured };

let started = false;

export function isPostHogStarted() {
  return started;
}

// Path segments after these prefixes are secrets (auth tokens, private share links).
const SECRET_PATH_PREFIXES = ['/reset-password/', '/verify-email/', '/plan-ai/shared/'];

/** Drop query strings, hashes, and secret path segments from a URL or path. */
export function scrubUrl(value) {
  // PostHog sentinels such as "$direct" (no referrer) are not URLs.
  if (typeof value !== 'string' || !value || value.startsWith('$')) return value;
  let url;
  try {
    url = new URL(value, 'https://placeholder.invalid');
  } catch {
    return undefined;
  }
  let path = url.pathname;
  for (const prefix of SECRET_PATH_PREFIXES) {
    if (path.startsWith(prefix) && path.length > prefix.length) {
      path = `${prefix}[redacted]`;
      break;
    }
  }
  const isAbsolute = /^[a-z][a-z\d+.-]*:/i.test(value);
  return isAbsolute ? `${url.origin}${path}` : path;
}

const URL_PROPERTIES = ['$current_url', '$pathname', '$referrer', '$initial_current_url', '$initial_pathname', '$initial_referrer'];

/** posthog-js adds full URLs to every event; keep them free of queries and tokens. */
export function scrubEvent(event) {
  if (!event) return event;
  for (const bag of [event.properties, event.$set, event.$set_once]) {
    if (!bag) continue;
    for (const key of URL_PROPERTIES) {
      if (key in bag) bag[key] = scrubUrl(bag[key]);
    }
  }
  if (event.properties && event.event === '$autocapture') {
    scrubAutocapture(event.properties);
  }
  if (event.properties && event.event === '$exception') {
    event.properties.$exception_list = scrubExceptionList(event.properties.$exception_list);
    for (const key of ['$exception_message', '$exception_values']) {
      const value = event.properties[key];
      if (typeof value === 'string') event.properties[key] = redactText(value);
      if (Array.isArray(value)) event.properties[key] = value.map(redactText);
    }
  }
  return event;
}

// Only the live site sends analytics: localhost, 127.0.0.1 and Vercel preview
// URLs (*.vercel.app) stay out of production data. NEXT_PUBLIC_POSTHOG_DEBUG
// still forces tracking on for local debugging.
const DEFAULT_PRODUCTION_HOSTS = ['www.nationalparksexplorerusa.com', 'nationalparksexplorerusa.com'];

export function productionHosts() {
  const configured = (process.env.NEXT_PUBLIC_POSTHOG_ALLOWED_HOSTS || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  return configured.length ? configured : DEFAULT_PRODUCTION_HOSTS;
}

export function isProductionHost(hostname) {
  if (typeof hostname !== 'string' || !hostname) return false;
  return productionHosts().includes(hostname.toLowerCase());
}

export function trackingEnabled() {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key) return false;
  if (process.env.NEXT_PUBLIC_POSTHOG_DEBUG === 'true') return true;
  if (process.env.NODE_ENV !== 'production') return false;
  if (typeof window === 'undefined') return false;
  return isProductionHost(window.location?.hostname);
}

// ---------------------------------------------------------------------------
// Internal traffic: visit any page with ?tv_internal=1 once on your own
// browsers to tag their events (internal_traffic = true); ?tv_internal=0 clears
// it. The query string itself is scrubbed from every captured URL.
const INTERNAL_KEY = 'analytics_internal';

export function readInternalFlag() {
  if (typeof window === 'undefined') return false;
  try {
    const param = new URLSearchParams(window.location.search).get('tv_internal');
    if (param === '1') window.localStorage.setItem(INTERNAL_KEY, 'true');
    if (param === '0') window.localStorage.removeItem(INTERNAL_KEY);
    return window.localStorage.getItem(INTERNAL_KEY) === 'true';
  } catch {
    return false;
  }
}

/** Super properties that let PostHog filter internal and automated traffic. */
export function trafficProperties() {
  const automation = typeof navigator !== 'undefined' && navigator.webdriver === true;
  return { internal_traffic: readInternalFlag(), is_automation: automation };
}

// ---------------------------------------------------------------------------
// Errors: exceptions are captured automatically, scrubbed before sending.
const EMAIL_RE = /[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi;
const TOKEN_RE = /\b[A-Za-z0-9_-]{32,}\b/g;
const URL_IN_TEXT_RE = /https?:\/\/[^\s"'<>]+/gi;

/** Remove emails, long tokens and URL queries from free text (error messages). */
export function redactText(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(URL_IN_TEXT_RE, (url) => scrubUrl(url) || '[url]')
    .replace(EMAIL_RE, '[email]')
    .replace(TOKEN_RE, '[token]')
    .slice(0, 500);
}

function scrubExceptionList(list) {
  if (!Array.isArray(list)) return list;
  return list.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const next = { ...entry, value: redactText(entry.value) };
    const frames = entry.stacktrace?.frames;
    if (Array.isArray(frames)) {
      next.stacktrace = {
        ...entry.stacktrace,
        frames: frames.map((frame) => ({
          ...frame,
          filename: scrubUrl(frame?.filename),
          abs_path: scrubUrl(frame?.abs_path),
        })),
      };
    }
    return next;
  });
}

// In $elements_chain, every content-bearing value: element text, href and any
// attribute except class and id (aria-label, title, alt, data-*, ...).
const ELEMENT_CONTENT_RE = /(?<=^|\W)(?:text|href|attr__(?!class=|id=)[\w-]+)="(?:[^"\\]|\\.)*"/g;
// Keys kept on each $elements entry on Trailie pages: structure only.
const STRUCTURAL_ELEMENT_KEYS = new Set(['tag_name', 'classes', 'attr__class', 'attr_id', 'attr__id', 'nth_child', 'nth_of_type', 'order']);

/**
 * Autocapture on Trailie pages can quote trip content (button text, or an
 * aria-label such as "Open the map for <trip title>"), so only the element
 * structure (tag, classes, id, position) is kept there. Elsewhere text is kept
 * but redacted for emails and tokens.
 */
function scrubAutocapture(properties) {
  const masked = isReplayMaskedPath(scrubUrl(properties.$pathname));
  if (masked) {
    delete properties.$el_text;
    if (typeof properties.$elements_chain === 'string') {
      properties.$elements_chain = properties.$elements_chain.replace(ELEMENT_CONTENT_RE, '');
    }
    if (Array.isArray(properties.$elements)) {
      properties.$elements = properties.$elements.map((el) => {
        if (!el || typeof el !== 'object') return el;
        return Object.fromEntries(Object.entries(el).filter(([key]) => STRUCTURAL_ELEMENT_KEYS.has(key)));
      });
    }
    return;
  }
  if (typeof properties.$el_text === 'string') properties.$el_text = redactText(properties.$el_text);
}

// ---------------------------------------------------------------------------
// Autocapture: clicks and form submits on links and buttons only. No input
// values, no clicks inside Trailie conversations or account pages, and no
// href/value attributes (links can carry share ids).
export const AUTOCAPTURE_CONFIG = Object.freeze({
  dom_event_allowlist: ['click', 'submit'],
  element_allowlist: ['a', 'button', 'form'],
  css_selector_ignorelist: [
    '.ph-no-autocapture',
    '[data-ph-no-autocapture]',
    '.ph-no-capture',
    '.ph-mask',
    '[data-ph-mask]',
  ],
  element_attribute_ignorelist: ['href', 'value', 'placeholder', 'data-value'],
  capture_value_css_selector_allowlist: [],
  url_ignorelist: [
    /\/(login|signup|forgot-password|reset-password|verify-email|profile|unsubscribe|chat-history|admin)(\/|$)/,
    /\/plan-ai\/shared\//,
  ],
});

// ---------------------------------------------------------------------------
// Session replay: OFF unless NEXT_PUBLIC_POSTHOG_REPLAY=on is set at build
// time. The privacy page switches its wording on the same flag. Even when on,
// replay never records account pages, masks every input, masks all text on
// Trailie pages, and drops network headers, bodies and URL queries.
const REPLAY_BLOCKED_PREFIXES = [
  '/login', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/profile', '/unsubscribe',
  '/plan-ai/shared', '/chat-history', '/admin',
];
// Trailie conversations and trip plans: layout is recorded, every character of text is masked.
const REPLAY_MASKED_PREFIXES = ['/plan-ai'];

function pathStartsWith(pathname, prefixes) {
  if (typeof pathname !== 'string') return false;
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function isReplayBlockedPath(pathname) {
  return pathStartsWith(pathname, REPLAY_BLOCKED_PREFIXES);
}

export function isReplayMaskedPath(pathname) {
  return pathStartsWith(pathname, REPLAY_MASKED_PREFIXES);
}

function browserAsksNotToTrack() {
  if (typeof navigator === 'undefined') return false;
  return navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true;
}

/** Masks every text node on Trailie pages; other pages keep their (public) text. */
export function maskReplayText(text) {
  const pathname = typeof window !== 'undefined' ? window.location?.pathname : '';
  if (!isReplayMaskedPath(pathname)) return text;
  return typeof text === 'string' ? text.replace(/\S/g, '*') : text;
}

/** Network entries in replay keep timing only: URL without query, no headers or bodies. */
export function maskReplayNetworkRequest(request) {
  if (!request) return request;
  return {
    ...request,
    name: scrubUrl(request.name),
    requestHeaders: undefined,
    responseHeaders: undefined,
    requestBody: undefined,
    responseBody: undefined,
  };
}

export const SESSION_RECORDING_CONFIG = Object.freeze({
  maskAllInputs: true,
  maskTextSelector: '*',
  maskTextFn: maskReplayText,
  recordHeaders: false,
  recordBody: false,
  recordCrossOriginIframes: false,
  maskCapturedNetworkRequestFn: maskReplayNetworkRequest,
});

/** Called on every route change: start or stop replay for that page. */
export function syncSessionReplay(pathname) {
  if (!started || !isReplayConfigured()) return;
  try {
    const optedOut = window.localStorage.getItem('analytics_opt_out') === 'true';
    if (optedOut || browserAsksNotToTrack() || isReplayBlockedPath(pathname)) {
      posthog.stopSessionRecording?.();
    } else {
      posthog.startSessionRecording?.();
    }
  } catch {
    // Replay must never break navigation.
  }
}

export function initPostHog() {
  if (typeof window === 'undefined' || started) return;
  if (!trackingEnabled()) return;

  const optedOut = window.localStorage.getItem('analytics_opt_out') === 'true';
  try {
    posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com',
      person_profiles: 'identified_only',
      // Pageviews are sent by AnalyticsPageTracker (App Router navigations).
      capture_pageview: false,
      capture_pageleave: true,
      autocapture: AUTOCAPTURE_CONFIG,
      capture_exceptions: {
        capture_unhandled_errors: true,
        capture_unhandled_rejections: true,
        capture_console_errors: false,
      },
      // Replay only starts through syncSessionReplay when the build flag is on.
      disable_session_recording: true,
      session_recording: SESSION_RECORDING_CONFIG,
      opt_out_capturing_by_default: optedOut,
      advanced_disable_feature_flags: true,
      persistence: 'localStorage+cookie',
      before_send: scrubEvent,
    });
    posthog.stopSessionRecording?.();
    posthog.register?.(trafficProperties());
    started = true;
    syncSessionReplay(window.location.pathname);
  } catch {
    started = false;
  }
}

/**
 * Start on first use: the page tracker's effect runs before Providers' init
 * effect (child effects fire first), so the landing pageview arrives early.
 */
function ensureStarted() {
  if (!started) initPostHog();
  return started;
}

export function capturePostHog(eventName, properties) {
  if (typeof window === 'undefined' || !ensureStarted()) return;
  try {
    if (window.localStorage.getItem('analytics_opt_out') === 'true') return;
    posthog.capture(eventName, properties);
  } catch {
    // Analytics must never block navigation, chat, or auth.
  }
}

export function identifyPostHog(userId) {
  if (!userId || !ensureStarted()) return;
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem('analytics_opt_out') === 'true') return;
    posthog.identify(String(userId));
  } catch {
    // ignore
  }
}

export function resetPostHog() {
  if (!started) return;
  try {
    posthog.reset();
  } catch {
    // ignore
  }
}

export function optOutPostHog() {
  if (!started) return;
  try {
    posthog.opt_out_capturing();
  } catch {
    // ignore
  }
}

export function optInPostHog() {
  if (!started) return;
  try {
    posthog.opt_in_capturing();
  } catch {
    // ignore
  }
}

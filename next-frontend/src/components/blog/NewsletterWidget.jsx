'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { getApiBaseUrl } from '@/lib/apiBase';
import { logNewsletterSignup } from '@/utils/analytics';

function signupAttribution({ pagePath, parkCode }) {
  const fromWindow = typeof window === 'undefined'
    ? {}
    : {
      pagePath: window.location.pathname,
      utm_source: new URLSearchParams(window.location.search).get('utm_source') || undefined,
      utm_medium: new URLSearchParams(window.location.search).get('utm_medium') || undefined,
      utm_campaign: new URLSearchParams(window.location.search).get('utm_campaign') || undefined,
    };

  return {
    pagePath: pagePath || fromWindow.pagePath,
    parkCode: parkCode || undefined,
    utm_source: fromWindow.utm_source,
    utm_medium: fromWindow.utm_medium,
    utm_campaign: fromWindow.utm_campaign,
  };
}

function copyForSource(source) {
  if (source === 'newsletter-page') {
    return {
      title: 'Join the upcoming newsletter',
      body: 'Leave your email and confirm your subscription to hear from us when Where Next? launches.',
      cta: 'Join free →',
      loading: 'Joining…',
    };
  }

  return {
    title: 'Not sure where to go next?',
    body: 'Join our upcoming newsletter for timely destinations, useful travel updates, and trip ideas.',
    cta: 'Join Where Next? →',
    loading: 'Joining…',
  };
}

function analyticsProps({ source, sourceDetail, pagePath, parkCode }) {
  return {
    source,
    sourceDetail: sourceDetail || undefined,
    pagePath: pagePath || (typeof window !== 'undefined' ? window.location.pathname : undefined),
    parkCode: parkCode || undefined,
  };
}

export default function NewsletterWidget({
  source = 'blog-listing',
  sourceDetail = null,
  category = null,
  pagePath = null,
  parkCode = null,
  embedded = false,
  hideIntro = false,
  containerClassName = 'tv-panel article-news',
}) {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const viewFiredRef = useRef(false);
  const rootRef = useRef(null);
  const emailId = useId();
  const errorId = useId();
  const copy = copyForSource(source);
  const detail = sourceDetail || category || null;

  useEffect(() => {
    const el = rootRef.current;
    if (!el || viewFiredRef.current) return undefined;

    const props = analyticsProps({ source, sourceDetail: detail, pagePath, parkCode });
    const fire = () => {
      if (viewFiredRef.current) return;
      viewFiredRef.current = true;
      logNewsletterSignup('newsletter_signup_view', props);
    };

    if (typeof IntersectionObserver === 'undefined') {
      fire();
      return undefined;
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        fire();
        observer.disconnect();
      }
    }, { threshold: 0.4 });

    observer.observe(el);
    return () => observer.disconnect();
  }, [source, detail, pagePath, parkCode]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || status === 'loading') return;

    const props = analyticsProps({ source, sourceDetail: detail, pagePath, parkCode });
    logNewsletterSignup('newsletter_signup_submit', props);
    setStatus('loading');
    setMessage('');

    try {
      const res = await fetch(`${getApiBaseUrl()}/subscribers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          source,
          sourceDetail: detail || undefined,
          category: category || undefined,
          parkCode: parkCode || undefined,
          ...signupAttribution({ pagePath, parkCode }),
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (data.success) {
        logNewsletterSignup('newsletter_signup_success', props);
        setStatus('success');
        setMessage('We sent you a confirmation link. Click it to finish joining Where Next?.');
        setEmail('');
      } else {
        logNewsletterSignup('newsletter_signup_error', props);
        setStatus('error');
        setMessage(data.error || 'Something went wrong. Try again.');
      }
    } catch {
      logNewsletterSignup('newsletter_signup_error', props);
      setStatus('error');
      setMessage('Something went wrong. Try again.');
    }
  };

  const headingStyle = { color: 'var(--text-primary)' };
  const textStyle = { color: 'var(--text-secondary)' };

  if (status === 'success') {
    return (
      <div ref={rootRef} className={containerClassName}>
        <div role="status" aria-live="polite">
          <h3 className="tv-h3">Check your inbox</h3>
          <p className="mt-1" style={textStyle}>{message}</p>
        </div>
      </div>
    );
  }

  // A post already has its own headings, so its signup title stays a plain line.
  const Title = embedded ? 'p' : 'h2';

  return (
    <div ref={rootRef} className={containerClassName}>
      {!hideIntro && (
        <div className="article-news__intro">
          <Title className="tv-h3" style={headingStyle}>{copy.title}</Title>
          <p className="mt-2" style={textStyle}>{copy.body}</p>
        </div>
      )}
      <div className="min-w-0">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor={emailId} className="sr-only">Your email address</label>
          <input
            id={emailId}
            type="email"
            name="email"
            required
            autoComplete="email"
            inputMode="email"
            placeholder="Your email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={status === 'loading'}
            aria-invalid={status === 'error'}
            aria-describedby={status === 'error' ? errorId : undefined}
            className="article-email"
          />
          <button
            type="submit"
            disabled={status === 'loading'}
            aria-busy={status === 'loading'}
            className="tv-btn tv-btn--go whitespace-nowrap disabled:cursor-wait disabled:opacity-70"
          >
            {status === 'loading' ? copy.loading : copy.cta}
          </button>
        </form>
        <p className="mt-3 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
          Free. Confirm by email. Unsubscribe anytime.
        </p>
        {status === 'error' && message ? (
          <p id={errorId} role="alert" className="mt-2 text-[0.9375rem]" style={{ color: 'var(--error-red)' }}>
            {message}
          </p>
        ) : null}
      </div>
    </div>
  );
}

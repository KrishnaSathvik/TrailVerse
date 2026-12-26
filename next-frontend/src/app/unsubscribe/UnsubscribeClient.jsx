"use client";

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, BellOff, CheckCircle, Mail, XCircle } from '@components/icons';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import InfoPageHeader from '@/components/info/InfoPageHeader';
import { getApiBaseUrl } from '@/lib/apiBase';
import { logEvent } from '@/utils/analytics';

const UnsubscribeContent = () => {
  const searchParams = useSearchParams();

  // Get parameters from URL
  const emailParam = searchParams.get('email');
  const token = searchParams.get('token');

  const [manualEmail, setManualEmail] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('');
  const [preferences, setPreferences] = useState({
    blogNotifications: true
  });

  const email = emailParam || manualEmail;

  useEffect(() => {
    if (emailParam) {
      loadUserPreferences();
    } else {
      setLoading(false);
    }
  }, [emailParam]);

  const loadUserPreferences = async (emailOverride) => {
    const targetEmail = emailOverride || email;
    try {
      setLoading(true);
      const response = await fetch(`${getApiBaseUrl()}/email/preferences?email=${encodeURIComponent(targetEmail)}`);
      const data = await response.json();

      if (data.success) {
        if (data.data.emailNotifications) {
          setPreferences({
            blogNotifications: data.data.emailNotifications.blogNotifications !== false
          });
        }
      }
      // If API returns error, just show defaults — don't block the page
    } catch (error) {
      console.error('Error loading preferences:', error);
      // Show page with defaults instead of an error
    } finally {
      setLoading(false);
    }
  };

  const handleUnsubscribe = async (unsubscribeType = 'all') => {
    try {
      setSubmitting(true);
      setMessage('');

      const requestData = {
        email,
        type: unsubscribeType,
        token: token || undefined
      };

      const response = await fetch(`${getApiBaseUrl()}/email/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestData)
      });

      const data = await response.json();

      if (data.success) {
        logEvent('Email', 'unsubscribe_success', unsubscribeType);
        setMessage(data.message || 'Successfully unsubscribed from TrailVerse emails');
        setMessageType('success');
        if (unsubscribeType === 'all') {
          setPreferences({ blogNotifications: false });
        }
      } else {
        setMessage(data.error || 'Failed to unsubscribe');
        setMessageType('error');
      }
    } catch (error) {
      console.error('Error unsubscribing:', error);
      setMessage('Error processing unsubscribe request');
      setMessageType('error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdatePreferences = async () => {
    try {
      setSubmitting(true);
      setMessage('');

      const requestData = {
        email,
        preferences: { blogNotifications: preferences.blogNotifications }
      };

      const response = await fetch(`${getApiBaseUrl()}/email/preferences`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestData)
      });

      const data = await response.json();

      if (data.success) {
        setMessage('Email preferences updated successfully');
        setMessageType('success');
      } else {
        setMessage(data.error || 'Failed to update preferences');
        setMessageType('error');
      }
    } catch (error) {
      console.error('Error updating preferences:', error);
      setMessage('Error updating email preferences');
      setMessageType('error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResubscribe = async () => {
    try {
      setSubmitting(true);
      setMessage('');

      const response = await fetch(`${getApiBaseUrl()}/email/resubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });

      const data = await response.json();

      if (data.success) {
        setMessage('Successfully resubscribed to TrailVerse emails');
        setMessageType('success');
        setPreferences({ blogNotifications: true });
      } else {
        setMessage(data.error || 'Failed to resubscribe');
        setMessageType('error');
      }
    } catch (error) {
      console.error('Error resubscribing:', error);
      setMessage('Error processing resubscribe request');
      setMessageType('error');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreferenceChange = (key) => {
    setPreferences(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const handleEmailSubmit = (e) => {
    e.preventDefault();
    const trimmed = emailInput.trim();
    if (!trimmed) return;
    setManualEmail(trimmed);
    setMessage('');
    setMessageType('');
    loadUserPreferences(trimmed);
  };

  if (loading) {
    return (
      <div className="public-shell flex items-center justify-center py-24">
        <LoadingSpinner size="md" text="Loading email preferences…" />
      </div>
    );
  }

  const status = message ? (
    <p
      className="mb-6 flex items-start gap-2.5 text-[1.0625rem] font-medium"
      role={messageType === 'error' ? 'alert' : 'status'}
      style={{ color: messageType === 'error' ? 'var(--error)' : 'var(--link)' }}
    >
      {messageType === 'error'
        ? <XCircle className="mt-0.5 h-5 w-5" aria-hidden="true" />
        : <CheckCircle className="mt-0.5 h-5 w-5" aria-hidden="true" />}
      {message}
    </p>
  ) : null;

  if (!email) {
    return (
      <>
        <InfoPageHeader
          eyebrow="TrailVerse emails"
          icon="Mail"
          iconColor="var(--icon-discovery)"
          title="Email Preferences"
          soft="Preferences"
          description="Enter your email address to manage your TrailVerse subscriptions."
        />
        <section className="public-shell">
          <div className="tv-panel tv-read">
            {status}
            <form onSubmit={handleEmailSubmit}>
              <label htmlFor="email-input" className="info-field-label">
                Email address
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="email-input"
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@example.com"
                  className="info-field info-field--pill sm:flex-1"
                />
                <button type="submit" className="tv-btn tv-btn--go">
                  <Mail className="h-5 w-5" aria-hidden="true" />
                  Manage preferences
                </button>
              </div>
            </form>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <InfoPageHeader
        eyebrow="TrailVerse emails"
        icon="Mail"
        iconColor="var(--icon-discovery)"
        title="Email Preferences"
        soft="Preferences"
        description={<>Manage your TrailVerse email subscriptions for <span className="break-words font-medium" style={{ color: 'var(--text-primary)' }}>{email}</span>.</>}
      />
      <section className="public-shell">
        <div className="tv-read">
        <div className="tv-panel">
          {status}
          <div className="flex items-center justify-between gap-6 border-b pb-6" style={{ borderColor: 'var(--border)' }}>
            <div>
              <p id="blog-notifications-label" className="tv-h3">Blog notifications</p>
              <p className="info-small mt-1">
                New posts about parks, travel, and TrailVerse updates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handlePreferenceChange('blogNotifications')}
              aria-pressed={preferences.blogNotifications}
              aria-labelledby="blog-notifications-label"
              className="info-switch"
            >
              <span />
            </button>
          </div>
          <p className="info-small mt-5">
            Welcome, verification, and password reset emails stay on. Those are one-time messages for your account.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button type="button" onClick={handleUpdatePreferences} disabled={submitting} className="tv-btn tv-btn--go disabled:opacity-60">
              <CheckCircle className="h-5 w-5" aria-hidden="true" />
              Save preferences
            </button>
            <button type="button" onClick={() => handleUnsubscribe('all')} disabled={submitting} className="tv-btn disabled:opacity-60" style={{ color: 'var(--error)' }}>
              <BellOff className="h-5 w-5" aria-hidden="true" />
              Unsubscribe from all
            </button>
            <button type="button" onClick={handleResubscribe} disabled={submitting} className="tv-btn disabled:opacity-60">
              Resubscribe
            </button>
          </div>
        </div>
        <a href="/" className="tv-more mt-5">
          <ArrowLeft className="h-4 w-4" />
          Back to TrailVerse
        </a>
        </div>
      </section>
    </>
  );
};

export default function UnsubscribeClient() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center" style={{ minHeight: '60vh' }}>
        <LoadingSpinner size="md" text="Loading…" />
      </div>
    }>
      <UnsubscribeContent />
    </Suspense>
  );
}

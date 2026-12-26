"use client";
import React, { useState } from 'react';
import Link from 'next/link';
import authService from '@/services/authService';
import { useToast } from '@/context/ToastContext';
import Button from '@/components/common/Button';
import AuthShell from '@/components/auth/AuthShell';
import { TextField } from '@/components/auth/AuthFields';
import { CheckCircle } from '@/components/icons';
import { logEvent } from '@/utils/analytics';

const ForgotPasswordPage = () => {
  const { showToast } = useToast();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      await authService.forgotPassword(email);
      logEvent('Auth', 'forgot_password_sent', 'email');
      setSuccess(true);
      showToast('Password reset link sent! Check your email.', 'success', 5000);
    } catch (err) {
      logEvent('Auth', 'forgot_password_failed', err.response?.data?.error || 'unknown');
      showToast(err.response?.data?.error || 'Failed to send reset email', 'error');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <AuthShell
        desktopTitle="Check your inbox"
        desktopDescription="We've sent you instructions to reset your password."
        formTitle="Check your email"
      >
        <div className="acct-text">
          <CheckCircle className="h-8 w-8" style={{ color: 'var(--icon-success)' }} aria-hidden="true" />
          <p>We&apos;ve sent a password reset link to <strong>{email}</strong></p>
          <p>The link will expire in 1 hour. If you don&apos;t see the email, check your spam folder.</p>
        </div>

        <Link href="/login" className="tv-btn tv-btn--go w-full">Back to Login</Link>

        <p className="auth-prompt">
          Didn&apos;t receive the email?{' '}
          <button
            type="button"
            onClick={() => {
              setSuccess(false);
              showToast('You can request another reset link', 'info');
            }}
          >
            Try again
          </button>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      desktopTitle="Forgot your password?"
      desktopDescription="No worries! Enter your email and we'll send you instructions to reset your password."
      formTitle="Reset your password"
      formDescription="Enter your email address and we'll send you a link to reset your password."
      prompt={<>Remember your password? <Link href="/login">Sign in</Link></>}
    >
      <form onSubmit={handleSubmit} className="acct-form">
        <TextField
          label="Email Address"
          type="email"
          icon="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          placeholder="Enter your email"
        />
        <Button type="submit" disabled={loading} loading={loading} variant="success" size="lg" className="w-full">
          {loading ? 'Sending...' : 'Send Reset Link'}
        </Button>
      </form>
    </AuthShell>
  );
};

export default ForgotPasswordPage;

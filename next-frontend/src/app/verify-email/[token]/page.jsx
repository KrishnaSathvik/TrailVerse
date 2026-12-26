"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import authService from '@/services/authService';
import { useAuth } from '@/context/AuthContext';
import Button from '@/components/common/Button';
import AuthShell from '@/components/auth/AuthShell';
import { TextField } from '@/components/auth/AuthFields';
import { CheckCircle, XCircle } from '@/components/icons';
import Spinner from '@/components/common/Spinner';
import { logEvent } from '@/utils/analytics';

const VerifyEmailPage = () => {
  const { token } = useParams();
  const router = useRouter();
  const { setUserAfterVerification, authTransition } = useAuth();
  const [status, setStatus] = useState('verifying'); // verifying, success, error
  const [message, setMessage] = useState('');
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [userEmail, setUserEmail] = useState('');

  const handleResendVerification = async () => {
    if (!userEmail) {
      setMessage('Please enter your email address to resend verification');
      return;
    }

    setResendingEmail(true);
    try {
      await authService.resendVerification(userEmail);
      setResendSuccess(true);
      setMessage('Verification email has been resent! Please check your inbox.');
    } catch (error) {
      setMessage(error.response?.data?.error || 'Failed to resend verification email. Please try again.');
    } finally {
      setResendingEmail(false);
    }
  };

  useEffect(() => {
    const verifyEmail = async () => {
      try {
        const response = await authService.verifyEmail(token);
        setStatus('success');
        setMessage(response.message);
        logEvent('Auth', 'email_verification_success', 'auto');

        // If verification includes a token, auto-login the user
        if (response.token && response.data) {
          // Update AuthContext immediately with user data and token
          const verificationResult = await setUserAfterVerification(response.data, response.token);
          
          console.log('✅ VerifyEmailPage: User authenticated after verification');
          if (verificationResult?.redirectedToChat) {
            return;
          }
          console.log('✅ VerifyEmailPage: Redirecting to explore page in 2 seconds...');
          
          // Redirect to explore page after 2 seconds (reduced from 3 for better UX)
          setTimeout(() => {
            router.push('/explore?filter=national-parks');
          }, 2000);
        }
      } catch (error) {
        setStatus('error');
        setMessage(error.response?.data?.error || 'Verification failed');
        logEvent('Auth', 'email_verification_failed', error.response?.data?.error || 'unknown');
      }
    };

    verifyEmail();
  }, [token, router, setUserAfterVerification]);

  const help = (
    <p className="acct-small">
      Having trouble? <Link href="/signup">Sign up again</Link> or <Link href="/">return home</Link>
    </p>
  );

  if (status === 'success') {
    return (
      <AuthShell
        desktopTitle="Welcome aboard!"
        desktopDescription="Your adventure through 470+ parks and sites begins now."
        formTitle="Welcome to TrailVerse!"
      >
        <div className="acct-text" role="status">
          <CheckCircle className="h-8 w-8" style={{ color: 'var(--icon-success)' }} aria-hidden="true" />
          <p>{message || 'Your email has been verified successfully!'}</p>
          <p>
            {authTransition.active
              ? authTransition.message
              : 'You\'ve been automatically signed in. Redirecting you to explore national parks...'}
          </p>
          <p className="flex items-center gap-2">
            <Spinner size={20} />
            {authTransition.active ? 'Moving your chat into your account...' : 'Taking you to explore...'}
          </p>
        </div>
        <Link href="/explore?filter=national-parks" className="tv-btn tv-btn--go w-full">Start Exploring Now</Link>
        {help}
      </AuthShell>
    );
  }

  if (status === 'error') {
    return (
      <AuthShell
        desktopTitle="Something went wrong"
        desktopDescription="We couldn't verify your email. Let's try again."
        formTitle={resendSuccess ? 'Email Sent!' : 'Verification Failed'}
      >
        <div className="acct-text" role={resendSuccess ? 'status' : 'alert'}>
          {resendSuccess
            ? <CheckCircle className="h-8 w-8" style={{ color: 'var(--icon-success)' }} aria-hidden="true" />
            : <XCircle className="h-8 w-8" style={{ color: 'var(--error)' }} aria-hidden="true" />}
          <p><strong>{message || 'We couldn\'t verify your email address.'}</strong></p>
          {!resendSuccess && (
            <p>The verification link may have expired or is invalid. You can request a new verification email below.</p>
          )}
        </div>

        {!resendSuccess && (
          <div className="acct-form mb-3">
            <TextField
              label="Email Address"
              type="email"
              id="email"
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
              placeholder="Enter your email address"
            />
            <Button
              onClick={handleResendVerification}
              disabled={resendingEmail || !userEmail}
              loading={resendingEmail}
              variant="success"
              size="lg"
              className="w-full"
            >
              {resendingEmail ? 'Sending...' : 'Resend Verification Email'}
            </Button>
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          <Link href="/signup" className="tv-btn">Sign Up Again</Link>
          <Link href="/login" className="tv-btn">Back to Login</Link>
        </div>
        {help}
      </AuthShell>
    );
  }

  return (
    <AuthShell
      desktopTitle="Just a moment..."
      desktopDescription="We're verifying your email address to activate your TrailVerse account."
      formTitle="Verifying your email..."
    >
      <p className="acct-text flex items-center gap-3" role="status">
        <Spinner size={24} label="Verifying email" />
        Please wait while we verify your email address.
      </p>
      {help}
    </AuthShell>
  );
};

export default VerifyEmailPage;

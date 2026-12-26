"use client";
import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import Button from '@/components/common/Button';
import AuthShell from '@/components/auth/AuthShell';
import { CheckField, TextField } from '@/components/auth/AuthFields';
import { AlertCircle, CheckCircle } from '@/components/icons';
import { logEvent } from '@/utils/analytics';

const LoginContent = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, authTransition } = useAuth();
  const { showToast } = useToast();
  
  // Get state passed from signup page via searchParams
  const verificationSent = searchParams.get('verificationSent') === 'true';
  const emailWarning = searchParams.get('emailWarning') === 'true';
  const prefilledEmail = searchParams.get('email');
  const firstName = searchParams.get('firstName');
  
  const [formData, setFormData] = useState({ 
    email: prefilledEmail || '', 
    password: '' 
  });
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [showVerificationBanner, setShowVerificationBanner] = useState(verificationSent || false);
  const [showEmailWarning, setShowEmailWarning] = useState(emailWarning || false);
  const [resendingEmail, setResendingEmail] = useState(false);

  // Auto-dismiss verification banner after 10 seconds
  useEffect(() => {
    if (showVerificationBanner) {
      const timer = setTimeout(() => {
        setShowVerificationBanner(false);
      }, 10000);
      return () => clearTimeout(timer);
    }
  }, [showVerificationBanner]);

  // Auto-dismiss email warning banner after 12 seconds
  useEffect(() => {
    if (showEmailWarning) {
      const timer = setTimeout(() => {
        setShowEmailWarning(false);
      }, 12000);
      return () => clearTimeout(timer);
    }
  }, [showEmailWarning]);

  const handleResendVerification = async () => {
    if (!prefilledEmail) {
      showToast('Please enter your email address', 'error');
      return;
    }

    setResendingEmail(true);
    try {
      await authService.resendVerification(prefilledEmail);
      showToast('Verification email has been resent! Please check your inbox.', 'success', 5000);
    } catch (error) {
      const errorMessage = error.response?.data?.error || 'Failed to resend verification email. Please try again.';
      showToast(errorMessage, 'error');
    } finally {
      setResendingEmail(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    
    try {
      console.log('Login attempt with rememberMe:', rememberMe);
      const result = await login(formData.email, formData.password, rememberMe);
      if (result?.redirectedToChat) {
        return;
      }
      showToast('Welcome back!', 'success');
      router.push('/home');
    } catch (error) {
      const errorMessage = error.response?.data?.error || 'Login failed';
      logEvent('Auth', 'login_failed', errorMessage.substring(0, 50));

      // Check if error is due to unverified email
      if (errorMessage.includes('verify') || errorMessage.includes('verification')) {
        showToast('Please verify your email before logging in. Check your inbox!', 'warning', 6000);
      } else {
        showToast(errorMessage, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      desktopTitle="Welcome back!"
      desktopDescription="Sign in to save your favorite parks, track visited sites, keep your Trailie chat, and pick up right where you left off."
      formTitle="Sign in to your account"
      formDescription="Continue planning trips, saving favorites, and tracking the parks you've explored."
      prompt={<>Don&apos;t have an account? <Link href="/signup">Create one</Link></>}
    >
      {authTransition.active && (
        <div className="acct-note">
          <h3 className="flex items-start gap-2"><CheckCircle className="mt-0.5 h-5 w-5" style={{ color: 'var(--icon-success)' }} aria-hidden="true" />Saving your chat</h3>
          <p>{authTransition.message}</p>
        </div>
      )}

      {showVerificationBanner && (
        <div className="acct-note">
          <h3 className="flex items-start gap-2">
            <CheckCircle className="mt-0.5 h-5 w-5" style={{ color: 'var(--icon-success)' }} aria-hidden="true" />
            {firstName ? `Welcome, ${firstName}!` : 'Account Created Successfully!'}
          </h3>
          <p>We&apos;ve sent a verification email to <strong>{prefilledEmail}</strong></p>
          <p>
            Please check your inbox and click the verification link to activate your account.
            Then you can log in below.
          </p>
          <div className="acct-note__actions">
            <button type="button" onClick={handleResendVerification} disabled={resendingEmail} className="tv-more disabled:opacity-50">
              {resendingEmail ? 'Sending...' : 'Resend Email'}
            </button>
            <button type="button" onClick={() => setShowVerificationBanner(false)} className="tv-more">Dismiss</button>
          </div>
        </div>
      )}

      {showEmailWarning && (
        <div className="acct-note">
          <h3 className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-5 w-5" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />
            {firstName ? `Welcome, ${firstName}!` : 'Account Created'}
          </h3>
          <p>Your account was created successfully, but we had trouble sending the verification email.</p>
          <p>
            You can still log in below, but some features may be limited until your email is verified.
            If you need help, please contact support.
          </p>
          <div className="acct-note__actions">
            <button type="button" onClick={() => setShowEmailWarning(false)} className="tv-more">Dismiss</button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="acct-form">
        <TextField
          label="Email Address"
          type="email"
          icon="email"
          value={formData.email}
          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
          required
          placeholder="Enter your email"
        />
        <TextField
          label="Password"
          type="password"
          icon="password"
          value={formData.password}
          onChange={(e) => setFormData({ ...formData, password: e.target.value })}
          required
          placeholder="Enter your password"
        />

        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <CheckField
            checked={rememberMe}
            onChange={(e) => {
              console.log('Remember me checkbox clicked:', e.target.checked);
              setRememberMe(e.target.checked);
            }}
          >
            Remember me
          </CheckField>
          <Link href="/forgot-password" className="tv-more">Forgot password?</Link>
        </div>

        <Button type="submit" disabled={loading} loading={loading} variant="success" size="lg" className="w-full">
          {loading ? 'Signing in...' : 'Sign in'}
        </Button>
      </form>

      <p className="acct-small">
        By signing in, you agree to our <Link href="/terms">Terms</Link> and{' '}
        <Link href="/privacy">Privacy Policy</Link>
      </p>
    </AuthShell>
  );
};

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
      <LoginContent />
    </Suspense>
  );
}

"use client";
import React, { useState, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import authService from '@/services/authService';
import { useToast } from '@/context/ToastContext';
import Button from '@/components/common/Button';
import AuthShell from '@/components/auth/AuthShell';
import { FieldMessage, PasswordStrength, TextField } from '@/components/auth/AuthFields';
import { logEvent } from '@/utils/analytics';

const ResetPasswordPage = ({ params }) => {
  const { token } = use(params);
  const router = useRouter();
  const { showToast } = useToast();

  const [formData, setFormData] = useState({
    password: '',
    confirmPassword: ''
  });
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value
    });
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const validateForm = () => {
    const newErrors = {};

    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters';
    }

    if (!formData.confirmPassword) {
      newErrors.confirmPassword = 'Please confirm your password';
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) {
      showToast('Please fix the errors in the form', 'error');
      return;
    }

    setLoading(true);

    try {
      await authService.resetPassword(token, formData.password);
      logEvent('Auth', 'password_reset_success', 'token');
      showToast('Password reset successful! Please login with your new password.', 'success', 5000);
      router.push('/login');
    } catch (err) {
      logEvent('Auth', 'password_reset_failed', err.response?.data?.error || 'unknown');
      showToast(err.response?.data?.error || 'Failed to reset password. The link may be expired.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const getPasswordStrength = (password) => {
    if (!password) return { strength: 0, label: '', color: '' };

    let strength = 0;
    if (password.length >= 8) strength++;
    if (password.length >= 12) strength++;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) strength++;
    if (/\d/.test(password)) strength++;
    if (/[^a-zA-Z0-9]/.test(password)) strength++;

    if (strength <= 2) return { strength, label: 'Weak', color: 'var(--error)' };
    if (strength <= 3) return { strength, label: 'Fair', color: 'var(--icon-travel)' };
    if (strength <= 4) return { strength, label: 'Good', color: 'var(--link)' };
    return { strength, label: 'Strong', color: 'var(--link)' };
  };

  const passwordStrength = getPasswordStrength(formData.password);

  return (
    <AuthShell
      desktopTitle="Create a new password"
      desktopDescription="Choose a strong password to secure your TrailVerse account."
      prompt={<>Remember your password? <Link href="/login">Sign in</Link></>}
    >
      <form onSubmit={handleSubmit} className="acct-form">
        <TextField
          label="New Password"
          type="password"
          icon="password"
          name="password"
          value={formData.password}
          onChange={handleChange}
          required
          placeholder="Enter new password"
          error={errors.password}
        >
          {formData.password && (
            <PasswordStrength
              label={passwordStrength.label}
              color={passwordStrength.color}
              percent={(passwordStrength.strength / 5) * 100}
            />
          )}
        </TextField>
        <TextField
          label="Confirm Password"
          type="password"
          icon="password"
          revealLabel="confirm password"
          name="confirmPassword"
          value={formData.confirmPassword}
          onChange={handleChange}
          required
          placeholder="Confirm new password"
          error={errors.confirmPassword}
        >
          {!errors.confirmPassword && formData.confirmPassword && formData.password === formData.confirmPassword && (
            <FieldMessage tone="good">Passwords match</FieldMessage>
          )}
        </TextField>
        <Button type="submit" disabled={loading} loading={loading} variant="success" size="lg" className="w-full">
          {loading ? 'Resetting...' : 'Reset Password'}
        </Button>
      </form>
    </AuthShell>
  );
};

export default ResetPasswordPage;

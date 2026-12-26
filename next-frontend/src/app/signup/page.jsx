"use client";
import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from '@components/icons';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import Button from '@/components/common/Button';
import AuthShell from '@/components/auth/AuthShell';
import { CheckField, FieldMessage, PasswordStrength, TextField } from '@/components/auth/AuthFields';
import { logEvent } from '@/utils/analytics';

const SignupPage = () => {
  const router = useRouter();
  const { signup } = useAuth();
  const { showToast } = useToast();

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    confirmPassword: ''
  });

  const [agreeToTerms, setAgreeToTerms] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState({});

  const validateForm = () => {
    const newErrors = {};

    // First name validation
    if (!formData.firstName.trim()) {
      newErrors.firstName = 'First name is required';
    }

    // Last name validation
    if (!formData.lastName.trim()) {
      newErrors.lastName = 'Last name is required';
    }

    // Email validation
    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = 'Email is invalid';
    }

    // Password validation
    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters';
    }

    // Confirm password validation
    if (!formData.confirmPassword) {
      newErrors.confirmPassword = 'Please confirm your password';
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    // Terms validation
    if (!agreeToTerms) {
      newErrors.terms = 'You must agree to the terms and conditions';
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

    setIsLoading(true);

    try {
      // Call the actual signup API
      const response = await signup(
        formData.firstName,
        formData.lastName,
        formData.email,
        formData.password
      );
      
      console.log('✅ SignupPage: Signup successful, response:', response);

      // Show appropriate message based on email status
      if (response.emailSent) {
        showToast(response.message || 'Account created successfully! Check your email to verify your account.', 'success', 5000);
      } else {
        // Account created but email failed
        showToast(
          response.message || 'Account created! However, we had trouble sending the verification email. You can still log in.',
          'warning',
          7000
        );
      }
      
      // Redirect to login with verification message and prefilled email
      const params = new URLSearchParams({
        verificationSent: response.emailSent,
        emailWarning: !response.emailSent,
        email: formData.email,
        firstName: formData.firstName
      });
      router.push(`/login?${params.toString()}`);
    } catch (error) {
      console.error('❌ SignupPage: Signup error:', error);
      const errorMessage = error.response?.data?.error || 'Failed to create account. Please try again.';
      logEvent('Auth', 'signup_failed', errorMessage.substring(0, 50));
      showToast(errorMessage, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    
    // Clear error for this field
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: undefined
      }));
    }
  };

  const passwordStrength = (password) => {
    let strength = 0;
    if (password.length >= 8) strength++;
    if (password.match(/[a-z]/) && password.match(/[A-Z]/)) strength++;
    if (password.match(/[0-9]/)) strength++;
    if (password.match(/[^a-zA-Z0-9]/)) strength++;
    return strength;
  };

  const strength = passwordStrength(formData.password);
  const [strengthLabel, strengthColor] = [
    ['', 'var(--text-tertiary)'],
    ['Weak', 'var(--error)'],
    ['Fair', 'var(--icon-travel)'],
    ['Good', 'var(--link)'],
    ['Strong', 'var(--link)'],
  ][strength];

  const field = (name) => ({
    id: `signup-${name}`,
    name,
    value: formData[name],
    onChange: handleChange,
    error: errors[name],
  });

  return (
    <AuthShell
      desktopTitle="Start your next adventure"
      desktopDescription="Save favorite parks, keep your Trailie trips, and return to your plans whenever you’re ready."
      formTitle="Create your account"
      formDescription="Save your trips, favorites, and Trailie conversations."
      prompt={<>Already have an account? <Link href="/login">Sign in</Link></>}
    >
      <form onSubmit={handleSubmit} className="acct-form">
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField {...field('firstName')} label="First Name" icon="name" autoComplete="given-name" placeholder="First name" />
          <TextField {...field('lastName')} label="Last Name" icon="name" autoComplete="family-name" placeholder="Last name" />
        </div>
        <TextField {...field('email')} label="Email Address" type="email" icon="email" autoComplete="email" placeholder="Enter your email" />
        <TextField {...field('password')} label="Password" type="password" icon="password" autoComplete="new-password" placeholder="Enter password">
          {formData.password && <PasswordStrength label={strengthLabel} color={strengthColor} percent={(strength / 4) * 100} />}
        </TextField>
        <TextField
          {...field('confirmPassword')}
          label="Confirm Password"
          type="password"
          icon="password"
          revealLabel="confirm password"
          autoComplete="new-password"
          placeholder="Confirm password"
        />

        <div>
          <CheckField
            checked={agreeToTerms}
            onChange={(e) => {
              setAgreeToTerms(e.target.checked);
              if (errors.terms) {
                setErrors(prev => ({ ...prev, terms: undefined }));
              }
            }}
          >
            I agree to the <Link href="/terms">Terms of Service</Link> and{' '}
            <Link href="/privacy">Privacy Policy</Link>
          </CheckField>
          {errors.terms && <FieldMessage>{errors.terms}</FieldMessage>}
        </div>

        <Button
          type="submit"
          disabled={isLoading}
          loading={isLoading}
          variant="success"
          size="lg"
          icon={ArrowRight}
          iconPosition="right"
          className="w-full"
        >
          {isLoading ? 'Creating account...' : 'Create Account'}
        </Button>
      </form>

      <p className="acct-small">
        By creating an account, you agree to TrailVerse&apos;s Terms and Privacy Policy.
      </p>
    </AuthShell>
  );
};

export default SignupPage;

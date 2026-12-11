import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import SharedTripKeepCard from '../SharedTripKeepCard';
import { getSignupPrompt, SIGNUP_PROMPT_REASONS } from '@/lib/planAiSignupPrompts';

afterEach(cleanup);

it('asks the guest to sign in to keep the shared trip', () => {
  const onCreateAccount = vi.fn();
  const onSignIn = vi.fn();
  render(<SharedTripKeepCard onCreateAccount={onCreateAccount} onSignIn={onSignIn} />);
  expect(screen.getByRole('heading', { name: 'Sign in to keep this trip' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  fireEvent.click(screen.getByRole('button', { name: 'Create free account' }));
  expect(onSignIn).toHaveBeenCalledTimes(1);
  expect(onCreateAccount).toHaveBeenCalledTimes(1);
});

it('has matching sign-in modal copy', () => {
  const prompt = getSignupPrompt(SIGNUP_PROMPT_REASONS.KEEP_SHARED_TRIP, {});
  expect(prompt.title).toBe('Sign in to keep this trip');
});

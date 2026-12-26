import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import LoginPage from '../page';
import SignupPage from '../../signup/page';

const mocks = vi.hoisted(() => ({ login: vi.fn(), signup: vi.fn(), push: vi.fn(), toast: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ login: mocks.login, signup: mocks.signup, authTransition: { active: false, message: '' } }),
}));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.toast }) }));
vi.mock('@/utils/analytics', () => ({ logEvent: vi.fn() }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it('signs in with labelled fields and "Remember me" off by default', async () => {
  mocks.login.mockResolvedValue({});
  render(<LoginPage />);
  expect(screen.getByRole('heading', { level: 1, name: 'Welcome back!' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'sam@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sign in' })); });
  expect(mocks.login).toHaveBeenCalledWith('sam@example.com', 'secret-password', false);
  expect(mocks.push).toHaveBeenCalledWith('/home');
});

it('names each sign-up error beside its field and keeps the terms box unticked', async () => {
  render(<SignupPage />);
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Create Account' })); });
  expect(screen.getByLabelText('First Name')).toHaveAccessibleDescription('First name is required');
  expect(screen.getByLabelText('Email Address')).toBeInvalid();
  expect(screen.getByText('You must agree to the terms and conditions')).toBeInTheDocument();
  expect(mocks.signup).not.toHaveBeenCalled();
});

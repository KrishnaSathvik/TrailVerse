import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Button from '../common/Button';
import { TextField } from './AuthFields';
import { X } from '@components/icons';
import { logEvent } from '../../utils/analytics';

const LoginModal = ({ isOpen, onClose, message }) => {
  const { login } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);

  // Close on Escape key
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  // Prevent background scrolling when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    
    try {
      await login(formData.email, formData.password, true); // remember me = true by default
      logEvent('Auth', 'modal_login_success', 'email');
      showToast('Welcome back!', 'success');
      onClose();
    } catch (error) {
      const errorMessage = error.response?.data?.error || 'Login failed';
      logEvent('Auth', 'modal_login_failed', errorMessage.substring(0, 50));
      showToast(errorMessage, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell acct-overlay animate-fade-in">
      <div role="dialog" aria-modal="true" aria-label="Sign in" className="acct-dialog acct-dialog--sm animate-scale-in">
        <div className="acct-dialog__head">
          <div>
            <h2 className="tv-h2">Sign In</h2>
            <p>{message || "Please log in to continue"}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close sign in" className="acct-dialog__close">
            <X className="h-5 w-5" />
          </button>
        </div>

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
          <Button type="submit" disabled={loading} loading={loading} variant="success" size="lg" className="w-full">
            {loading ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6">
          <p className="auth-prompt !mt-0">
            Don&apos;t have an account?{' '}
            <button type="button" onClick={() => { onClose(); router.push('/signup'); }}>Create one</button>
          </p>
          <button type="button" className="tv-more" onClick={() => { onClose(); router.push('/forgot-password'); }}>
            Forgot password?
          </button>
        </div>
      </div>
    </div>
  );
};

export default LoginModal;

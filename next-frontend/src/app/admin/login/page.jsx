'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock } from '@components/icons';
import { useToast } from '@/context/ToastContext';
import Headline from '@/components/common/Headline';

const AdminLoginPage = () => {
  const router = useRouter();
  const { showToast } = useToast();

  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.email.trim() || !formData.password.trim()) {
      showToast('Please enter both email and password', 'error');
      return;
    }

    setLoading(true);

    try {
      // Use the regular authentication system
      const authService = (await import('@/services/authService')).default;
      const response = await authService.login(formData.email, formData.password);

      // Check if user has admin role
      if (response.data.role === 'admin') {
        showToast('Welcome back, Admin!', 'success');
        router.push('/admin');
      } else {
        showToast('Access denied. Admin privileges required.', 'error');
        // Logout the user since they don't have admin role
        authService.logout();
      }
    } catch (error) {
      console.error('Admin login error:', error);
      showToast('Invalid admin credentials', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="public-shell min-h-dvh" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <div className="tv-section grid gap-10 min-[1000px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] min-[1000px]:gap-16">
        <div>
          <p className="tv-eyebrow">Admin Access</p>
          <h1 className="tv-h1"><Headline text="Secure Admin Portal" soft="Admin Portal" /></h1>
          <p className="tv-lead mt-5">
            Access the TrailVerse admin dashboard with secure authentication.
            Manage content, users, and analytics.
          </p>
        </div>

        <div>
          <h2 className="tv-h3">Sign In</h2>
          <p className="admin-meta mb-6 mt-1">Enter your admin credentials to continue</p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="admin-label" htmlFor="admin-email">Email Address</label>
              <input
                id="admin-email"
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="Enter admin email"
                autoComplete="username"
                className="admin-field"
                required
              />
            </div>

            <div>
              <label className="admin-label" htmlFor="admin-password">Password</label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Enter admin password"
                  autoComplete="current-password"
                  className="admin-field pr-13"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="admin-icon absolute right-1 top-1/2 -translate-y-1/2"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <button type="submit" disabled={loading} className="tv-btn tv-btn--go w-full disabled:cursor-not-allowed disabled:opacity-60">
              {loading ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>

          <h4 className="mt-8 flex items-center gap-2 font-medium"><Lock className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />Secure Admin Access</h4>
          <p className="admin-meta">
            This is a restricted admin area. Only authorized personnel can access this dashboard.
          </p>
        </div>
      </div>
    </main>
  );
};

export default AdminLoginPage;

import axios from 'axios';
import websocketService from './websocketService';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://trailverse.onrender.com/api'
    : 'http://localhost:5001/api');

// Create axios instance
const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json'
  }
});

const TOKEN_KEY = 'token';
const USER_KEY = 'user';

/**
 * SSR/proxy authentication HINT — not an authentication mechanism, and NOT
 * HttpOnly: it is written with `document.cookie` below, so it is script-readable
 * exactly like the localStorage copy. Read on the server by `src/proxy.js` and
 * `AuthProvider` to decide what to render before hydration.
 *
 * The backend authenticates from the `Authorization: Bearer` header only
 * (`server/src/middleware/auth.js` protect); it never reads this cookie, so a
 * request carrying the cookie alone is unauthenticated.
 */
export const AUTH_TOKEN_COOKIE = 'trailverse_auth_token';

export const AUTH_SESSION_EXPIRED_EVENT = 'authSessionExpired';

const AUTH_ROUTES_SKIP_SESSION_EXPIRY = [
  '/auth/login',
  '/auth/signup',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/resend-verification',
];

let sessionExpiredNotified = false;

export const resetSessionExpiredNotify = () => {
  sessionExpiredNotified = false;
};

export const notifySessionExpiredIfNeeded = (error) => {
  if (typeof window === 'undefined') return;
  if (error.response?.status !== 401) return;
  if (!getStoredToken()) return;
  if (sessionExpiredNotified) return;

  const url = error.config?.url || '';
  if (AUTH_ROUTES_SKIP_SESSION_EXPIRY.some((route) => url.includes(route))) {
    return;
  }

  sessionExpiredNotified = true;
  window.dispatchEvent(new CustomEvent(AUTH_SESSION_EXPIRED_EVENT));
};

export const getStoredToken = () =>
  localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);

/** Bearer token for fetch() — localStorage first, then auth cookie fallback. */
export const getAuthBearerToken = () => {
  const stored = getStoredToken();
  if (stored) return stored;
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)trailverse_auth_token=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
};

export const getStoredUser = () =>
  localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);

const clearStoredAuth = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
};

const persistAuth = (token, user, rememberMe) => {
  resetSessionExpiredNotify();
  clearStoredAuth();

  // Always use localStorage so auth works across tabs
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));

  // Remember Me controls cookie duration: 30 days vs session-only
  const cookieParts = [`${AUTH_TOKEN_COOKIE}=${token}`, 'path=/', 'SameSite=Lax'];
  if (rememberMe) {
    cookieParts.push('max-age=2592000');
  }
  document.cookie = cookieParts.join('; ');
};

/**
 * A sign-in without "Remember me" outlives its cookie: the cookie ends with the
 * browser session, the stored sign-in doesn't. The menu then shows the person
 * signed in while `src/proxy.js`, which only sees the cookie, sends them to /login.
 *
 * Put the missing cookie back from the stored sign-in, again for this browser
 * session only (no max-age). That grants nothing new: the same token already sits
 * in storage, the backend never reads the cookie, and the token's own expiry
 * still ends the session (a 401 from /auth/me clears both).
 */
const restoreSessionCookie = () => {
  const token = getStoredToken();
  if (!token || document.cookie.includes(`${AUTH_TOKEN_COOKIE}=`)) return;
  document.cookie = `${AUTH_TOKEN_COOKIE}=${token}; path=/; SameSite=Lax`;
};

// Add token to requests
api.interceptors.request.use(
  (config) => {
    const token = getStoredToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Handle response errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    notifySessionExpiredIfNeeded(error);
    return Promise.reject(error);
  }
);

class AuthService {
  constructor() {
    this.api = api;
  }

  async signup(firstName, lastName, email, password) {
    console.log('📝 AuthService: signup() called');
    const response = await this.api.post('/auth/signup', {
      firstName,
      lastName,
      email,
      password
    });
    
    console.log('✅ AuthService: Signup response:', response.data);
    
    // Signup doesn't return a token - email verification is required
    // User will get a token after verification or manual login
    // Don't store anything in localStorage during signup
    
    return response.data;
  }

  async login(email, password, rememberMe = false) {
    console.log('🔐 AuthService: login() called with email:', email);
    const response = await this.api.post('/auth/login', {
      email,
      password,
      rememberMe
    });
    
    // Never log the login payload or the token itself. `response.data` carries a
    // live bearer credential valid for 7 (or 30) days, and console output is
    // routinely copied into bug reports, error reporters and support screenshots.
    // Presence flags carry the same diagnostic value with no credential material.
    if (response.data.token) {
      persistAuth(response.data.token, response.data.data, rememberMe);

      console.log('✅ AuthService: login succeeded', {
        authTokenIssued: true,
        rememberMe,
        tokenStored: Boolean(getStoredToken()),
        userStored: Boolean(getStoredUser()),
      });
    } else {
      console.log('❌ AuthService: login response carried no auth token');
    }

    return response.data;
  }

  async getMe() {
    const response = await this.api.get('/auth/me');
    // The axios response object embeds `config.headers.Authorization`, so logging
    // it whole would print the bearer token. Log the outcome, not the response.
    console.log('🔍 AuthService: getMe() resolved', {
      status: response.status,
      userResolved: Boolean(response.data?.data),
    });
    // Server returns {success: true, data: user}, so we return the full response.data
    // and let the caller access response.data.data for the user object
    return response.data;
  }

  logout() {
    console.log('🚪 AuthService: Removing token from storage and cookies');
    resetSessionExpiredNotify();
    clearStoredAuth();
    if (typeof window !== 'undefined') {
      websocketService.disconnect();
    }
    document.cookie = `${AUTH_TOKEN_COOKIE}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    // Clear admin authentication flags
    localStorage.removeItem('adminAuthenticated');
    localStorage.removeItem('adminEmail');
    // Clear any corrupted data
    try {
      localStorage.removeItem('planai-chat-state');
      console.log('🚪 AuthService: Cleared planai-chat-state');
    } catch (error) {
      console.warn('Error clearing localStorage:', error);
    }
    console.log('🚪 AuthService: Logout complete');
  }

  getCurrentUser() {
    const user = getStoredUser();
    console.log('🔍 AuthService: getCurrentUser() called');
    console.log('🔍 AuthService: Raw user data from storage:', user);
    console.log('🔍 AuthService: User data type:', typeof user);
    console.log('🔍 AuthService: User data length:', user ? user.length : 'null');
    
    if (!user || user === 'undefined' || user === 'null') {
      console.log('❌ AuthService: No valid user data in localStorage');
      return null;
    }
    try {
      const parsedUser = JSON.parse(user);
      console.log('✅ AuthService: Successfully parsed user data:', parsedUser);
      return parsedUser;
    } catch (error) {
      console.error('❌ AuthService: Error parsing user data:', error);
      console.log('❌ AuthService: Corrupted user data:', user);
      localStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(USER_KEY);
      return null;
    }
  }

  getToken() {
    const token = getStoredToken();
    // Presence only. A truncated prefix is still credential material and offers
    // nothing a boolean does not.
    console.log('🔍 AuthService: getToken()', { tokenPresent: Boolean(token) });
    return token;
  }

  isAuthenticated() {
    return !!this.getToken();
  }

  restoreSessionCookie() {
    restoreSessionCookie();
  }

  async forgotPassword(email) {
    const response = await this.api.post('/auth/forgot-password', { email });
    return response.data;
  }

  async resetPassword(token, password) {
    const response = await this.api.put(`/auth/reset-password/${token}`, { password });
    return response.data;
  }

  async verifyEmail(token) {
    const response = await this.api.get(`/auth/verify-email/${token}`);
    return response.data;
  }

  async resendVerification(email) {
    const response = await this.api.post('/auth/resend-verification', { email });
    return response.data;
  }
}

export default new AuthService();

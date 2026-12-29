// Centralized API configuration for FYNSEA Attendance Management System.
// Automatically selects Production (Render) or Development (localhost:4000).

export const PRODUCTION_API_URL = 'https://fynsea-attendance.onrender.com';
export const DEVELOPMENT_API_URL = 'http://localhost:4000';

export const API_TIMEOUT_MS = 25000;
export const AUTH_TIMEOUT_MS = 60000;
export const HEALTH_TIMEOUT_MS = 25000;
// Exponential backoff delays (max 5 retries ≈ 62s total window for full Render cold start)
export const HEALTH_RETRY_DELAYS_MS = [2000, 4000, 8000, 16000, 32000];

function isLocalhostUrl(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(String(url || '').trim());
}

function isLocalhostHost() {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1';
}

export function resolveApiBaseUrl() {
  const fromEnv = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  const runningInProd = Boolean(import.meta.env.PROD) || (typeof window !== 'undefined' && !isLocalhostHost());

  if (runningInProd) {
    // Guard against accidentally bundling a localhost URL in a production build
    if (fromEnv && !isLocalhostUrl(fromEnv)) {
      return fromEnv;
    }
    return PRODUCTION_API_URL;
  }

  return fromEnv || DEVELOPMENT_API_URL;
}

export const API_BASE_URL = resolveApiBaseUrl();

export const API_ENDPOINTS = {
  health: '/api/health',
  bootstrap: '/api/auth/bootstrap',
  login: '/api/auth/login',
  logout: '/api/auth/logout',
  me: '/api/auth/me',
  changePassword: '/api/auth/change-password',
};

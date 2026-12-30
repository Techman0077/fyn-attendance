// Centralized API configuration for FYNSEA Attendance Management System.
// Automatically selects Production (Render) or Development (localhost:4000).

export const PRODUCTION_API_URL = 'https://fynsea-attendance.onrender.com';
// Only reference localhost in local development so production bundles contain no localhost URL
export const DEVELOPMENT_API_URL = import.meta.env.DEV ? 'http://localhost:4000' : PRODUCTION_API_URL;

export const API_TIMEOUT_MS = 15000;
export const AUTH_TIMEOUT_MS = 20000;
export const HEALTH_TIMEOUT_MS = 10000;
// Exponential backoff delays for non-blocking background auto-recovery
export const HEALTH_RETRY_DELAYS_MS = [1500, 3000, 6000, 12000, 20000];
export const API_RETRY_DELAYS_MS = [800, 2000];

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

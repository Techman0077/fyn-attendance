import {
  API_BASE_URL,
  API_ENDPOINTS,
  API_TIMEOUT_MS,
  AUTH_TIMEOUT_MS,
  HEALTH_TIMEOUT_MS,
} from './apiConfig.js';
import {
  DEFAULT_BRANDING,
  DEFAULT_COLORS,
  DEFAULT_LOGIN_CONFIG,
  DEFAULT_MENU_CONFIG,
  DEFAULT_SYSTEM_CONFIG,
} from './themes.js';

const TOKEN_KEY = 'ams_jwt_token';
export const API_BASE = API_BASE_URL;

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export function resolveAssetUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && API_BASE) return `${API_BASE}${trimmed}`;
  return trimmed;
}

export function toStorableUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (API_BASE && trimmed.startsWith(`${API_BASE}/api/media/`)) {
    return trimmed.slice(API_BASE.length);
  }
  return trimmed;
}

export function resolveBrandingUrls(branding = {}) {
  return {
    ...DEFAULT_BRANDING,
    ...(branding || {}),
    companyLogo: resolveAssetUrl(branding?.companyLogo || ''),
    loginLogo: resolveAssetUrl(branding?.loginLogo || ''),
    favicon: resolveAssetUrl(branding?.favicon || ''),
  };
}

export function resolveLoginConfigUrls(loginConfig = {}) {
  return {
    ...DEFAULT_LOGIN_CONFIG,
    ...(loginConfig || {}),
    logo: resolveAssetUrl(loginConfig?.logo || ''),
    backgroundImage: resolveAssetUrl(loginConfig?.backgroundImage || ''),
  };
}

function isRetryableStatus(status) {
  return status === 502 || status === 503 || status === 504;
}

function isBrowserOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function classifyNetworkError(error, timedOut) {
  if (isBrowserOffline()) {
    return {
      kind: 'offline',
      message: 'No internet connection detected. Please check your network and try again.',
    };
  }
  if (timedOut) {
    return {
      kind: 'server_down',
      message: 'Unable to connect to server. Please try again.',
    };
  }
  const msg = String(error?.message || '');
  if (/cors|cross-origin|blocked by cors/i.test(msg)) {
    return {
      kind: 'cors',
      message: 'Request blocked by CORS policy. Please verify allowed origins on the backend.',
    };
  }
  if (
    error?.name === 'TypeError' ||
    /failed to fetch|networkerror|load failed|fetch failed/i.test(msg)
  ) {
    return {
      kind: 'server_down',
      message: 'Unable to connect to server. Please try again.',
    };
  }
  return {
    kind: 'server_down',
    message: msg || 'Unable to connect to server. Please try again.',
  };
}

function createAbortError() {
  const e = new Error('Request cancelled');
  e.name = 'AbortError';
  e.abortedByCaller = true;
  return e;
}

async function fetchWithTimeout(url, options = {}, { timeoutMs = API_TIMEOUT_MS, retries = 1, signal } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw createAbortError();
    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
      if (isRetryableStatus(res.status) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 2000 * Math.pow(2, attempt)));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
      if (signal?.aborted && !timedOut) {
        throw createAbortError();
      }
      lastErr = err;
      if (attempt < retries && !timedOut && !isBrowserOffline()) {
        await new Promise((r) => setTimeout(r, 2000 * Math.pow(2, attempt)));
        continue;
      }
      const { kind, message } = classifyNetworkError(err, timedOut);
      const wrapped = new Error(message);
      wrapped.isNetworkError = true;
      wrapped.kind = kind;
      wrapped.timedOut = timedOut;
      throw wrapped;
    }
  }
  throw lastErr;
}

async function apiRequest(path, options = {}, meta = {}) {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token && !meta.skipAuth) {
    headers.Authorization = `Bearer ${token}`;
  }

  // App authenticates via Bearer JWT headers (no cookies required)
  const res = await fetchWithTimeout(
    `${API_BASE}${path}`,
    {
      ...options,
      headers,
    },
    {
      timeoutMs: meta.timeoutMs || API_TIMEOUT_MS,
      retries: meta.retries !== undefined ? meta.retries : (options.method && options.method !== 'GET' ? 0 : 1),
      signal: meta.signal,
    }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const isServerUnavailable = res.status === 502 || res.status === 503 || res.status === 504;
    const fallbackMsg = isServerUnavailable
      ? 'Unable to connect to server. Please try again.'
      : res.status >= 500
        ? 'Server error occurred. Please try again shortly.'
        : `Request failed (${res.status})`;
    const err = new Error(data?.error || fallbackMsg);
    err.status = res.status;
    err.data = data;
    err.kind =
      res.status === 401 || res.status === 403
        ? 'auth'
        : isServerUnavailable
          ? 'server_down'
          : res.status >= 500
            ? 'server_error'
            : 'validation';
    throw err;
  }
  return data;
}

export async function checkBackendHealth(options = {}) {
  if (isBrowserOffline()) {
    return {
      ok: false,
      isNetworkError: true,
      kind: 'offline',
      error: 'No internet connection detected. Please check your network and try again.',
    };
  }
  try {
    const res = await fetchWithTimeout(
      `${API_BASE}${API_ENDPOINTS.health}`,
      { method: 'GET', cache: 'no-store' },
      { timeoutMs: HEALTH_TIMEOUT_MS, retries: 0, signal: options.signal }
    );
    const data = await res.json().catch(() => ({}));
    const healthy = res.ok && Boolean(data.success || data.ok) && data.database !== 'disconnected';
    return {
      ok: healthy,
      status: res.status,
      kind: healthy ? 'ok' : (res.status >= 500 && res.status !== 502 && res.status !== 503 && res.status !== 504 ? 'server_error' : 'server_down'),
      error: healthy ? '' : (data?.error || 'Unable to connect to server. Please try again.'),
      ...data,
    };
  } catch (err) {
    if (err?.abortedByCaller) return { ok: false, aborted: true };
    return {
      ok: false,
      isNetworkError: Boolean(err?.isNetworkError),
      kind: err?.kind || 'server_down',
      error: err?.message || 'Unable to connect to server. Please try again.',
    };
  }
}

// ============================================================================
// AUTHENTICATION & BOOTSTRAP
// ============================================================================
export async function fetchPublicBootstrap(options = {}) {
  try {
    const data = await apiRequest(
      API_ENDPOINTS.bootstrap,
      {},
      { skipAuth: true, timeoutMs: API_TIMEOUT_MS, retries: 0, signal: options.signal }
    );
    return {
      ok: true,
      isNetworkError: false,
      branding: resolveBrandingUrls(data.branding),
      colors: { ...DEFAULT_COLORS, ...(data.colors || {}) },
      login_config: resolveLoginConfigUrls(data.login_config),
      active_theme_id: data.active_theme_id || null,
      active_theme: data.active_theme || null,
    };
  } catch (err) {
    if (err?.abortedByCaller) {
      return { ok: false, aborted: true };
    }
    return {
      ok: false,
      isNetworkError: Boolean(err?.isNetworkError),
      kind: err?.kind || 'server_down',
      error: err?.message || '',
      branding: DEFAULT_BRANDING,
      colors: DEFAULT_COLORS,
      login_config: DEFAULT_LOGIN_CONFIG,
      active_theme_id: null,
      active_theme: null,
    };
  }
}

export async function signInWithUsername(username, password, options = {}) {
  const cleanUsername = String(username || '').trim().toLowerCase();
  if (!cleanUsername || !password) {
    const err = new Error('Username and password are required.');
    err.kind = 'validation';
    throw err;
  }
  const data = await apiRequest(
    API_ENDPOINTS.login,
    {
      method: 'POST',
      body: JSON.stringify({ username: cleanUsername, password }),
    },
    { skipAuth: true, timeoutMs: AUTH_TIMEOUT_MS, retries: 0, signal: options.signal }
  );
  setAuthToken(data.token);
  return data.access;
}

export async function signOutUser() {
  try {
    if (getAuthToken()) {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    }
  } catch {
    // ignore network errors during logout
  } finally {
    setAuthToken('');
  }
}

export async function fetchMyAccess() {
  return apiRequest('/api/auth/me');
}

export async function changeOwnPassword(currentPassword, newPassword) {
  return apiRequest('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

// ============================================================================
// SETTINGS & THEMES
// ============================================================================
export async function fetchAppSettingsAndThemes() {
  const data = await apiRequest('/api/settings');
  const s = data.settings || {};
  return {
    settings: {
      branding: resolveBrandingUrls(s.branding),
      colors: { ...DEFAULT_COLORS, ...(s.colors || {}) },
      login_config: resolveLoginConfigUrls(s.login_config),
      menu_config: Array.isArray(s.menu_config) && s.menu_config.length ? s.menu_config : DEFAULT_MENU_CONFIG,
      system_config: { ...DEFAULT_SYSTEM_CONFIG, ...(s.system_config || {}) },
      active_theme_id: s.active_theme_id || null,
    },
    themes: data.themes || [],
  };
}

export async function updateAppSettings(patch, auditAction = 'Settings Updated', auditModule = 'System Settings') {
  const cleanPatch = { ...patch };
  if (cleanPatch.branding) {
    cleanPatch.branding = {
      ...cleanPatch.branding,
      ...(cleanPatch.branding.companyLogo !== undefined ? { companyLogo: toStorableUrl(cleanPatch.branding.companyLogo) } : {}),
      ...(cleanPatch.branding.loginLogo !== undefined ? { loginLogo: toStorableUrl(cleanPatch.branding.loginLogo) } : {}),
      ...(cleanPatch.branding.favicon !== undefined ? { favicon: toStorableUrl(cleanPatch.branding.favicon) } : {}),
    };
  }
  if (cleanPatch.login_config) {
    cleanPatch.login_config = {
      ...cleanPatch.login_config,
      ...(cleanPatch.login_config.logo !== undefined ? { logo: toStorableUrl(cleanPatch.login_config.logo) } : {}),
      ...(cleanPatch.login_config.backgroundImage !== undefined ? { backgroundImage: toStorableUrl(cleanPatch.login_config.backgroundImage) } : {}),
    };
  }
  const res = await apiRequest('/api/settings', {
    method: 'PUT',
    body: JSON.stringify({ patch: cleanPatch, auditAction, auditModule }),
  });
  if (res.settings) {
    res.settings = {
      branding: resolveBrandingUrls(res.settings.branding),
      colors: { ...DEFAULT_COLORS, ...(res.settings.colors || {}) },
      login_config: resolveLoginConfigUrls(res.settings.login_config),
      menu_config: Array.isArray(res.settings.menu_config) && res.settings.menu_config.length ? res.settings.menu_config : DEFAULT_MENU_CONFIG,
      system_config: { ...DEFAULT_SYSTEM_CONFIG, ...(res.settings.system_config || {}) },
      active_theme_id: res.settings.active_theme_id || null,
    };
  }
  return res;
}

export async function saveThemeRecord(theme) {
  const isUpdate = Boolean(theme.id);
  const res = await apiRequest(isUpdate ? `/api/settings/themes/${theme.id}` : '/api/settings/themes', {
    method: isUpdate ? 'PUT' : 'POST',
    body: JSON.stringify({
      name: theme.name.trim(),
      style_type: theme.style_type,
      config: theme.config,
    }),
  });
  return res.theme;
}

export async function deleteThemeRecord(theme) {
  return apiRequest(`/api/settings/themes/${theme.id}`, { method: 'DELETE' });
}

export async function uploadImageAsset(fileOrDataUrl, folder = 'uploads') {
  if (!fileOrDataUrl || typeof fileOrDataUrl !== 'string') {
    return { url: '', public_id: '', storage: '' };
  }
  if (!fileOrDataUrl.startsWith('data:')) {
    return { url: fileOrDataUrl, public_id: '', storage: '' };
  }
  const res = await apiRequest('/api/settings/upload', {
    method: 'POST',
    body: JSON.stringify({ dataUrl: fileOrDataUrl, folder }),
  });
  return {
    url: resolveAssetUrl(res.url),
    rawUrl: res.url,
    public_id: res.public_id || '',
    storage: res.storage || '',
  };
}

export async function uploadAssetToStorage(fileOrDataUrl, folder = 'uploads') {
  const res = await uploadImageAsset(fileOrDataUrl, folder);
  return res.url;
}

// ============================================================================
// EMPLOYEES & ATTENDANCE
// ============================================================================
export async function fetchEmployees() {
  const data = await apiRequest('/api/employees');
  return (data.employees || []).map((e) => ({ ...e, photo: resolveAssetUrl(e.photo) }));
}

export async function upsertEmployee(emp, isEdit) {
  const res = await apiRequest(isEdit ? `/api/employees/${emp.id}` : '/api/employees', {
    method: isEdit ? 'PUT' : 'POST',
    body: JSON.stringify(emp),
  });
  return { ...res.employee, photo: resolveAssetUrl(res.employee.photo) };
}

export async function deleteEmployeeById(emp) {
  return apiRequest(`/api/employees/${emp.id}`, { method: 'DELETE' });
}

export async function resignEmployeeById(empId, { resignationDate = '', note = '' } = {}) {
  return apiRequest(`/api/employees/${encodeURIComponent(empId)}/resign`, {
    method: 'POST',
    body: JSON.stringify({ resignationDate, note }),
  });
}

export async function fetchRetiredEmployees() {
  const data = await apiRequest('/api/employees/retired');
  return data.retired || [];
}

export async function fetchAttendance() {
  const data = await apiRequest('/api/attendance');
  return data.attendance || [];
}

export async function upsertAttendanceBatch(entries) {
  const res = await apiRequest('/api/attendance/batch', {
    method: 'POST',
    body: JSON.stringify({ entries }),
  });
  return res.attendance || [];
}

export async function submitSickLeaveRange({ empId, fromDate, toDate, reason = '', conflictMode = '' }) {
  try {
    return await apiRequest('/api/attendance/sick-leave-range', {
      method: 'POST',
      body: JSON.stringify({ empId, fromDate, toDate, reason, conflictMode }),
    });
  } catch (err) {
    err.conflicts = err?.data?.conflicts || [];
    throw err;
  }
}

export async function deleteAttendanceRecord(rec) {
  return apiRequest(`/api/attendance/${rec.id}`, { method: 'DELETE' });
}

export async function deleteAttendanceByEmpDate(empId, date) {
  return apiRequest(
    `/api/attendance/by-emp-date?empId=${encodeURIComponent(empId)}&date=${encodeURIComponent(date)}`,
    { method: 'DELETE' }
  );
}

// ============================================================================
// ROLES & PERMISSIONS
// ============================================================================
export async function fetchRolesAndPermissions() {
  return apiRequest('/api/roles');
}

export async function createCustomRole({ name, description }) {
  const res = await apiRequest('/api/roles', {
    method: 'POST',
    body: JSON.stringify({ name, description }),
  });
  return res.role;
}

export async function updateRoleDetails(roleId, { name, description }) {
  return apiRequest(`/api/roles/${roleId}`, {
    method: 'PUT',
    body: JSON.stringify({ name, description }),
  });
}

export async function deleteCustomRole(role) {
  return apiRequest(`/api/roles/${role.id}`, { method: 'DELETE' });
}

export async function saveRolePermissions(role, permissionIds) {
  if (role.is_super_admin) {
    throw new Error('Super Admin role permissions cannot be modified.');
  }
  return apiRequest(`/api/roles/${role.id}/permissions`, {
    method: 'PUT',
    body: JSON.stringify({ permissionIds }),
  });
}

// ============================================================================
// USER MANAGEMENT
// ============================================================================
export async function fetchUsersSummary() {
  return apiRequest('/api/users/summary');
}

export async function fetchAdminsList() {
  const res = await apiRequest('/api/users/admins');
  return res.admins || [];
}

export async function invokeAdminUsers(payload) {
  const action = payload?.action;
  if (action === 'list_users') {
    return apiRequest('/api/users');
  }
  if (action === 'create_user') {
    return apiRequest('/api/users', { method: 'POST', body: JSON.stringify(payload) });
  }
  if (action === 'update_user') {
    return apiRequest(`/api/users/${payload.user_id}`, { method: 'PUT', body: JSON.stringify(payload) });
  }
  if (action === 'toggle_status') {
    return apiRequest(`/api/users/${payload.user_id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: payload.status }),
    });
  }
  if (action === 'reset_password') {
    return apiRequest(`/api/users/${payload.user_id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ password: payload.password }),
    });
  }
  if (action === 'delete_user') {
    return apiRequest(`/api/users/${payload.user_id}`, { method: 'DELETE' });
  }
  throw new Error(`Unknown user action: ${action}`);
}

// ============================================================================
// ACTIVITY LOGS
// ============================================================================
export async function fetchActivityLogs({ moduleFilter = '', usernameFilter = '', limit = 250 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (moduleFilter) params.set('module', moduleFilter);
  if (usernameFilter) params.set('username', usernameFilter);
  const res = await apiRequest(`/api/logs?${params.toString()}`);
  return res.logs || [];
}

// ============================================================================
// EMPLOYEE ALLOCATION (SUPER ADMIN)
// ============================================================================
export async function fetchAllocations() {
  return apiRequest('/api/allocations');
}

export async function saveUserAllocations(userId, employeeIds) {
  return apiRequest(`/api/allocations/user/${encodeURIComponent(userId)}`, {
    method: 'PUT',
    body: JSON.stringify({ employeeIds }),
  });
}

export async function assignOrTransferEmployees({ userId, employeeIds, transfer = false, updateSite = false, site = '' }) {
  return apiRequest('/api/allocations/assign', {
    method: 'POST',
    body: JSON.stringify({ userId, employeeIds, transfer, updateSite, site }),
  });
}

export async function unallocateEmployee(userId, employeeId) {
  return apiRequest(
    `/api/allocations?userId=${encodeURIComponent(userId)}&employeeId=${encodeURIComponent(employeeId)}`,
    { method: 'DELETE' }
  );
}

// ============================================================================
// GOVERNMENT HOLIDAYS
// ============================================================================
export async function fetchHolidays({ month = '', site = '' } = {}) {
  const params = new URLSearchParams();
  if (month) params.set('month', month);
  if (site) params.set('site', site);
  const qs = params.toString();
  const res = await apiRequest(`/api/holidays${qs ? `?${qs}` : ''}`);
  return res.holidays || [];
}

export async function createHoliday({ date, name, site }) {
  const res = await apiRequest('/api/holidays', {
    method: 'POST',
    body: JSON.stringify({ date, name, site }),
  });
  return res.holiday;
}

export async function updateHoliday(id, { date, name, site }) {
  const res = await apiRequest(`/api/holidays/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ date, name, site }),
  });
  return res.holiday;
}

export async function deleteHoliday(id) {
  return apiRequest(`/api/holidays/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ============================================================================
// PERMANENT QR CODE SELF-REGISTRATION (SUPER ADMIN + PUBLIC ONBOARDING)
// ============================================================================
export async function fetchQrConfig() {
  return apiRequest('/api/qr/config');
}

export async function saveQrConfig(config) {
  const res = await apiRequest('/api/qr/config', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
  return res.qr_config;
}

export async function regenerateQrToken() {
  const res = await apiRequest('/api/qr/regenerate', { method: 'POST' });
  return res.qr_config;
}

export async function fetchPublicQrData(token) {
  return apiRequest(
    `/api/qr/public/${encodeURIComponent(token)}`,
    {},
    { skipAuth: true, timeoutMs: AUTH_TIMEOUT_MS, retries: 1 }
  );
}

export async function submitPublicQrEmployee(token, payload) {
  return apiRequest(
    `/api/qr/public/${encodeURIComponent(token)}/submit`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { skipAuth: true, timeoutMs: AUTH_TIMEOUT_MS, retries: 0 }
  );
}

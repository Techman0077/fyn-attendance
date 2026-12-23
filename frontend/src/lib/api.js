import {
  DEFAULT_BRANDING,
  DEFAULT_COLORS,
  DEFAULT_LOGIN_CONFIG,
  DEFAULT_MENU_CONFIG,
  DEFAULT_SYSTEM_CONFIG,
} from './themes.js';

const TOKEN_KEY = 'ams_jwt_token';
const API_BASE = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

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
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/') && API_BASE) return `${API_BASE}${url}`;
  return url;
}

async function apiRequest(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ============================================================================
// AUTHENTICATION & BOOTSTRAP
// ============================================================================
export async function fetchPublicBootstrap() {
  try {
    const data = await apiRequest('/api/auth/bootstrap');
    return {
      branding: { ...DEFAULT_BRANDING, ...(data.branding || {}) },
      colors: { ...DEFAULT_COLORS, ...(data.colors || {}) },
      login_config: { ...DEFAULT_LOGIN_CONFIG, ...(data.login_config || {}) },
      active_theme_id: data.active_theme_id || null,
      active_theme: data.active_theme || null,
    };
  } catch {
    return {
      branding: DEFAULT_BRANDING,
      colors: DEFAULT_COLORS,
      login_config: DEFAULT_LOGIN_CONFIG,
      active_theme_id: null,
      active_theme: null,
    };
  }
}

export async function signInWithUsername(username, password) {
  const cleanUsername = String(username || '').trim().toLowerCase();
  if (!cleanUsername || !password) {
    throw new Error('Username and password are required.');
  }
  const data = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: cleanUsername, password }),
  });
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
      branding: { ...DEFAULT_BRANDING, ...(s.branding || {}) },
      colors: { ...DEFAULT_COLORS, ...(s.colors || {}) },
      login_config: { ...DEFAULT_LOGIN_CONFIG, ...(s.login_config || {}) },
      menu_config: Array.isArray(s.menu_config) && s.menu_config.length ? s.menu_config : DEFAULT_MENU_CONFIG,
      system_config: { ...DEFAULT_SYSTEM_CONFIG, ...(s.system_config || {}) },
      active_theme_id: s.active_theme_id || null,
    },
    themes: data.themes || [],
  };
}

export async function updateAppSettings(patch, auditAction = 'Settings Updated', auditModule = 'System Settings') {
  return apiRequest('/api/settings', {
    method: 'PUT',
    body: JSON.stringify({ patch, auditAction, auditModule }),
  });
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
  const token = getAuthToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/attendance/sick-leave-range`, {
    credentials: 'include',
    method: 'POST',
    headers,
    body: JSON.stringify({ empId, fromDate, toDate, reason, conflictMode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.conflicts = data?.conflicts || [];
    throw err;
  }
  return data;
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
  const res = await fetch(`${API_BASE}/api/qr/public/${encodeURIComponent(token)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Could not load registration form (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function submitPublicQrEmployee(token, payload) {
  const res = await fetch(`${API_BASE}/api/qr/public/${encodeURIComponent(token)}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Registration failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

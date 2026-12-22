import { useState, useEffect, useCallback } from 'react';
import {
  fetchActivityLogs,
  fetchRolesAndPermissions,
  invokeAdminUsers,
} from '../lib/api.js';
import { hasPerm } from '../lib/permissions.js';
import AdminDashboard from './admin/AdminDashboard.jsx';
import UserManagement from './admin/UserManagement.jsx';
import RolesPermissions from './admin/RolesPermissions.jsx';
import WebsiteCustomization from './admin/WebsiteCustomization.jsx';
import ThemeManagement from './admin/ThemeManagement.jsx';
import BrandingLoginCustomization from './admin/BrandingLoginCustomization.jsx';
import MenuManagement from './admin/MenuManagement.jsx';
import SystemSettings from './admin/SystemSettings.jsx';
import ActivityLogs from './admin/ActivityLogs.jsx';
import EmployeeAllocation from './admin/EmployeeAllocation.jsx';
import QrCodeManager from './admin/QrCodeManager.jsx';
import { ShieldIcon } from './Icons.jsx';

const TABS = [
  { key: 'overview', label: 'A. Admin Dashboard', perm: 'superadmin.access' },
  { key: 'users', label: 'B. User Management', perm: 'users.view' },
  { key: 'allocation', label: 'C. Employee Allocation', superAdminOnly: true },
  { key: 'qrcode', label: 'D. Permanent QR Code', superAdminOnly: true },
  { key: 'roles', label: 'E. Roles & Permissions', perm: 'roles.view' },
  { key: 'website', label: 'F. Website Customization', perm: 'customization.access' },
  { key: 'themes', label: 'G. Theme Management', perm: 'themes.access' },
  { key: 'branding', label: 'H. Logo & Login Page', perm: 'customization.access' },
  { key: 'menus', label: 'I. Menu Management', perm: 'settings.access' },
  { key: 'system', label: 'J. System Settings', perm: 'settings.access' },
  { key: 'logs', label: 'K. Activity Logs', perm: 'superadmin.access' },
];

export default function SuperAdminPanel({
  access,
  employees,
  attendance,
  settings,
  themes,
  activeTheme,
  onPreviewTheme,
  onRefreshApp,
}) {
  const [tab, setTab] = useState('overview');
  const [users, setUsers] = useState([]);
  const [rolesData, setRolesData] = useState({ roles: [], permissions: [], rolePermissions: [] });
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const [rp, logsRes, usersRes] = await Promise.all([
        fetchRolesAndPermissions(),
        fetchActivityLogs({ limit: 250 }).catch(() => []),
        invokeAdminUsers({ action: 'list_users' }).catch(() => ({ users: [] })),
      ]);
      setRolesData(rp);
      setLogs(logsRes || []);
      setUsers(usersRes?.users || []);
    } catch (error) {
      setErr(error?.message || 'Could not load Super Admin data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const reloadAll = async () => {
    await Promise.all([loadAdminData(), onRefreshApp?.()]);
  };

  if (!access?.is_super_admin && !hasPerm(access, 'superadmin.access')) {
    return (
      <div className="panel">
        <div className="alert">
          <strong>Access Denied:</strong> Only the Super Admin can access the Super Admin Panel.
        </div>
      </div>
    );
  }

  const allowedTabs = TABS.filter((t) => {
    if (t.superAdminOnly) return Boolean(access?.is_super_admin);
    return hasPerm(access, t.perm);
  });

  return (
    <div>
      <div className="bar">
        <h2 className="title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldIcon size={22} /> Super Admin Panel
        </h2>
        <button type="button" className="btn-sm" onClick={reloadAll} disabled={loading}>
          {loading ? 'Refreshing...' : 'Refresh All'}
        </button>
      </div>

      <div className="panel" style={{ padding: 12 }}>
        <div className="admin-subnav" role="tablist">
          {allowedTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={tab === t.key ? 'tab-btn active btn-sm' : 'tab-btn btn-sm'}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {err && <div className="alert">{err}</div>}

      {tab === 'overview' && (
        <AdminDashboard
          users={users}
          roles={rolesData.roles}
          employees={employees}
          attendance={attendance}
          logs={logs}
          activeTheme={activeTheme}
          onNavigateTab={setTab}
        />
      )}
      {tab === 'users' && (
        <UserManagement
          users={users}
          roles={rolesData.roles}
          employees={employees}
          access={access}
          onReload={reloadAll}
        />
      )}
      {tab === 'allocation' && access?.is_super_admin && (
        <EmployeeAllocation onReload={reloadAll} />
      )}
      {tab === 'qrcode' && access?.is_super_admin && (
        <QrCodeManager />
      )}
      {tab === 'roles' && (
        <RolesPermissions
          roles={rolesData.roles}
          permissions={rolesData.permissions}
          rolePermissions={rolesData.rolePermissions}
          onReload={reloadAll}
        />
      )}
      {tab === 'website' && (
        <WebsiteCustomization settings={settings} onReload={reloadAll} />
      )}
      {tab === 'themes' && (
        <ThemeManagement
          themes={themes}
          activeThemeId={settings?.active_theme_id}
          onPreviewTheme={onPreviewTheme}
          onReload={reloadAll}
        />
      )}
      {tab === 'branding' && (
        <BrandingLoginCustomization settings={settings} onReload={reloadAll} />
      )}
      {tab === 'menus' && (
        <MenuManagement settings={settings} roles={rolesData.roles} onReload={reloadAll} />
      )}
      {tab === 'system' && (
        <SystemSettings settings={settings} onReload={reloadAll} />
      )}
      {tab === 'logs' && (
        <ActivityLogs
          logs={logs}
          onRefresh={async () => setLogs(await fetchActivityLogs({ limit: 250 }))}
        />
      )}
    </div>
  );
}

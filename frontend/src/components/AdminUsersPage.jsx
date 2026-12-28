import { useState, useEffect, useCallback } from 'react';
import { fetchRolesAndPermissions, invokeAdminUsers } from '../lib/api.js';
import UserManagement from './admin/UserManagement.jsx';

export default function AdminUsersPage({ access, employees = [], onRefreshApp }) {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const [usersRes, rolesRes] = await Promise.all([
        invokeAdminUsers({ action: 'list_users' }),
        fetchRolesAndPermissions(),
      ]);
      setUsers(usersRes?.users || []);
      setRoles(rolesRes?.roles || []);
    } catch (error) {
      setErr(error?.message || 'Could not load user accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const reloadAll = async () => {
    await Promise.all([load(), onRefreshApp?.()]);
  };

  if (!access?.is_super_admin && !access?.is_admin && access?.role?.slug !== 'admin') {
    return (
      <div className="panel">
        <div className="alert">Access denied: only Admin or Super Admin can manage user accounts.</div>
      </div>
    );
  }

  return (
    <div>
      <div className="bar">
        <h2 className="title">User Management</h2>
        <button type="button" className="btn-sm" onClick={reloadAll} disabled={loading}>
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>
      {err && <div className="alert">{err}</div>}
      <UserManagement
        users={users}
        roles={roles}
        employees={employees}
        access={access}
        onReload={reloadAll}
      />
    </div>
  );
}

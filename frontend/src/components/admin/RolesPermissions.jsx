import { useState, useEffect } from 'react';
import {
  createCustomRole,
  updateRoleDetails,
  deleteCustomRole,
  saveRolePermissions,
} from '../../lib/api.js';
import { PERMISSION_GROUPS } from '../../lib/permissions.js';
import { CheckIcon, CloseIcon, EditIcon, TrashIcon } from '../Icons.jsx';

export default function RolesPermissions({ roles, permissions, rolePermissions, onReload }) {
  const [selectedRoleId, setSelectedRoleId] = useState(roles[0]?.id || '');
  const [checkedIds, setCheckedIds] = useState(new Set());
  const [roleModal, setRoleModal] = useState(null); // { mode: 'create' | 'edit', role? }
  const [roleForm, setRoleForm] = useState({ name: '', description: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const selectedRole = roles.find((r) => r.id === selectedRoleId) || roles[0] || null;
  const permByKey = new Map(permissions.map((p) => [p.key, p]));

  useEffect(() => {
    if (!selectedRole) return;
    if (!roles.some((r) => r.id === selectedRoleId)) {
      setSelectedRoleId(selectedRole.id);
    }
    if (selectedRole.is_super_admin) {
      setCheckedIds(new Set(permissions.map((p) => p.id)));
      return;
    }
    const ids = rolePermissions
      .filter((rp) => rp.role_id === selectedRole.id)
      .map((rp) => rp.permission_id);
    setCheckedIds(new Set(ids));
  }, [selectedRoleId, roles, permissions, rolePermissions]);

  const togglePerm = (permId) => {
    if (selectedRole?.is_super_admin) return;
    setMsg('');
    setErr('');
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(permId)) next.delete(permId);
      else next.add(permId);
      return next;
    });
  };

  const toggleGroup = (items) => {
    if (selectedRole?.is_super_admin) return;
    const ids = items.map((i) => permByKey.get(i.key)?.id).filter(Boolean);
    const allChecked = ids.every((id) => checkedIds.has(id));
    setCheckedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (allChecked ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  const handleSavePermissions = async () => {
    if (!selectedRole || selectedRole.is_super_admin) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await saveRolePermissions(selectedRole, Array.from(checkedIds));
      setMsg(`Saved permissions for "${selectedRole.name}".`);
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to update permissions.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRole = async (e) => {
    e.preventDefault();
    setErr('');
    if (!roleForm.name.trim()) return setErr('Role name is required.');
    setBusy(true);
    try {
      if (roleModal.mode === 'create') {
        const created = await createCustomRole(roleForm);
        setSelectedRoleId(created.id);
        setMsg(`Created custom role "${created.name}".`);
      } else {
        await updateRoleDetails(roleModal.role.id, roleForm);
        setMsg(`Updated role "${roleForm.name}".`);
      }
      setRoleModal(null);
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Role operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRole = async (role) => {
    if (!confirm(`Delete custom role "${role.name}"?`)) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await deleteCustomRole(role);
      setMsg(`Deleted role "${role.name}".`);
      setSelectedRoleId(roles.find((r) => r.id !== role.id)?.id || '');
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Cannot delete role (ensure no users are assigned to it).');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="roles-layout">
      <div className="panel">
        <div className="bar">
          <h3 style={{ margin: 0 }}>Roles</h3>
          <button
            type="button"
            className="primary btn-sm"
            onClick={() => {
              setRoleForm({ name: '', description: '' });
              setErr('');
              setRoleModal({ mode: 'create' });
            }}
          >
            + Custom Role
          </button>
        </div>

        <div className="role-list">
          {roles.map((r) => (
            <div
              key={r.id}
              className={`role-item ${selectedRole?.id === r.id ? 'active' : ''}`}
              onClick={() => { setSelectedRoleId(r.id); setMsg(''); setErr(''); }}
            >
              <div>
                <strong>{r.name}</strong>
                <div className="muted" style={{ fontSize: 12 }}>
                  {r.is_super_admin ? 'Full System Control (Locked)' : r.is_system ? 'Default Role' : 'Custom Role'}
                </div>
              </div>
              {!r.is_system && !r.is_super_admin && (
                <div className="action-group" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="btn-xs"
                    onClick={() => {
                      setRoleForm({ name: r.name, description: r.description || '' });
                      setRoleModal({ mode: 'edit', role: r });
                    }}
                  >
                    <EditIcon size={12} />
                  </button>
                  <button type="button" className="btn-xs danger" onClick={() => handleDeleteRole(r)}>
                    <TrashIcon size={12} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        {selectedRole ? (
          <>
            <div className="bar">
              <div>
                <h3 style={{ margin: 0 }}>Permission Matrix — {selectedRole.name}</h3>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  {selectedRole.description || 'Configure exact module & action permissions enforced by Supabase RLS.'}
                </p>
              </div>
              {!selectedRole.is_super_admin && (
                <button type="button" className="primary btn-icon" disabled={busy} onClick={handleSavePermissions}>
                  <CheckIcon /> {busy ? 'Saving...' : 'Save Permissions'}
                </button>
              )}
            </div>

            {selectedRole.is_super_admin && (
              <div className="info-banner">
                Super Admin always retains all permissions. This protection is enforced in the database and cannot be bypassed.
              </div>
            )}
            {err && <div className="alert">{err}</div>}
            {msg && <div className="ok-banner">{msg}</div>}

            <div className="perm-groups">
              {PERMISSION_GROUPS.map((grp) => {
                const groupIds = grp.items.map((i) => permByKey.get(i.key)?.id).filter(Boolean);
                const allSelected = groupIds.length > 0 && groupIds.every((id) => checkedIds.has(id));
                return (
                  <div key={grp.module} className="perm-card">
                    <div className="perm-card-head">
                      <strong>{grp.module}</strong>
                      {!selectedRole.is_super_admin && (
                        <button type="button" className="btn-xs" onClick={() => toggleGroup(grp.items)}>
                          {allSelected ? 'Uncheck All' : 'Select All'}
                        </button>
                      )}
                    </div>
                    <div className="perm-checks">
                      {grp.items.map((item) => {
                        const perm = permByKey.get(item.key);
                        if (!perm) return null;
                        const checked = selectedRole.is_super_admin || checkedIds.has(perm.id);
                        return (
                          <label key={item.key} className="perm-check-row">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={selectedRole.is_super_admin}
                              onChange={() => togglePerm(perm.id)}
                            />
                            <span>{item.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <p className="empty">Select a role to view its permissions.</p>
        )}
      </div>

      {roleModal && (
        <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && setRoleModal(null)}>
          <div className="dialog" style={{ maxWidth: 460 }}>
            <div className="modal-head">
              <h3>{roleModal.mode === 'create' ? 'Create Custom Role' : 'Edit Role'}</h3>
              <button type="button" className="icon-close" onClick={() => setRoleModal(null)}>
                <CloseIcon size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveRole} className="form" style={{ gridTemplateColumns: '1fr' }}>
              <label>
                Role Name *
                <input
                  value={roleForm.name}
                  onChange={(e) => setRoleForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Site Coordinator"
                />
              </label>
              <label>
                Description
                <textarea
                  rows="2"
                  value={roleForm.description}
                  onChange={(e) => setRoleForm((p) => ({ ...p, description: e.target.value }))}
                />
              </label>
              {err && <div className="alert">{err}</div>}
              <div className="row-end">
                <button type="button" onClick={() => setRoleModal(null)}>Cancel</button>
                <button type="submit" className="primary" disabled={busy}>
                  {busy ? 'Saving...' : 'Save Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

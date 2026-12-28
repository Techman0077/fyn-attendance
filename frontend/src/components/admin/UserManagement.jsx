import { useState } from 'react';
import { invokeAdminUsers } from '../../lib/api.js';
import { CloseIcon, EditIcon, EyeIcon, KeyIcon, TrashIcon, UserPlusIcon } from '../Icons.jsx';

const emptyForm = {
  full_name: '',
  username: '',
  password: '',
  confirm_password: '',
  email: '',
  phone: '',
  assigned_site: '',
  owner_admin_id: '',
  employee_id: '',
  auto_allocate_site: true,
  role_id: '',
  status: 'active',
};

export default function UserManagement({ users, roles, employees = [], access, onReload }) {
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modal, setModal] = useState(null); // { mode: 'create' | 'edit' | 'view' | 'reset', user? }
  const [form, setForm] = useState(emptyForm);
  const [resetPw, setResetPw] = useState({ password: '', confirm: '' });
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const isCallerSuperAdmin = Boolean(access?.is_super_admin);
  const isCallerAdmin = Boolean(!isCallerSuperAdmin && (access?.is_admin || access?.role?.slug === 'admin'));
  const callerId = access?.profile?.id;

  const getUserRole = (u) => u.user_roles?.[0]?.roles || null;
  const adminAccounts = isCallerSuperAdmin
    ? users.filter((u) => !u.is_super_admin && (u.is_admin || getUserRole(u)?.slug === 'admin'))
    : [];

  const availableSites = Array.from(
    new Map(
      [
        ...employees.map((e) => String(e.site || '').trim()),
        ...users.map((u) => String(u.assigned_site || '').trim()),
      ]
        .filter(Boolean)
        .map((s) => [s.toLowerCase(), s])
    ).values()
  ).sort((a, b) => a.localeCompare(b));

  const siteEmpCount = (siteName) => {
    const key = String(siteName || '').trim().toLowerCase();
    if (!key) return 0;
    return employees.filter((e) => String(e.site || '').trim().toLowerCase() === key).length;
  };

  const filtered = users.filter((u) => {
    const r = getUserRole(u);
    const hay = `${u.full_name} ${u.username} ${u.email || ''} ${u.phone || ''} ${u.assigned_site || ''} ${r?.name || ''}`.toLowerCase();
    if (q && !hay.includes(q.toLowerCase())) return false;
    if (roleFilter && r?.id !== roleFilter) return false;
    if (statusFilter && u.status !== statusFilter) return false;
    return true;
  });

  const selectableRoles = roles.filter((r) => {
    if (isCallerSuperAdmin) return true;
    return !r.is_super_admin && r.slug !== 'super_admin' && r.slug !== 'admin';
  });

  const openCreate = () => {
    const defaultRole =
      selectableRoles.find((r) => r.slug === 'employee') ||
      selectableRoles.find((r) => !r.is_super_admin && r.slug !== 'admin') ||
      selectableRoles[0];
    setForm({
      ...emptyForm,
      assigned_site: isCallerAdmin ? (access?.profile?.assigned_site || '') : '',
      owner_admin_id: isCallerAdmin ? callerId : '',
      role_id: defaultRole?.id || '',
    });
    setErr('');
    setMsg('');
    setModal({ mode: 'create' });
  };

  const openEdit = (u) => {
    const r = getUserRole(u);
    setForm({
      full_name: u.full_name || '',
      username: u.username || '',
      password: '',
      confirm_password: '',
      email: u.email || '',
      phone: u.phone || '',
      assigned_site: u.assigned_site || '',
      owner_admin_id: u.owner_admin_id || '',
      employee_id: u.employee_id || '',
      auto_allocate_site: isCallerSuperAdmin && Boolean(u.assigned_site) && (u.allocated_count ?? 0) === 0,
      role_id: r?.id || '',
      status: u.status || 'active',
    });
    setErr('');
    setMsg('');
    setModal({ mode: 'edit', user: u });
  };

  const handleCreateOrEdit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!form.full_name.trim()) return setErr('Full name is required.');
    if (!form.role_id) return setErr('Please select a role.');

    if (modal.mode === 'create') {
      if (!/^[a-z0-9._-]{3,32}$/.test(form.username.trim().toLowerCase())) {
        return setErr('Username must be 3-32 characters using a-z, 0-9, ., _, or -.');
      }
      if (form.password.length < 6) return setErr('Password must be at least 6 characters.');
      if (form.password !== form.confirm_password) return setErr('Passwords do not match.');
    }

    setBusy(true);
    try {
      if (modal.mode === 'create') {
        const res = await invokeAdminUsers({
          action: 'create_user',
          full_name: form.full_name.trim(),
          username: form.username.trim().toLowerCase(),
          password: form.password,
          email: form.email.trim(),
          phone: form.phone.trim(),
          assigned_site: form.assigned_site.trim(),
          owner_admin_id: isCallerSuperAdmin ? (form.owner_admin_id || '') : undefined,
          employee_id: form.employee_id || '',
          auto_allocate_site: isCallerSuperAdmin && form.auto_allocate_site,
          role_id: form.role_id,
          status: form.status,
        });
        const allocText = !form.employee_id && isCallerSuperAdmin && form.assigned_site.trim() && form.auto_allocate_site
          ? ` (${res?.allocated_count ?? 0} employee(s) allocated from "${form.assigned_site.trim()}")`
          : '';
        setMsg(`Account "${form.username.trim().toLowerCase()}" created successfully${allocText}.`);
      } else {
        const res = await invokeAdminUsers({
          action: 'update_user',
          user_id: modal.user.id,
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          assigned_site: form.assigned_site.trim(),
          owner_admin_id: isCallerSuperAdmin ? (form.owner_admin_id || '') : undefined,
          auto_allocate_site: isCallerSuperAdmin && form.auto_allocate_site,
          role_id: form.role_id,
          status: form.status,
        });
        const allocText = isCallerSuperAdmin && form.assigned_site.trim() && form.auto_allocate_site
          ? ` (${res?.allocated_count ?? 0} employee(s) synced from "${form.assigned_site.trim()}")`
          : '';
        setMsg(`Account "${modal.user.username}" updated successfully${allocText}.`);
      }
      setModal(null);
      await onReload();
    } catch (error) {
      setErr(error?.message || 'User operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (u) => {
    setErr('');
    setMsg('');
    const nextStatus = u.status === 'active' ? 'inactive' : 'active';
    setBusy(true);
    try {
      await invokeAdminUsers({ action: 'toggle_status', user_id: u.id, status: nextStatus });
      setMsg(`User "${u.username}" is now ${nextStatus}.`);
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Could not update status.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setErr('');
    if (resetPw.password.length < 6) return setErr('Password must be at least 6 characters.');
    if (resetPw.password !== resetPw.confirm) return setErr('Passwords do not match.');
    setBusy(true);
    try {
      await invokeAdminUsers({
        action: 'reset_password',
        user_id: modal.user.id,
        password: resetPw.password,
      });
      setMsg(`Password reset for "${modal.user.username}".`);
      setModal(null);
      setResetPw({ password: '', confirm: '' });
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (u) => {
    if (!confirm(`Delete user "${u.full_name}" (${u.username})? This cannot be undone.`)) return;
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      await invokeAdminUsers({ action: 'delete_user', user_id: u.id });
      setMsg(`User "${u.username}" deleted.`);
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Could not delete user.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="panel">
        <div className="bar">
          <div>
            <h3 style={{ margin: 0 }}>{isCallerSuperAdmin ? 'User & Admin Management' : 'User Management (My Team)'}</h3>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {isCallerSuperAdmin
                ? 'Manage Admin and User accounts, assign owners & roles, reset passwords, and control status.'
                : 'Create and manage employee login accounts assigned to you. Reset passwords for your assigned users.'}
            </p>
          </div>
          <button type="button" className="primary btn-icon" onClick={openCreate}>
            <UserPlusIcon /> Create User
          </button>
        </div>

        <div className="form" style={{ marginTop: 12 }}>
          <label>
            Search Users
            <input
              placeholder="Search by name, username, email, phone..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <label>
            Filter by Role
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">All Roles</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          <label>
            Filter by Status
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </div>

        {err && !modal && <div className="alert">{err}</div>}
        {msg && <div className="ok-banner">{msg}</div>}
      </div>

      <div className="panel tablewrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Employee ID</th>
              <th>Username</th>
              <th>Role</th>
              <th>Assigned Admin</th>
              <th>Site</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((u) => {
              const role = getUserRole(u);
              const isProtected = u.is_initial_super_admin || u.id === callerId;
              return (
                <tr key={u.id}>
                  <td>
                    <strong>{u.full_name}</strong>
                    {u.is_initial_super_admin && <span className="emp-code-badge" style={{ marginLeft: 6 }}>Initial SA</span>}
                  </td>
                  <td>{u.employee_code ? <strong>{u.employee_code}</strong> : '-'}</td>
                  <td><code>{u.username}</code></td>
                  <td>
                    <span className={`tag ${u.is_super_admin ? 'holiday' : (u.is_admin ? 'present' : 'future-pill')}`}>
                      {role?.name || 'Unassigned'}
                    </span>
                  </td>
                  <td>{u.is_super_admin || u.is_admin ? '-' : (u.owner_admin_name || '-')}</td>
                  <td>{u.assigned_site ? <span className="tag holiday">{u.assigned_site}</span> : '-'}</td>
                  <td>
                    <span className={`tag ${u.status === 'active' ? 'present' : 'absent'}`}>
                      {u.status === 'active' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="actions">
                    <div className="action-group">
                      <button
                        type="button"
                        className="btn-sm btn-icon"
                        onClick={() => { setErr(''); setModal({ mode: 'view', user: u }); }}
                      >
                        <EyeIcon size={14} /> View
                      </button>
                      <button type="button" className="btn-sm btn-icon" onClick={() => openEdit(u)}>
                        <EditIcon size={14} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn-sm btn-icon"
                        onClick={() => { setErr(''); setResetPw({ password: '', confirm: '' }); setModal({ mode: 'reset', user: u }); }}
                      >
                        <KeyIcon size={14} /> Reset PW
                      </button>
                      {!isProtected && (
                        <>
                          <button
                            type="button"
                            className="btn-sm"
                            disabled={busy}
                            onClick={() => handleToggleStatus(u)}
                          >
                            {u.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                          {isCallerSuperAdmin && (
                            <button
                              type="button"
                              className="btn-sm btn-icon danger"
                              disabled={busy}
                              onClick={() => handleDelete(u)}
                            >
                              <TrashIcon size={14} /> Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!filtered.length && (
              <tr>
                <td colSpan="8" className="empty">No users match your filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Modal */}
      {(modal?.mode === 'create' || modal?.mode === 'edit') && (
        <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && setModal(null)}>
          <div className="dialog">
            <div className="modal-head">
              <h3>{modal.mode === 'create' ? 'Create New User' : `Edit User: ${modal.user.username}`}</h3>
              <button type="button" className="icon-close" onClick={() => setModal(null)}>
                <CloseIcon size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateOrEdit}>
              <div className="form">
                <label>
                  Full Name *
                  <input value={form.full_name} onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))} />
                </label>
                <label>
                  Username *
                  <input
                    value={form.username}
                    disabled={modal.mode === 'edit'}
                    onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
                    placeholder="lowercase e.g. john.doe"
                  />
                </label>
                {modal.mode === 'create' && (
                  <>
                    <label>
                      Password *
                      <input
                        type="password"
                        value={form.password}
                        onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                      />
                    </label>
                    <label>
                      Confirm Password *
                      <input
                        type="password"
                        value={form.confirm_password}
                        onChange={(e) => setForm((p) => ({ ...p, confirm_password: e.target.value }))}
                      />
                    </label>
                  </>
                )}
                <label>
                  Email (optional)
                  <input type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} />
                </label>
                <label>
                  Phone Number (optional)
                  <input type="tel" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} />
                </label>
                <label>
                  Assigned Warehouse / Site
                  <input
                    list="fynsea-site-options"
                    placeholder="e.g. RUKMENDRA"
                    value={form.assigned_site}
                    onChange={(e) => {
                      const nextSite = e.target.value;
                      const savedSite = String(modal?.user?.assigned_site || '').trim().toLowerCase();
                      const changed = nextSite.trim().toLowerCase() !== savedSite;
                      setForm((p) => ({
                        ...p,
                        assigned_site: nextSite,
                        auto_allocate_site: modal?.mode === 'create' ? true : (changed ? true : p.auto_allocate_site),
                      }));
                    }}
                  />
                  <datalist id="fynsea-site-options">
                    {availableSites.map((s) => <option key={s} value={s} />)}
                  </datalist>
                  {form.assigned_site.trim() && (
                    <small className="muted">
                      Matching employees in "{form.assigned_site.trim()}": <strong>{siteEmpCount(form.assigned_site)}</strong>
                    </small>
                  )}
                </label>
                {modal.mode === 'create' && employees.length > 0 && (
                  <label className="full">
                    Link to Employee Record (optional)
                    <select
                      value={form.employee_id}
                      onChange={(e) => {
                        const empId = e.target.value;
                        const emp = employees.find((x) => x.id === empId);
                        setForm((p) => ({
                          ...p,
                          employee_id: empId,
                          full_name: emp ? emp.name : p.full_name,
                          assigned_site: emp?.site || p.assigned_site,
                          username: !p.username && emp?.code ? emp.code.toLowerCase() : p.username,
                          phone: emp?.contact || p.phone,
                        }));
                      }}
                    >
                      <option value="">-- Standalone Account (not linked) --</option>
                      {employees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.code} - {e.name}{e.site ? ` (${e.site})` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {isCallerSuperAdmin && adminAccounts.length > 0 && modal.user?.hierarchy_level !== 'super_admin' && modal.user?.hierarchy_level !== 'admin' && (
                  <label>
                    Assigned Admin (Owner)
                    <select
                      value={form.owner_admin_id}
                      onChange={(e) => setForm((p) => ({ ...p, owner_admin_id: e.target.value }))}
                    >
                      <option value="">-- None / Direct --</option>
                      {adminAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.full_name} ({a.username}){a.assigned_site ? ` • ${a.assigned_site}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {isCallerSuperAdmin && form.assigned_site.trim() && (
                  <label className="perm-check-row full">
                    <input
                      type="checkbox"
                      checked={Boolean(form.auto_allocate_site)}
                      onChange={(e) => setForm((p) => ({ ...p, auto_allocate_site: e.target.checked }))}
                    />
                    Automatically allocate all <strong>{siteEmpCount(form.assigned_site)}</strong> employee(s) from <strong>"{form.assigned_site.trim()}"</strong> to this account
                  </label>
                )}
                <label>
                  Select Role *
                  <select
                    value={form.role_id}
                    disabled={modal.user?.is_initial_super_admin || (!isCallerSuperAdmin && modal.mode === 'edit')}
                    onChange={(e) => setForm((p) => ({ ...p, role_id: e.target.value }))}
                  >
                    <option value="">Choose role</option>
                    {selectableRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </label>
                <label>
                  Account Status *
                  <select
                    value={form.status}
                    disabled={modal.user?.is_initial_super_admin || modal.user?.id === callerId}
                    onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
              </div>
              {err && <div className="alert">{err}</div>}
              <div className="row-end">
                <button type="button" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="primary" disabled={busy}>
                  {busy ? 'Saving...' : modal.mode === 'create' ? 'Create User' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View User Modal */}
      {modal?.mode === 'view' && (
        <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && setModal(null)}>
          <div className="dialog" style={{ maxWidth: 560 }}>
            <div className="modal-head">
              <h3>User Details</h3>
              <button type="button" className="icon-close" onClick={() => setModal(null)}>
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="detail-grid">
              <div className="detail-item"><span>Full Name</span><strong>{modal.user.full_name}</strong></div>
              <div className="detail-item"><span>Username</span><strong>{modal.user.username}</strong></div>
              <div className="detail-item"><span>Role</span><strong>{getUserRole(modal.user)?.name || '-'}</strong></div>
              <div className="detail-item"><span>Status</span><strong>{modal.user.status}</strong></div>
              <div className="detail-item"><span>Email</span><strong>{modal.user.email || '-'}</strong></div>
              <div className="detail-item"><span>Phone</span><strong>{modal.user.phone || '-'}</strong></div>
              <div className="detail-item"><span>Assigned Site</span><strong>{modal.user.assigned_site || '-'}</strong></div>
              <div className="detail-item"><span>Allocated Employees</span><strong>{modal.user.is_super_admin ? 'All Employees' : (modal.user.allocated_count ?? 0)}</strong></div>
              <div className="detail-item full">
                <span>Created At</span>
                <strong>{new Date(modal.user.created_at).toLocaleString()}</strong>
              </div>
            </div>
            <div className="row-end">
              <button type="button" onClick={() => setModal(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {modal?.mode === 'reset' && (
        <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && setModal(null)}>
          <div className="dialog" style={{ maxWidth: 440 }}>
            <div className="modal-head">
              <h3>Reset Password — {modal.user.username}</h3>
              <button type="button" className="icon-close" onClick={() => setModal(null)}>
                <CloseIcon size={18} />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="form" style={{ gridTemplateColumns: '1fr' }}>
              <label>
                New Password (min 6 chars)
                <input
                  type="password"
                  value={resetPw.password}
                  onChange={(e) => setResetPw((p) => ({ ...p, password: e.target.value }))}
                />
              </label>
              <label>
                Confirm New Password
                <input
                  type="password"
                  value={resetPw.confirm}
                  onChange={(e) => setResetPw((p) => ({ ...p, confirm: e.target.value }))}
                />
              </label>
              {err && <div className="alert">{err}</div>}
              <div className="row-end">
                <button type="button" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="primary" disabled={busy}>
                  {busy ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

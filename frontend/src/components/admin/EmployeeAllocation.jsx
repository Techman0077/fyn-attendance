import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  fetchAllocations,
  saveUserAllocations,
  assignOrTransferEmployees,
} from '../../lib/api.js';
import { CheckIcon, UsersIcon } from '../Icons.jsx';

const normSite = (s) => String(s || '').trim().toLowerCase();

export default function EmployeeAllocation({ onReload }) {
  const [data, setData] = useState({ allocations: [], users: [], employees: [], sites: [] });
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedEmpIds, setSelectedEmpIds] = useState(new Set());
  const [q, setQ] = useState('');
  const [siteFilter, setSiteFilter] = useState('');
  const [allocFilter, setAllocFilter] = useState('all'); // 'all' | 'mine' | 'unallocated' | 'others'
  const [updateSiteOnTransfer, setUpdateSiteOnTransfer] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const loadData = useCallback(async (preferredUserId = '') => {
    setLoading(true);
    setErr('');
    try {
      const res = await fetchAllocations();
      const users = res.users || [];
      const allocs = res.allocations || [];
      const sites = res.sites || [];
      setData({
        allocations: allocs,
        users,
        employees: res.employees || [],
        sites,
      });

      const currentId = preferredUserId || selectedUserId;
      const targetUser = (currentId && users.find((u) => u.id === currentId))
        || users.find((u) => !u.is_super_admin)
        || users[0]
        || null;

      if (targetUser) {
        setSelectedUserId(targetUser.id);
        const assigned = allocs.filter((a) => a.user_id === targetUser.id).map((a) => a.employee_id);
        setSelectedEmpIds(new Set(assigned));
        // Auto-filter to the user's assigned client site on initial load so other clients don't clutter the list
        if (!preferredUserId && targetUser.assigned_site && !targetUser.is_super_admin) {
          const matchedSite = sites.find((s) => normSite(s) === normSite(targetUser.assigned_site)) || targetUser.assigned_site;
          setSiteFilter(matchedSite);
        }
      }
    } catch (error) {
      setErr(error?.message || 'Could not load employee allocations.');
    } finally {
      setLoading(false);
    }
  }, [selectedUserId]);

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectUser = (userId) => {
    setSelectedUserId(userId);
    setErr('');
    setMsg('');
    const targetUser = data.users.find((u) => u.id === userId);
    const assigned = data.allocations.filter((a) => a.user_id === userId).map((a) => a.employee_id);
    setSelectedEmpIds(new Set(assigned));
    // Auto-filter employee table to the selected user's assigned client site (if set)
    if (targetUser && targetUser.assigned_site && !targetUser.is_super_admin) {
      const matchedSite = data.sites.find((s) => normSite(s) === normSite(targetUser.assigned_site)) || targetUser.assigned_site;
      setSiteFilter(matchedSite);
    } else {
      setSiteFilter('');
    }
  };

  const selectedUser = data.users.find((u) => u.id === selectedUserId) || null;

  const ownersByEmpId = useMemo(() => {
    const map = new Map();
    const userById = new Map(data.users.map((u) => [u.id, u]));
    for (const a of data.allocations) {
      if (!map.has(a.employee_id)) map.set(a.employee_id, []);
      const u = userById.get(a.user_id);
      if (u) map.get(a.employee_id).push(u);
    }
    return map;
  }, [data.allocations, data.users]);

  const unallocatedCount = useMemo(() => {
    return data.employees.filter((e) => !ownersByEmpId.has(e.id)).length;
  }, [data.employees, ownersByEmpId]);

  const currentAssignedForUser = useMemo(() => {
    return new Set(
      data.allocations.filter((a) => a.user_id === selectedUserId).map((a) => a.employee_id)
    );
  }, [data.allocations, selectedUserId]);

  const filteredEmployees = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filterKey = normSite(siteFilter);
    return data.employees.filter((e) => {
      if (filterKey && normSite(e.site) !== filterKey) return false;
      const owners = ownersByEmpId.get(e.id) || [];
      const isMine = currentAssignedForUser.has(e.id);
      const hasOthers = owners.some((o) => o.id !== selectedUserId);
      if (allocFilter === 'mine' && !isMine) return false;
      if (allocFilter === 'unallocated' && owners.length > 0) return false;
      if (allocFilter === 'others' && !hasOthers) return false;
      if (needle) {
        const hay = `${e.code} ${e.name} ${e.designation} ${e.site}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [data.employees, q, siteFilter, allocFilter, ownersByEmpId, currentAssignedForUser, selectedUserId]);

  const toggleEmp = (empId) => {
    setMsg('');
    setErr('');
    setSelectedEmpIds((prev) => {
      const next = new Set(prev);
      if (next.has(empId)) next.delete(empId);
      else next.add(empId);
      return next;
    });
  };

  const selectFiltered = () => {
    setSelectedEmpIds((prev) => {
      const next = new Set(prev);
      filteredEmployees.forEach((e) => next.add(e.id));
      return next;
    });
  };

  const selectBySite = (site) => {
    const key = normSite(site);
    if (!key) return;
    setSelectedEmpIds((prev) => {
      const next = new Set(prev);
      data.employees.filter((e) => normSite(e.site) === key).forEach((e) => next.add(e.id));
      return next;
    });
  };

  const deselectFiltered = () => {
    setSelectedEmpIds((prev) => {
      const next = new Set(prev);
      filteredEmployees.forEach((e) => next.delete(e.id));
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedEmpIds(new Set());
  };

  const handleSaveAllocation = async () => {
    if (!selectedUser) return setErr('Select a user first.');
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const ids = [...selectedEmpIds];
      const res = await saveUserAllocations(selectedUser.id, ids);
      setMsg(`Saved allocation: ${res.allocated_count} employee(s) allocated to ${selectedUser.full_name} (${selectedUser.username}).`);
      await loadData(selectedUser.id);
      await onReload?.();
    } catch (error) {
      setErr(error?.message || 'Failed to save employee allocation.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransferSelected = async () => {
    if (!selectedUser) return setErr('Select a user first.');
    const ids = filteredEmployees.filter((e) => selectedEmpIds.has(e.id)).map((e) => e.id);
    const targetIds = ids.length ? ids : [...selectedEmpIds];
    if (!targetIds.length) return setErr('Check at least one employee to transfer.');

    const siteText = updateSiteOnTransfer && selectedUser.assigned_site
      ? ` and update their site to "${selectedUser.assigned_site}"`
      : '';
    if (!confirm(`Transfer ${targetIds.length} employee(s) exclusively to ${selectedUser.full_name}${siteText}? They will be removed from other users' allocations.`)) {
      return;
    }

    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await assignOrTransferEmployees({
        userId: selectedUser.id,
        employeeIds: targetIds,
        transfer: true,
        updateSite: updateSiteOnTransfer && Boolean(selectedUser.assigned_site),
        site: selectedUser.assigned_site || '',
      });
      setMsg(`Transferred ${res.assigned_count} employee(s) exclusively to ${selectedUser.full_name}. Total allocated: ${res.allocated_count}.`);
      await loadData(selectedUser.id);
      await onReload?.();
    } catch (error) {
      setErr(error?.message || 'Failed to transfer employees.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="panel">
        <div className="bar">
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <UsersIcon size={18} /> Employee Allocation &amp; Site-wise Access Control
            </h3>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Allocate specific employees to each user. Non-Super-Admin users can ONLY access their allocated employees across all APIs, dashboard, attendance, calendar, and reports.
            </p>
          </div>
          <button type="button" className="btn-sm" onClick={() => loadData(selectedUserId)} disabled={loading || busy}>
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>

        <div className="stats" style={{ marginTop: 12 }}>
          <div className="stat" style={{ borderTopColor: '#1d4ed8' }}>
            <span>Total Employees</span>
            <b style={{ color: '#1d4ed8' }}>{data.employees.length}</b>
          </div>
          <div className="stat" style={{ borderTopColor: '#16a34a' }}>
            <span>Checked for Selected User</span>
            <b style={{ color: '#16a34a' }}>{selectedEmpIds.size}</b>
          </div>
          <div className="stat" style={{ borderTopColor: '#d97706' }}>
            <span>Unallocated Employees</span>
            <b style={{ color: '#d97706' }}>{unallocatedCount}</b>
          </div>
          <div className="stat" style={{ borderTopColor: '#7c3aed' }}>
            <span>Active Warehouses / Sites</span>
            <b style={{ color: '#7c3aed' }}>{data.sites.length}</b>
          </div>
        </div>

        {err && <div className="alert">{err}</div>}
        {msg && <div className="ok-banner">{msg}</div>}
      </div>

      <div className="alloc-layout">
        {/* Left column: Users list */}
        <div className="panel alloc-users-panel">
          <h3 style={{ margin: '0 0 8px' }}>Select User</h3>
          <div className="role-list">
            {data.users.map((u) => {
              const isSelected = u.id === selectedUserId;
              return (
                <button
                  key={u.id}
                  type="button"
                  className={`role-item alloc-user-item ${isSelected ? 'active' : ''}`}
                  onClick={() => handleSelectUser(u.id)}
                >
                  <div style={{ textAlign: 'left', minWidth: 0 }}>
                    <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {u.full_name}
                    </strong>
                    <small className="muted" style={{ display: 'block' }}>
                      {u.username} • {u.role_name}
                    </small>
                    {u.assigned_site && (
                      <span className="tag holiday" style={{ marginTop: 4, fontSize: 11 }}>
                        {u.assigned_site}
                      </span>
                    )}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <span className={`tag ${u.is_super_admin ? 'present' : 'future-pill'}`}>
                      {u.is_super_admin ? 'All' : `${u.allocated_count}`}
                    </span>
                  </div>
                </button>
              );
            })}
            {!data.users.length && <p className="empty">No users found.</p>}
          </div>
        </div>

        {/* Right column: Employee selection */}
        <div className="panel" style={{ minWidth: 0 }}>
          {selectedUser ? (
            <>
              <div className="bar">
                <div>
                  <h3 style={{ margin: 0 }}>
                    Allocate to: {selectedUser.full_name} <span className="muted">({selectedUser.username})</span>
                  </h3>
                  <p className="muted" style={{ margin: '4px 0 0' }}>
                    Role: <strong>{selectedUser.role_name}</strong>
                    {selectedUser.assigned_site ? <> • Assigned Site: <strong>{selectedUser.assigned_site}</strong></> : null}
                    {selectedUser.is_super_admin ? ' • Super Admin always has full access to all employees.' : ''}
                  </p>
                </div>
                <span className="tag present">
                  Selected: {selectedEmpIds.size} / {data.employees.length}
                </span>
              </div>

              <div className="form" style={{ marginTop: 12 }}>
                <label>
                  Search Employees
                  <input
                    placeholder="Search ID, name, designation, site..."
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                </label>
                <label>
                  Filter by Site
                  <select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)}>
                    <option value="">All Sites</option>
                    {data.sites.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Allocation Status
                  <select value={allocFilter} onChange={(e) => setAllocFilter(e.target.value)}>
                    <option value="all">All Employees</option>
                    <option value="mine">Currently Allocated to User</option>
                    <option value="unallocated">Unallocated Only</option>
                    <option value="others">Allocated to Other Users</option>
                  </select>
                </label>
              </div>

              <div className="bulk-quick-actions" style={{ marginTop: 12 }}>
                <button type="button" className="btn-sm" onClick={selectFiltered}>
                  Select Filtered ({filteredEmployees.length})
                </button>
                {selectedUser.assigned_site && (
                  <button
                    type="button"
                    className="btn-sm primary-outline"
                    onClick={() => selectBySite(selectedUser.assigned_site)}
                  >
                    Select All in {selectedUser.assigned_site}
                  </button>
                )}
                {siteFilter && (
                  <button
                    type="button"
                    className="btn-sm"
                    onClick={() => setSiteFilter('')}
                  >
                    Show All Sites ({data.employees.length})
                  </button>
                )}
                <button type="button" className="btn-sm" onClick={deselectFiltered}>
                  Deselect Filtered
                </button>
                <button type="button" className="btn-sm danger" onClick={clearSelection}>
                  Clear All
                </button>
              </div>

              {selectedUser.assigned_site && (
                <label className="perm-check-row" style={{ marginTop: 12 }}>
                  <input
                    type="checkbox"
                    checked={updateSiteOnTransfer}
                    onChange={(e) => setUpdateSiteOnTransfer(e.target.checked)}
                  />
                  When transferring, also update employee site to <strong>{selectedUser.assigned_site}</strong>
                </label>
              )}

              <div className="tablewrap" style={{ marginTop: 12, maxHeight: 460, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 42, textAlign: 'center' }}>Pick</th>
                      <th>Emp ID</th>
                      <th>Name</th>
                      <th>Designation</th>
                      <th>Site</th>
                      <th>Currently Allocated To</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmployees.map((e) => {
                      const checked = selectedEmpIds.has(e.id);
                      const owners = ownersByEmpId.get(e.id) || [];
                      return (
                        <tr
                          key={e.id}
                          className={checked ? 'row-selected' : ''}
                          onClick={() => toggleEmp(e.id)}
                          style={{ cursor: 'pointer' }}
                        >
                          <td style={{ textAlign: 'center' }} onClick={(ev) => ev.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Select ${e.name}`}
                              checked={checked}
                              onChange={() => toggleEmp(e.id)}
                              style={{ width: 'auto' }}
                            />
                          </td>
                          <td><strong>{e.code}</strong></td>
                          <td>{e.name}</td>
                          <td>{e.designation || '-'}</td>
                          <td>{e.site || '-'}</td>
                          <td>
                            {owners.length ? (
                              <div className="action-group">
                                {owners.map((o) => (
                                  <span
                                    key={o.id}
                                    className={`tag ${o.id === selectedUserId ? 'present' : 'leave'}`}
                                    style={{ fontSize: 11 }}
                                  >
                                    {o.username}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="muted">Unallocated</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {!filteredEmployees.length && (
                      <tr>
                        <td colSpan="6" className="empty">No employees match the current filters.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="row-end">
                <button
                  type="button"
                  className="primary-outline btn-icon"
                  disabled={busy || !selectedEmpIds.size}
                  onClick={handleTransferSelected}
                >
                  Transfer Exclusively to User
                </button>
                <button
                  type="button"
                  className="primary btn-icon"
                  disabled={busy}
                  onClick={handleSaveAllocation}
                >
                  <CheckIcon /> {busy ? 'Saving...' : `Save Allocation (${selectedEmpIds.size})`}
                </button>
              </div>
            </>
          ) : (
            <p className="empty">Select a user from the left to manage their allocated employees.</p>
          )}
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';

const MODULES = [
  'Authentication',
  'User Management',
  'Roles & Permissions',
  'Employees',
  'Attendance',
  'Customer Details',
  'Website Customization',
  'Theme Management',
  'Logo & Branding',
  'Menu Management',
  'System Settings',
  'System',
];

export default function ActivityLogs({ logs = [], onRefresh }) {
  const [mod, setMod] = useState('');
  const [userQ, setUserQ] = useState('');
  const [dateQ, setDateQ] = useState('');

  const filtered = logs.filter((l) => {
    if (mod && l.module !== mod) return false;
    if (userQ && !String(l.username || '').toLowerCase().includes(userQ.toLowerCase())) return false;
    if (dateQ && !String(l.created_at || '').startsWith(dateQ)) return false;
    return true;
  });

  return (
    <div>
      <div className="panel">
        <div className="bar">
          <div>
            <h3 style={{ margin: 0 }}>Activity Logs (Immutable Audit Trail)</h3>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Tracks logins, logouts, user &amp; role updates, attendance, employee changes, website &amp; theme edits. Normal users cannot edit or delete logs.
            </p>
          </div>
          <button type="button" className="btn-sm" onClick={onRefresh}>
            Refresh Logs
          </button>
        </div>

        <div className="form" style={{ marginTop: 12 }}>
          <label>
            Filter by Username
            <input placeholder="Search username..." value={userQ} onChange={(e) => setUserQ(e.target.value)} />
          </label>
          <label>
            Filter by Module
            <select value={mod} onChange={(e) => setMod(e.target.value)}>
              <option value="">All Modules</option>
              {MODULES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label>
            Filter by Date
            <input type="date" value={dateQ} onChange={(e) => setDateQ(e.target.value)} />
          </label>
        </div>
      </div>

      <div className="panel tablewrap">
        <table>
          <thead>
            <tr>
              <th>Username</th>
              <th>Action</th>
              <th>Module</th>
              <th>Date</th>
              <th>Time</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((l) => {
              const dt = new Date(l.created_at);
              const detailStr = l.details && Object.keys(l.details).length
                ? Object.entries(l.details).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ')
                : '-';
              return (
                <tr key={l.id}>
                  <td><strong>{l.username}</strong></td>
                  <td>{l.action}</td>
                  <td><span className="tag future-pill">{l.module}</span></td>
                  <td>{dt.toLocaleDateString()}</td>
                  <td>{dt.toLocaleTimeString()}</td>
                  <td className="muted" style={{ maxWidth: 280, fontSize: 12 }}>{detailStr}</td>
                </tr>
              );
            })}
            {!filtered.length && (
              <tr>
                <td colSpan="6" className="empty">No activity logs match your filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

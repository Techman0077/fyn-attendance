import { ShieldIcon, UsersIcon, KeyIcon, PaletteIcon, ActivityIcon, SlidersIcon } from '../Icons.jsx';

export default function AdminDashboard({
  users = [],
  roles = [],
  employees = [],
  attendance = [],
  logs = [],
  activeTheme,
  onNavigateTab,
}) {
  const isSuperAdminRole = (u) => Boolean(u.is_super_admin || u.hierarchy_level === 'super_admin');
  const isAdminRole = (u) => Boolean(!isSuperAdminRole(u) && (u.is_admin || u.hierarchy_level === 'admin' || u.user_roles?.[0]?.roles?.slug === 'admin'));
  const totalAdmins = users.filter(isAdminRole).length;
  const totalUsers = users.filter((u) => !isSuperAdminRole(u) && !isAdminRole(u)).length;
  const activeUsers = users.filter((u) => u.status === 'active' && !isSuperAdminRole(u)).length;

  const cards = [
    ['Total Admins', totalAdmins, '#7c3aed'],
    ['Total Users', totalUsers, '#1d4ed8'],
    ['Active Accounts', activeUsers, '#16a34a'],
    ['Total Employees', employees.length, '#0284c7'],
    ['Attendance Records', attendance.length, '#0f766e'],
    ['Audit Log Events', logs.length, '#d97706'],
  ];

  const shortcuts = [
    { key: 'users', label: 'User Management', desc: 'Create users, assign sites & roles, activate/deactivate & reset passwords', icon: <UsersIcon size={18} /> },
    { key: 'allocation', label: 'Employee Allocation', desc: 'Allocate specific employees to users & manage site-wise isolation', icon: <UsersIcon size={18} /> },
    { key: 'roles', label: 'Roles & Permissions', desc: 'Manage default roles, custom roles & permission matrix', icon: <KeyIcon size={18} /> },
    { key: 'website', label: 'Website Customization', desc: 'Customize branding, texts & all 10 application colors', icon: <PaletteIcon size={18} /> },
    { key: 'themes', label: 'Theme Management', desc: 'Glassmorphism, Neumorphism, Skeuomorphism & 10 preset themes', icon: <SlidersIcon size={18} /> },
    { key: 'branding', label: 'Logo & Login Page', desc: 'Upload logos, favicon & customize login screen', icon: <ShieldIcon size={18} /> },
    { key: 'logs', label: 'Activity Logs', desc: 'Inspect immutable user & admin audit trail', icon: <ActivityIcon size={18} /> },
  ];

  return (
    <div>
      <div className="panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>Super Admin Control Center</h3>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Active Theme: <strong>{activeTheme?.name || 'Professional Corporate'}</strong> • Security: <strong>MongoDB + JWT + 3-Level RBAC Hierarchy</strong>
          </p>
        </div>
        <span className="tag present">Super Admin Access Active</span>
      </div>

      <div className="stats">
        {cards.map(([l, v, c]) => (
          <div className="stat" key={l} style={{ borderTopColor: c }}>
            <span>{l}</span>
            <b style={{ color: c }}>{v}</b>
          </div>
        ))}
      </div>

      <div className="admin-shortcuts">
        {shortcuts.map((s) => (
          <button
            key={s.key}
            type="button"
            className="shortcut-card"
            onClick={() => onNavigateTab(s.key)}
          >
            <div className="shortcut-icon">{s.icon}</div>
            <div>
              <strong>{s.label}</strong>
              <p className="muted">{s.desc}</p>
            </div>
          </button>
        ))}
      </div>

      <div className="panel tablewrap">
        <div className="bar">
          <h3 style={{ margin: 0 }}>Recent Activity</h3>
          <button type="button" className="btn-sm" onClick={() => onNavigateTab('logs')}>
            View All Logs
          </button>
        </div>
        <table>
          <thead>
            <tr>
              <th>Username</th>
              <th>Action</th>
              <th>Module</th>
              <th>Date</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            {logs.slice(0, 8).map((l) => {
              const dt = new Date(l.created_at);
              return (
                <tr key={l.id}>
                  <td><strong>{l.username}</strong></td>
                  <td>{l.action}</td>
                  <td><span className="tag future-pill">{l.module}</span></td>
                  <td>{dt.toLocaleDateString()}</td>
                  <td>{dt.toLocaleTimeString()}</td>
                </tr>
              );
            })}
            {!logs.length && (
              <tr>
                <td colSpan="5" className="empty">No activity logs recorded yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import { useState, useMemo, useEffect } from 'react';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { cat, today, ymd, formatDateDMY, isSundayDate, findHolidayForEmpDate } from '../utils.js';
import { fetchUsersSummary } from '../lib/api.js';
import { hasPerm } from '../lib/permissions.js';
import EmployeePhoto from './EmployeePhoto.jsx';
import { KeyIcon } from './Icons.jsx';

const COL = {
  Present: '#16a34a',
  Leave: '#eab308',
  'Absent / LOP': '#dc2626',
  Pending: '#d97706',
  Sunday: '#f97316',
  'Government Holiday': '#7c3aed',
};

function getStatusBadgeClass(statusKey) {
  if (statusKey === 'present') return 'present';
  if (statusKey === 'absent') return 'absent';
  if (statusKey === 'leave') return 'leave';
  if (statusKey === 'holiday') return 'holiday';
  if (statusKey === 'sunday') return 'sunday';
  return 'pending';
}

export default function Dashboard({ employees, attendance, holidays = [], company, access, welcomeText, onNavigate, onOpenChangePassword }) {
  const t = today();
  const [selectedDate, setSelectedDate] = useState(t);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'present' | 'absent' | 'leave' | 'holiday' | 'sunday'
  const [q, setQ] = useState('');
  const [summary, setSummary] = useState(null);

  const isSuperAdmin = Boolean(access?.is_super_admin);
  const isAdmin = Boolean(!isSuperAdmin && (access?.is_admin || access?.role?.slug === 'admin'));
  const isNormalUser = !isSuperAdmin && !isAdmin;
  const canMarkAttendance = hasPerm(access, 'attendance.add') || hasPerm(access, 'attendance.edit');

  useEffect(() => {
    let active = true;
    fetchUsersSummary()
      .then((res) => { if (active) setSummary(res); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const dateRecordMap = useMemo(() => {
    const map = new Map();
    attendance.forEach((a) => {
      if (a.date === selectedDate) map.set(a.empId, a);
    });
    return map;
  }, [attendance, selectedDate]);

  // Compute automatic attendance status per employee (PENDING when unmarked on working day)
  const employeeStatuses = useMemo(() => {
    const isSun = isSundayDate(selectedDate);
    return employees.map((emp) => {
      const rec = dateRecordMap.get(emp.id) || null;
      const hol = findHolidayForEmpDate(holidays, emp, selectedDate);

      let statusKey = 'pending';
      let statusLabel = 'PENDING';
      let inTime = '';
      let outTime = '';

      if (rec) {
        statusKey = cat(rec.status);
        statusLabel = rec.status === 'Present'
          ? 'PRESENT'
          : rec.status === 'Absent / LOP'
            ? 'ABSENT / LOP'
            : rec.status;
        inTime = rec.inTime || '';
        outTime = rec.outTime || '';
      } else if (hol) {
        // Government Holidays are excluded from Pending & Absent/LOP
        statusKey = 'holiday';
        statusLabel = `Gov. Holiday (${hol.name})`;
      } else if (isSun) {
        // Sundays are excluded from Pending & Absent/LOP
        statusKey = 'sunday';
        statusLabel = 'Sunday';
      }

      return {
        emp,
        rec,
        hol,
        statusKey,
        statusLabel,
        inTime,
        outTime,
      };
    });
  }, [employees, dateRecordMap, holidays, selectedDate]);

  const counts = useMemo(() => {
    const c = { total: employees.length, present: 0, absent: 0, leave: 0, pending: 0, holiday: 0, sunday: 0 };
    employeeStatuses.forEach((row) => {
      if (c[row.statusKey] !== undefined) c[row.statusKey] += 1;
    });
    return c;
  }, [employees.length, employeeStatuses]);

  const filteredRows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return employeeStatuses.filter((row) => {
      if (statusFilter !== 'all' && row.statusKey !== statusFilter) return false;
      if (needle) {
        const hay = `${row.emp.code} ${row.emp.name} ${row.emp.designation || ''} ${row.emp.site || ''} ${row.statusLabel}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [employeeStatuses, statusFilter, q]);

  const refDate = new Date(selectedDate + 'T00:00:00');
  const yr = Number.isNaN(refDate.getTime()) ? new Date().getFullYear() : refDate.getFullYear();
  const mo = Number.isNaN(refDate.getTime()) ? new Date().getMonth() : refDate.getMonth();
  let sundaysInMonth = 0;
  for (let d = 1; d <= new Date(yr, mo + 1, 0).getDate(); d++) {
    if (new Date(yr, mo, d).getDay() === 0) sundaysInMonth++;
  }
  const monthPrefix = selectedDate.slice(0, 7) + '-';
  const monthHolidays = holidays.filter((h) => h.date.startsWith(monthPrefix)).length;

  const markedWorking = counts.present + counts.absent + counts.leave;
  const pct = markedWorking ? ((counts.present / markedWorking) * 100).toFixed(1) : '0.0';

  const pie = [
    { name: 'Present', value: counts.present },
    { name: 'Leave', value: counts.leave },
    { name: 'Absent / LOP', value: counts.absent },
    { name: 'Pending', value: counts.pending },
    { name: 'Sunday', value: counts.sunday },
    { name: 'Government Holiday', value: counts.holiday },
  ].filter((x) => x.value > 0);

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(selectedDate + 'T00:00:00');
    if (Number.isNaN(d.getTime())) d.setTime(Date.now());
    d.setDate(d.getDate() - (6 - i));
    const k = ymd(d);
    const r = attendance.filter((a) => a.date === k);
    return {
      day: k.slice(5),
      Present: r.filter((a) => cat(a.status) === 'present').length,
      Leave: r.filter((a) => cat(a.status) === 'leave').length,
      'Absent / LOP': r.filter((a) => cat(a.status) === 'absent').length,
    };
  });

  const cards = [
    { label: 'Total Employees', value: counts.total, color: '#1d4ed8', filter: 'all' },
    { label: 'Present', value: counts.present, color: '#16a34a', filter: 'present' },
    { label: 'Absent / LOP', value: counts.absent, color: '#dc2626', filter: 'absent' },
    { label: 'On Leave', value: counts.leave, color: '#eab308', filter: 'leave' },
    { label: 'Pending', value: counts.pending, color: '#d97706', filter: 'pending' },
    { label: 'Gov. Holidays (Month)', value: monthHolidays, color: '#7c3aed', filter: 'holiday' },
    { label: 'Sundays (Month)', value: sundaysInMonth, color: '#f97316', filter: 'sunday' },
    { label: 'Attendance %', value: `${pct}%`, color: '#0f766e', filter: null },
  ];

  const filterTabs = [
    { key: 'all', label: `All (${counts.total})` },
    { key: 'pending', label: `Pending (${counts.pending})` },
    { key: 'present', label: `Present (${counts.present})` },
    { key: 'absent', label: `Absent (${counts.absent})` },
    { key: 'leave', label: `Leave (${counts.leave})` },
    { key: 'holiday', label: `Gov. Holiday (${counts.holiday})` },
    { key: 'sunday', label: `Sunday (${counts.sunday})` },
  ];

  return (
    <div>
      <div className="bar">
        <div className="dash-title-wrap">
          {company?.logo && (
            <img
              src={company.logo}
              alt={company.name || 'Company logo'}
              className="dash-company-logo"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          )}
          <h2 className="title">Dashboard <span className="muted">{formatDateDMY(selectedDate)}</span></h2>
        </div>
        <div className="date-picker-box">
          <label className="inline-label">
            <span>Date</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              aria-label="Dashboard Date"
            />
          </label>
          {selectedDate !== t && (
            <button type="button" className="btn-sm" onClick={() => setSelectedDate(t)}>
              Today
            </button>
          )}
          {!access?.is_super_admin && (
            <>
              {access?.profile?.assigned_site && (
                <span className="tag holiday">Site: {access.profile.assigned_site}</span>
              )}
              <span className="tag future-pill">Allocated: {counts.total}</span>
            </>
          )}
        </div>
      </div>

      {welcomeText && <p className="muted" style={{ margin: '6px 0 0' }}>{welcomeText}</p>}

      {/* 3-Level Role Hierarchy Overview */}
      {isSuperAdmin && summary && (
        <div className="panel" style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center' }}>
            <div><span className="muted" style={{ fontSize: 12 }}>Total Admins</span><div><strong style={{ fontSize: 20, color: '#7c3aed' }}>{summary.total_admins ?? 0}</strong></div></div>
            <div><span className="muted" style={{ fontSize: 12 }}>Total Users</span><div><strong style={{ fontSize: 20, color: '#1d4ed8' }}>{summary.total_users ?? 0}</strong></div></div>
            <div><span className="muted" style={{ fontSize: 12 }}>Total Employees</span><div><strong style={{ fontSize: 20, color: '#0284c7' }}>{summary.total_employees ?? counts.total}</strong></div></div>
          </div>
          {onNavigate && (
            <button type="button" className="btn-sm primary" onClick={() => onNavigate('superadmin')}>
              Open Super Admin Panel
            </button>
          )}
        </div>
      )}

      {isAdmin && (
        <div className="panel" style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center' }}>
            <div><span className="muted" style={{ fontSize: 12 }}>Assigned Employees</span><div><strong style={{ fontSize: 20, color: '#0284c7' }}>{summary?.total_assigned_employees ?? counts.total}</strong></div></div>
            <div><span className="muted" style={{ fontSize: 12 }}>Assigned Users</span><div><strong style={{ fontSize: 20, color: '#1d4ed8' }}>{summary?.total_assigned_users ?? access?.profile?.assigned_users_count ?? 0}</strong></div></div>
          </div>
          {onNavigate && hasPerm(access, 'users.view') && (
            <button type="button" className="btn-sm primary" onClick={() => onNavigate('users')}>
              Manage My Users
            </button>
          )}
        </div>
      )}

      {isNormalUser && (
        <div className="panel" style={{ marginTop: 14 }}>
          <div className="bar">
            <div>
              <h3 style={{ margin: 0 }}>My Profile</h3>
              <p className="muted" style={{ margin: '2px 0 0' }}>Your account details &amp; password management</p>
            </div>
            {onOpenChangePassword && (
              <button type="button" className="btn-sm btn-icon" onClick={onOpenChangePassword}>
                <KeyIcon size={14} /> Change My Password
              </button>
            )}
          </div>
          <div className="detail-grid" style={{ marginTop: 10 }}>
            <div className="detail-item"><span>Full Name</span><strong>{access?.profile?.full_name || '-'}</strong></div>
            <div className="detail-item"><span>Username</span><strong>{access?.profile?.username || '-'}</strong></div>
            <div className="detail-item"><span>Employee ID</span><strong>{access?.profile?.employee_code || '-'}</strong></div>
            <div className="detail-item"><span>Role</span><strong>{access?.role?.name || 'User'}</strong></div>
            <div className="detail-item"><span>Assigned Admin</span><strong>{access?.profile?.owner_admin_name || '-'}</strong></div>
            <div className="detail-item"><span>Client Site</span><strong>{access?.profile?.assigned_site || '-'}</strong></div>
          </div>
        </div>
      )}

      <div className="stats">
        {cards.map((card) => (
          <button
            key={card.label}
            type="button"
            className={`stat stat-btn ${card.filter && statusFilter === card.filter ? 'stat-active' : ''}`}
            style={{ borderTopColor: card.color }}
            onClick={() => card.filter && setStatusFilter(card.filter)}
            title={card.filter ? `Filter table by ${card.label}` : 'Present / Marked Working Days'}
          >
            <span>{card.label}</span>
            <b style={{ color: card.color }}>{card.value}</b>
          </button>
        ))}
      </div>

      {counts.pending > 0 && (
        <div className="pending-banner">
          <span>
            <strong>{counts.pending} employee{counts.pending === 1 ? '' : 's'} PENDING</strong> for {formatDateDMY(selectedDate)}. Pending employees are NOT counted as Absent or LOP.
          </span>
          <div className="bulk-quick-actions">
            <button type="button" className="btn-sm" onClick={() => setStatusFilter('pending')}>
              View Pending Only
            </button>
            {canMarkAttendance && onNavigate && (
              <button type="button" className="btn-sm primary" onClick={() => onNavigate('attendance')}>
                Mark Attendance
              </button>
            )}
          </div>
        </div>
      )}

      <div className="grid2">
        <div className="panel" style={{ minWidth: 0 }}>
          <h3>Status for {formatDateDMY(selectedDate)}</h3>
          {pie.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={pie} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} label>
                  {pie.map((x) => <Cell key={x.name} fill={COL[x.name]} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className="empty">No employees available for this date.</p>
          )}
        </div>
        <div className="panel" style={{ minWidth: 0 }}>
          <h3>Last 7 days (up to {formatDateDMY(selectedDate)})</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={week}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="day" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Legend />
              <Bar dataKey="Present" fill="#16a34a" />
              <Bar dataKey="Leave" fill="#eab308" />
              <Bar dataKey="Absent / LOP" fill="#dc2626" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Live Daily Employee Status Table with Pending Filter */}
      <div className="panel" style={{ marginTop: 16 }}>
        <div className="bar">
          <h3 style={{ margin: 0 }}>Daily Attendance Status — {formatDateDMY(selectedDate)}</h3>
          <input
            className="search"
            placeholder="Search employee, ID, site..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        <div className="client-pills-bar" role="tablist" aria-label="Filter employees by attendance status">
          {filterTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.key}
              className={statusFilter === tab.key ? `tab-btn active btn-sm filter-${tab.key}` : 'tab-btn btn-sm'}
              onClick={() => setStatusFilter(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="tablewrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>Photo</th>
                <th>Employee ID</th>
                <th>Name</th>
                <th>Designation</th>
                <th>Client Site</th>
                <th>Status</th>
                <th>Check-in</th>
                <th>Check-out</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map(({ emp, statusKey, statusLabel, inTime, outTime }) => (
                <tr key={emp.id}>
                  <td>
                    <EmployeePhoto src={emp.photo} alt={emp.name} className="thumb" />
                  </td>
                  <td><strong>{emp.code}</strong></td>
                  <td>{emp.name}</td>
                  <td>{emp.designation || '-'}</td>
                  <td>{emp.site || '-'}</td>
                  <td>
                    <span className={`tag ${getStatusBadgeClass(statusKey)}`}>
                      {statusLabel}
                    </span>
                  </td>
                  <td>{inTime || '-'}</td>
                  <td>{outTime || '-'}</td>
                </tr>
              ))}
              {!filteredRows.length && (
                <tr>
                  <td colSpan="8" className="empty">
                    {employees.length
                      ? `No employees match the "${statusFilter}" filter for ${formatDateDMY(selectedDate)}.`
                      : 'No employees available.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

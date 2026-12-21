import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { cat, today, ymd, findHolidayForEmpDate } from '../utils.js';

const COL = {
  Present: '#16a34a',
  Leave: '#eab308',
  'Absent / LOP': '#dc2626',
  Sunday: '#f97316',
  'Government Holiday': '#7c3aed',
};

export default function Dashboard({ employees, attendance, holidays = [], access, welcomeText }) {
  const t = today();
  const tr = attendance.filter((a) => a.date === t);
  const n = (c) => tr.filter((a) => cat(a.status) === c).length;
  const total = employees.length;
  const present = n('present');
  const absent = n('absent');
  const leave = n('leave');
  const holidayCountToday = employees.filter((emp) => {
    const rec = tr.find((a) => a.empId === emp.id);
    if (rec) return rec.status === 'Government Holiday';
    return Boolean(findHolidayForEmpDate(holidays, emp, t));
  }).length;

  const now = new Date();
  let sundays = 0;
  for (let d = 1; d <= new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(); d++) {
    if (new Date(now.getFullYear(), now.getMonth(), d).getDay() === 0) sundays++;
  }
  const monthPrefix = t.slice(0, 7) + '-';
  const monthHolidays = holidays.filter((h) => h.date.startsWith(monthPrefix)).length;

  const pct = total ? ((present / total) * 100).toFixed(1) : '0.0';
  const pie = [
    { name: 'Present', value: present },
    { name: 'Leave', value: leave },
    { name: 'Absent / LOP', value: absent },
    { name: 'Sunday', value: n('sunday') },
    { name: 'Government Holiday', value: holidayCountToday },
  ].filter((x) => x.value);

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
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
    ['Total Employees', total, '#1d4ed8'],
    ['Present Today', present, '#16a34a'],
    ['Absent Today', absent, '#dc2626'],
    ['On Leave Today', leave, '#eab308'],
    ['Gov. Holidays (Month)', monthHolidays, '#7c3aed'],
    ['Sundays This Month', sundays, '#f97316'],
    ['Attendance %', pct + '%', '#0f766e'],
  ];

  return (
    <div>
      <div className="bar">
        <h2 className="title">Dashboard <span className="muted">{t}</span></h2>
        {!access?.is_super_admin && (
          <div className="bulk-quick-actions">
            {access?.profile?.assigned_site && (
              <span className="tag holiday">Site: {access.profile.assigned_site}</span>
            )}
            <span className="tag future-pill">Allocated: {total} Employees</span>
          </div>
        )}
      </div>
      {welcomeText && <p className="muted" style={{ margin: '6px 0 0' }}>{welcomeText}</p>}
      <div className="stats">
        {cards.map(([l, v, c]) => (
          <div className="stat" key={l} style={{ borderTopColor: c }}>
            <span>{l}</span>
            <b style={{ color: c }}>{v}</b>
          </div>
        ))}
      </div>
      <div className="grid2">
        <div className="panel" style={{ minWidth: 0 }}>
          <h3>Today's status</h3>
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
            <p className="empty">No attendance marked for today yet.</p>
          )}
        </div>
        <div className="panel" style={{ minWidth: 0 }}>
          <h3>Last 7 days</h3>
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
    </div>
  );
}

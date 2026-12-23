import { useState } from 'react';
import { cat, today, pad, formatDateDMY, findHolidayForEmpDate, statusShortCode } from '../utils.js';

export default function CalendarView({ employees, attendance, holidays = [] }) {
  const [empId, setEmpId] = useState('');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const lead = new Date(y, m - 1, 1).getDay();
  const t = today();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const emp = employees.find((e) => e.id === empId);

  const monthHolidays = emp
    ? holidays.filter((h) => h.date.startsWith(month + '-') && findHolidayForEmpDate([h], emp, h.date))
    : holidays.filter((h) => h.date.startsWith(month + '-'));

  return (
    <div>
      <div className="bar">
        <h2 className="title">Calendar</h2>
        <select value={empId} onChange={(e) => setEmpId(e.target.value)} aria-label="Select employee">
          <option value="">Select employee</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>{e.code} - {e.name}{e.site ? ` (${e.site})` : ''}</option>
          ))}
        </select>
        <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Select month" />
      </div>

      <div className="legend">
        {[
          ['present', 'Present'],
          ['leave', 'Leave'],
          ['absent', 'Absent / LOP'],
          ['sunday', 'Sunday'],
          ['holiday', 'Government Holiday'],
          ['future', 'Future / unmarked'],
        ].map(([c, l]) => (
          <span key={c}><i className={`dot ${c}`} />{l}</span>
        ))}
      </div>

      {!emp ? (
        <div className="panel">
          <p className="empty">Select an employee to see their attendance calendar.</p>
          {monthHolidays.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <h4 style={{ margin: '0 0 8px' }}>Government Holidays in {month}</h4>
              <div className="holiday-chip-list">
                {monthHolidays.map((h) => (
                  <span key={h.id} className="tag holiday">
                    {formatDateDMY(h.date)}: {h.name} ({h.site === 'ALL' ? 'All Sites' : h.site})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="panel">
          <div className="bar">
            <h3 style={{ margin: 0 }}>{emp.name} ({emp.code})</h3>
            {emp.site && <span className="tag future-pill">Site: {emp.site}</span>}
          </div>
          <div className="cal">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <b key={d} className="calh">{d}</b>
            ))}
            {cells.map((d, i) => {
              if (!d) return <div key={i} />;
              const k = `${month}-${pad(d)}`;
              const r = attendance.find((a) => a.empId === empId && a.date === k);
              const hol = findHolidayForEmpDate(holidays, emp, k);
              const isSun = new Date(y, m - 1, d).getDay() === 0;

              let c = 'future';
              let label = '';
              let shortBadge = '';
              if (r) {
                c = cat(r.status);
                label = r.status === 'Government Holiday' && hol ? `GH: ${hol.name}` : r.status;
                shortBadge = statusShortCode(r.status);
              } else if (hol) {
                c = 'holiday';
                label = hol.name;
                shortBadge = 'GH';
              } else if (isSun && k <= t) {
                c = 'sunday';
                label = 'Sunday';
                shortBadge = 'S';
              }

              return (
                <div
                  key={i}
                  className={`day ${c}`}
                  title={
                    hol
                      ? `Government Holiday: ${hol.name} (${hol.site === 'ALL' ? 'All Sites' : hol.site})${r ? ` | Marked: ${r.status}${r.reason ? ` (${r.reason})` : ''}` : ''}`
                      : r
                        ? `${formatDateDMY(k)}: ${r.status}${r.reason ? ` — ${r.reason}` : ''}`
                        : ''
                  }
                >
                  <div className="day-head">
                    <span>{d}</span>
                    {shortBadge && <b className="day-code-mobile">{shortBadge}</b>}
                  </div>
                  <small>{label}</small>
                  {r?.inTime && <small className="day-time">{r.inTime}-{r.outTime}</small>}
                </div>
              );
            })}
          </div>

          {monthHolidays.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <h4 style={{ margin: '0 0 8px' }}>Government Holidays this month</h4>
              <div className="holiday-chip-list">
                {monthHolidays.map((h) => (
                  <span key={h.id} className="tag holiday">
                    {formatDateDMY(h.date)} — {h.name} ({h.site === 'ALL' ? 'All Sites' : h.site})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

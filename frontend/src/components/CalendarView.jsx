import { useState } from 'react';
import { cat, today, pad } from '../utils.js';
export default function CalendarView({ employees, attendance }) {
  const [empId, setEmpId] = useState(''); const [month, setMonth] = useState(today().slice(0, 7));
  const [y, m] = month.split('-').map(Number); const days = new Date(y, m, 0).getDate(); const lead = new Date(y, m - 1, 1).getDay(); const t = today();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const emp = employees.find((e) => e.id === empId);
  return (
    <div>
      <div className="bar"><h2 className="title">Calendar</h2>
        <select value={empId} onChange={(e) => setEmpId(e.target.value)}><option value="">Select employee</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.code} - {e.name}</option>)}</select>
        <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
      <div className="legend">{[['present', 'Present'], ['leave', 'Leave'], ['absent', 'Absent / LOP'], ['sunday', 'Sunday'], ['future', 'Future / unmarked']].map(([c, l]) => <span key={c}><i className={`dot ${c}`} />{l}</span>)}</div>
      {!emp ? <p className="empty panel">Select an employee to see their attendance calendar.</p> : (
        <div className="panel"><h3>{emp.name} ({emp.code})</h3>
          <div className="cal">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <b key={d} className="calh">{d}</b>)}
            {cells.map((d, i) => {
              if (!d) return <div key={i} />;
              const k = `${month}-${pad(d)}`; const r = attendance.find((a) => a.empId === empId && a.date === k);
              const isSun = new Date(y, m - 1, d).getDay() === 0;
              const c = r ? cat(r.status) : k > t ? 'future' : isSun ? 'sunday' : 'future';
              return (<div key={i} className={`day ${c}`} title={r ? r.status : ''}><span>{d}</span><small>{r ? r.status : isSun && k <= t ? 'Sunday' : ''}</small>{r?.inTime && <small>{r.inTime}-{r.outTime}</small>}</div>);
            })}</div></div>)}
    </div>
  );
}

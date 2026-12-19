import { useState, useMemo } from 'react';
import { STATUS, cat, today } from '../utils.js';
import { reportPdf, reportXlsx, overallReportPdf, overallReportXlsx } from '../pdf.js';
import { hasPerm } from '../lib/permissions.js';
import { DownloadIcon } from './Icons.jsx';

export default function Reports({ employees, attendance, company, access }) {
  const canPdf = hasPerm(access, 'reports.pdf');
  const canExcel = hasPerm(access, 'reports.excel');
  const t = today();
  const [sectionView, setSectionView] = useState('all'); // 'all' | 'overall' | 'detailed'

  // Existing Detailed Reports state
  const [mode, setMode] = useState('monthly');
  const [date, setDate] = useState(t);
  const [month, setMonth] = useState(t.slice(0, 7));
  const [from, setFrom] = useState(t.slice(0, 7) + '-01');
  const [to, setTo] = useState(t);
  const [emp, setEmp] = useState('');
  const [st, setSt] = useState('');

  // Overall Attendance Report state
  const [allTime, setAllTime] = useState(false);
  const [ovFrom, setOvFrom] = useState(t.slice(0, 7) + '-01');
  const [ovTo, setOvTo] = useState(t);

  const [a, b] = mode === 'daily' ? [date, date] : mode === 'monthly' ? [month + '-01', month + '-31'] : [from, to];
  const rows = attendance
    .filter((r) => r.date >= a && r.date <= b && (!emp || r.empId === emp) && (!st || r.status === st))
    .sort((x, y) => x.date.localeCompare(y.date));

  const e = (id) => employees.find((x) => x.id === id) || {};
  const cnt = (list, c) => list.filter((r) => cat(r.status) === c).length;
  const sum = {
    present: cnt(rows, 'present'),
    leave: cnt(rows, 'leave'),
    absent: cnt(rows, 'absent'),
    sunday: cnt(rows, 'sunday'),
  };
  const wise = employees
    .filter((x) => !emp || x.id === emp)
    .map((x) => {
      const l = rows.filter((r) => r.empId === x.id);
      return [x.code, x.name, x.designation, cnt(l, 'present'), cnt(l, 'leave'), cnt(l, 'absent'), cnt(l, 'sunday'), l.length];
    });

  const title = mode === 'daily' ? 'Daily Attendance Report' : mode === 'monthly' ? 'Monthly Attendance Report' : 'Employee-wise Attendance Report';
  const sub = `Period: ${a} to ${mode === 'monthly' ? month + '-' + new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate() : b}${st ? ' | Status: ' + st : ''}`;
  const head = mode === 'employee'
    ? ['ID', 'Name', 'Designation', 'Present', 'Leave', 'Absent / LOP', 'Sunday', 'Total']
    : ['Date', 'ID', 'Name', 'Designation', 'Client Site', 'Status', 'Check-in', 'Check-out'];
  const body = mode === 'employee'
    ? wise
    : rows.map((r) => [r.date, e(r.empId).code, e(r.empId).name, e(r.empId).designation, e(r.empId).site, r.status, r.inTime || '-', r.outTime || '-']);

  const exp = (fn) => {
    if (!body.length) return alert('No data to export for the selected filters.');
    fn(title, sub, head, body, company);
  };

  // Overall Attendance Report calculations
  const overallData = useMemo(() => {
    const effectiveTo = !allTime && ovTo && ovTo < t ? ovTo : t;
    const effectiveFrom = !allTime ? ovFrom : '';

    // Deduplicate attendance records by (empId, date) and exclude future dates
    const uniqueByEmpDate = new Map();
    attendance.forEach((r) => {
      if (!r || !r.empId || !r.date) return;
      if (r.date > t) return; // Exclude future dates
      if (!allTime) {
        if (effectiveFrom && r.date < effectiveFrom) return;
        if (effectiveTo && r.date > effectiveTo) return;
      }
      uniqueByEmpDate.set(`${r.empId}__${r.date}`, r);
    });

    const filteredRecords = Array.from(uniqueByEmpDate.values());

    // Group by employee ID
    const byEmp = new Map();
    filteredRecords.forEach((r) => {
      if (!byEmp.has(r.empId)) byEmp.set(r.empId, []);
      byEmp.get(r.empId).push(r);
    });

    let sumWorking = 0;
    let sumPresent = 0;
    let sumAbsent = 0;
    let sumCL = 0;
    let sumSL = 0;
    let sumPL = 0;
    let sumSun = 0;

    const empRows = employees.map((x, idx) => {
      const recs = byEmp.get(x.id) || [];
      let present = 0;
      let absent = 0;
      let cl = 0;
      let sl = 0;
      let pl = 0;
      let sundays = 0;

      recs.forEach((r) => {
        if (r.status === 'Present') present += 1;
        else if (r.status === 'Absent / LOP') absent += 1;
        else if (r.status === 'Casual Leave') cl += 1;
        else if (r.status === 'Sick Leave') sl += 1;
        else if (r.status === 'Personal Leave') pl += 1;
        else if (r.status === 'Sunday') sundays += 1;
      });

      const workingDays = present + absent + cl + sl + pl;
      const pct = workingDays > 0 ? (present / workingDays) * 100 : 0;
      const pctText = workingDays > 0 ? `${pct.toFixed(1)}%` : '0%';

      sumWorking += workingDays;
      sumPresent += present;
      sumAbsent += absent;
      sumCL += cl;
      sumSL += sl;
      sumPL += pl;
      sumSun += sundays;

      return {
        id: x.id,
        sno: idx + 1,
        code: x.code,
        name: x.name,
        designation: x.designation,
        workingDays,
        present,
        absent,
        cl,
        sl,
        pl,
        sundays,
        pctText,
        asArray: [idx + 1, x.code, x.name, x.designation, workingDays, present, absent, cl, sl, pl, sundays, pctText],
      };
    });

    const overallPct = sumWorking > 0 ? (sumPresent / sumWorking) * 100 : 0;
    const overallPctText = sumWorking > 0 ? `${overallPct.toFixed(1)}%` : '0%';
    const totalLeaves = sumCL + sumSL + sumPL;

    const rangeLabel = allTime
      ? `All Time (up to ${t})`
      : `${effectiveFrom || 'Start'} to ${effectiveTo}${ovTo > t ? ` (future dates after ${t} excluded)` : ''}`;

    const overallHead = [
      'S.No',
      'Employee ID',
      'Employee Name',
      'Designation',
      'Total Working Days',
      'Total Present',
      'Total Absent / LOP',
      'Total Casual Leave',
      'Total Sick Leave',
      'Total Personal Leave',
      'Total Sundays',
      'Attendance Percentage',
    ];

    return {
      rangeLabel,
      head: overallHead,
      empRows,
      rows: empRows.map((r) => r.asArray),
      totalsRow: ['', '', 'Total', '', sumWorking, sumPresent, sumAbsent, sumCL, sumSL, sumPL, sumSun, overallPctText],
      summary: {
        totalEmployees: employees.length,
        workingDays: sumWorking,
        present: sumPresent,
        absent: sumAbsent,
        casualLeave: sumCL,
        sickLeave: sumSL,
        personalLeave: sumPL,
        totalLeaves,
        sundays: sumSun,
        pctText: overallPctText,
      },
    };
  }, [employees, attendance, allTime, ovFrom, ovTo, t]);

  const ovSummaryCards = [
    ['Total Employees', overallData.summary.totalEmployees, '#1d4ed8'],
    ['Total Present', overallData.summary.present, '#16a34a'],
    ['Total Absent / LOP', overallData.summary.absent, '#dc2626'],
    ['Total Casual Leave', overallData.summary.casualLeave, '#ca8a04'],
    ['Total Sick Leave', overallData.summary.sickLeave, '#d97706'],
    ['Total Personal Leave', overallData.summary.personalLeave, '#eab308'],
    ['Total Sundays', overallData.summary.sundays, '#f97316'],
    ['Overall Attendance %', overallData.summary.pctText, '#0f766e'],
  ];

  const exportOverall = (fn) => {
    if (!employees.length) return alert('No employees to include in the Overall Attendance Report.');
    fn(overallData, company);
  };

  return (
    <div>
      <div className="bar">
        <h2 className="title">Reports</h2>
        <div className="mode-tabs" role="tablist" aria-label="Report sections">
          <button
            type="button"
            className={sectionView === 'all' ? 'tab-btn active' : 'tab-btn'}
            onClick={() => setSectionView('all')}
          >
            All Reports
          </button>
          <button
            type="button"
            className={sectionView === 'overall' ? 'tab-btn active' : 'tab-btn'}
            onClick={() => setSectionView('overall')}
          >
            Overall Attendance Report
          </button>
          <button
            type="button"
            className={sectionView === 'detailed' ? 'tab-btn active' : 'tab-btn'}
            onClick={() => setSectionView('detailed')}
          >
            Daily / Monthly / Employee
          </button>
        </div>
      </div>

      {/* SECTION 1: OVERALL ATTENDANCE REPORT */}
      {(sectionView === 'all' || sectionView === 'overall') && (
        <section className="report-section" aria-label="Overall Attendance Report">
          <div className="panel">
            <div className="bar">
              <div>
                <h3 style={{ margin: 0 }}>Overall Attendance Report</h3>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  Complete employee-wise summary across all active employees. Future dates and unmarked days are excluded.
                </p>
              </div>
              <div className="bulk-quick-actions">
                <button
                  type="button"
                  className={allTime ? 'tab-btn active btn-sm' : 'tab-btn btn-sm'}
                  onClick={() => setAllTime((v) => !v)}
                >
                  {allTime ? 'All Time: Active' : 'All Time'}
                </button>
              </div>
            </div>

            <div className="form" style={{ marginTop: 12 }}>
              <label>
                From Date
                <input
                  type="date"
                  value={ovFrom}
                  disabled={allTime}
                  max={t}
                  onChange={(ev) => {
                    setAllTime(false);
                    setOvFrom(ev.target.value);
                  }}
                />
              </label>
              <label>
                To Date
                <input
                  type="date"
                  value={ovTo}
                  disabled={allTime}
                  max={t}
                  onChange={(ev) => {
                    setAllTime(false);
                    setOvTo(ev.target.value);
                  }}
                />
              </label>
              <label>
                Active Range
                <input type="text" readOnly value={overallData.rangeLabel} />
              </label>
            </div>

            <div className="row-end">
              {canPdf && (
                <button type="button" className="btn-icon" onClick={() => exportOverall(overallReportPdf)}>
                  <DownloadIcon size={15} /> Download Overall Report PDF
                </button>
              )}
              {canExcel && (
                <button type="button" className="primary btn-icon" onClick={() => exportOverall(overallReportXlsx)}>
                  <DownloadIcon size={15} /> Download Overall Report Excel
                </button>
              )}
            </div>
          </div>

          <div className="stats stats-overall">
            {ovSummaryCards.map(([l, v, c]) => (
              <div className="stat" key={l} style={{ borderTopColor: c }}>
                <span>{l}</span>
                <b style={{ color: c }}>{v}</b>
              </div>
            ))}
          </div>

          <div className="panel tablewrap">
            <div className="rhead">
              {company.logo && <img src={company.logo} alt="" />}
              <div>
                <b>{company.name || 'Company name not set'}</b>
                <div className="muted">{company.address}</div>
              </div>
            </div>
            <h3>Overall Attendance Report — Employee Summary</h3>
            <p className="muted">
              Range: {overallData.rangeLabel} | Formula: Attendance % = (Total Present / Total Working Days) × 100 | Working Days = P + A + CL + SL + PL
            </p>
            <table>
              <thead>
                <tr>
                  {overallData.head.map((h) => <th key={h}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {overallData.empRows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.sno}</td>
                    <td><strong>{r.code}</strong></td>
                    <td>{r.name}</td>
                    <td>{r.designation}</td>
                    <td><strong>{r.workingDays}</strong></td>
                    <td><span className="c-present"><strong>{r.present}</strong></span></td>
                    <td><span className="c-absent"><strong>{r.absent}</strong></span></td>
                    <td>{r.cl}</td>
                    <td>{r.sl}</td>
                    <td>{r.pl}</td>
                    <td><span className="c-sunday"><strong>{r.sundays}</strong></span></td>
                    <td><strong>{r.pctText}</strong></td>
                  </tr>
                ))}
                {!overallData.empRows.length && (
                  <tr>
                    <td colSpan={overallData.head.length} className="empty">
                      No employees added yet.
                    </td>
                  </tr>
                )}
              </tbody>
              {overallData.empRows.length > 0 && (
                <tfoot>
                  <tr className="totals-row">
                    <td colSpan="4"><strong>Total ({overallData.summary.totalEmployees} Employees)</strong></td>
                    <td><strong>{overallData.summary.workingDays}</strong></td>
                    <td><strong>{overallData.summary.present}</strong></td>
                    <td><strong>{overallData.summary.absent}</strong></td>
                    <td><strong>{overallData.summary.casualLeave}</strong></td>
                    <td><strong>{overallData.summary.sickLeave}</strong></td>
                    <td><strong>{overallData.summary.personalLeave}</strong></td>
                    <td><strong>{overallData.summary.sundays}</strong></td>
                    <td><strong>{overallData.summary.pctText}</strong></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* SECTION 2: EXISTING DETAILED REPORTS (DAILY / MONTHLY / EMPLOYEE-WISE) */}
      {(sectionView === 'all' || sectionView === 'detailed') && (
        <section className="report-section" aria-label="Detailed Attendance Reports" style={{ marginTop: 28 }}>
          <div className="panel">
            <h3>Detailed Reports (Daily / Monthly / Employee-wise)</h3>
            <div className="form">
              <label>
                Report type
                <select value={mode} onChange={(x) => setMode(x.target.value)}>
                  <option value="daily">Daily</option>
                  <option value="monthly">Monthly</option>
                  <option value="employee">Employee-wise</option>
                </select>
              </label>
              {mode === 'daily' && (
                <label>Date<input type="date" value={date} onChange={(x) => setDate(x.target.value)} /></label>
              )}
              {mode === 'monthly' && (
                <label>Month<input type="month" value={month} onChange={(x) => x.target.value && setMonth(x.target.value)} /></label>
              )}
              {mode === 'employee' && (
                <>
                  <label>From<input type="date" value={from} onChange={(x) => setFrom(x.target.value)} /></label>
                  <label>To<input type="date" value={to} onChange={(x) => setTo(x.target.value)} /></label>
                </>
              )}
              <label>
                Employee
                <select value={emp} onChange={(x) => setEmp(x.target.value)}>
                  <option value="">All employees</option>
                  {employees.map((x) => <option key={x.id} value={x.id}>{x.code} - {x.name}</option>)}
                </select>
              </label>
              <label>
                Status
                <select value={st} onChange={(x) => setSt(x.target.value)}>
                  <option value="">All statuses</option>
                  {STATUS.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <div className="row-end">
              {canPdf && (
                <button onClick={() => exp(reportPdf)} className="btn-icon">
                  <DownloadIcon size={15} /> Export PDF
                </button>
              )}
              {canExcel && (
                <button className="primary btn-icon" onClick={() => exp(reportXlsx)}>
                  <DownloadIcon size={15} /> Export Excel
                </button>
              )}
            </div>
          </div>

          <div className="stats">
            {[['Present', sum.present, '#16a34a'], ['Leave', sum.leave, '#eab308'], ['Absent / LOP', sum.absent, '#dc2626'], ['Sunday', sum.sunday, '#f97316']].map(([l, v, c]) => (
              <div className="stat" key={l} style={{ borderTopColor: c }}>
                <span>{l}</span>
                <b style={{ color: c }}>{v}</b>
              </div>
            ))}
          </div>

          <div className="panel tablewrap">
            <div className="rhead">
              {company.logo && <img src={company.logo} alt="" />}
              <div>
                <b>{company.name || 'Company name not set'}</b>
                <div className="muted">{company.address}</div>
              </div>
            </div>
            <h3>{title}</h3>
            <p className="muted">{sub}</p>
            <table>
              <thead>
                <tr>{head.map((h) => <th key={h}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {body.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}
                {!body.length && <tr><td colSpan={head.length} className="empty">No records match the selected filters.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

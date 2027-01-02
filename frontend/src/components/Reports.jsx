import { useState, useMemo } from 'react';
import { STATUS, cat, today, formatDateDMY, holidayAppliesToSite } from '../utils.js';
import { reportPdf, reportXlsx, overallReportPdf, overallReportXlsx, clientSummaryReportPdf, clientSummaryReportXlsx, shortLeaveReportPdf, shortLeaveReportXlsx } from '../pdf.js';

const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const LEAVE_STATUS_SET = new Set(['Casual Leave', 'Sick Leave', 'Absent / LOP']);

function formatShortDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '').trim());
  if (!m) return String(iso || '').toUpperCase();
  const mon = SHORT_MONTHS[Number(m[2]) - 1] || m[2];
  return `${m[3]} ${mon} ${m[1].slice(2)}`;
}
import { hasPerm } from '../lib/permissions.js';
import { DownloadIcon } from './Icons.jsx';

export default function Reports({ employees, attendance, holidays = [], company, access }) {
  const canPdf = hasPerm(access, 'reports.pdf');
  const canExcel = hasPerm(access, 'reports.excel');
  const t = today();
  const [sectionView, setSectionView] = useState('all'); // 'all' | 'overall' | 'detailed'

  // Detailed Reports state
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

  // Client-wise Report state
  const [clientSite, setClientSite] = useState('');
  const [clAllTime, setClAllTime] = useState(false);
  const [clFrom, setClFrom] = useState(t.slice(0, 7) + '-01');
  const [clTo, setClTo] = useState(t);

  // Short Leave Report state
  const [shortFrom, setShortFrom] = useState(t.slice(0, 7) + '-01');
  const [shortTo, setShortTo] = useState(t);
  const [shortSite, setShortSite] = useState('');

  const clientSites = useMemo(() => {
    const map = new Map();
    employees.forEach((x) => {
      const s = String(x.site || '').trim() || 'Unassigned';
      const key = s.toLowerCase();
      if (!map.has(key)) map.set(key, s);
    });
    return [...map.values()].sort((x, y) => x.localeCompare(y));
  }, [employees]);

  const monthEnd = `${month}-${String(new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()).padStart(2, '0')}`;
  const [a, b] = mode === 'daily' ? [date, date] : mode === 'monthly' ? [month + '-01', monthEnd] : [from, to];

  // Combine manual attendance records with site-matching Government Holidays (without double-counting)
  const mergedAttendance = useMemo(() => {
    const byEmpDate = new Map();
    attendance.forEach((r) => {
      if (!r || !r.empId || !r.date) return;
      byEmpDate.set(`${r.empId}__${r.date}`, r);
    });

    holidays.forEach((h) => {
      if (!h || !h.date) return;
      employees.forEach((e) => {
        if (!holidayAppliesToSite(h, e.site)) return;
        const key = `${e.id}__${h.date}`;
        if (!byEmpDate.has(key)) {
          byEmpDate.set(key, {
            id: `hol_${h.id}_${e.id}`,
            empId: e.id,
            date: h.date,
            status: 'Government Holiday',
            holidayName: h.name,
            inTime: '',
            outTime: '',
          });
        }
      });
    });

    return Array.from(byEmpDate.values());
  }, [attendance, holidays, employees]);

  const rows = mergedAttendance
    .filter((r) => r.date >= a && r.date <= b && (!emp || r.empId === emp) && (!st || r.status === st))
    .sort((x, y) => x.date.localeCompare(y.date) || (x.empId || '').localeCompare(y.empId || ''));

  const e = (id) => employees.find((x) => x.id === id) || {};
  const cnt = (list, c) => list.filter((r) => cat(r.status) === c).length;
  const sum = {
    present: cnt(rows, 'present'),
    leave: cnt(rows, 'leave'),
    absent: cnt(rows, 'absent'),
    holiday: cnt(rows, 'holiday'),
    sunday: cnt(rows, 'sunday'),
  };

  const wise = employees
    .filter((x) => !emp || x.id === emp)
    .map((x) => {
      const l = rows.filter((r) => r.empId === x.id);
      const p = cnt(l, 'present');
      const lv = cnt(l, 'leave');
      const ab = cnt(l, 'absent');
      const gh = cnt(l, 'holiday');
      const su = cnt(l, 'sunday');
      return [x.code, x.name, x.designation, p, lv, ab, gh, su, p + lv + ab + gh + su];
    });

  const wiseTotals = wise.reduce(
    (acc, r) => [acc[0] + r[3], acc[1] + r[4], acc[2] + r[5], acc[3] + r[6], acc[4] + r[7], acc[5] + r[8]],
    [0, 0, 0, 0, 0, 0]
  );

  const title = mode === 'daily'
    ? 'Daily Attendance Report'
    : mode === 'monthly'
      ? 'Monthly Attendance Report'
      : 'Employee-wise Attendance Report';
  const sub = `Period: ${formatDateDMY(a)} to ${formatDateDMY(b)}${st ? ' | Status: ' + st : ''}`;
  const head = mode === 'employee'
    ? ['ID', 'Name', 'Designation', 'Present', 'Leave', 'Absent / LOP', 'Gov. Holiday', 'Sunday', 'Total']
    : ['Date', 'ID', 'Name', 'Designation', 'Client Site', 'Status', 'Check-in', 'Check-out'];
  const body = mode === 'employee'
    ? wise
    : rows.map((r) => [
        formatDateDMY(r.date),
        e(r.empId).code || '-',
        e(r.empId).name || '-',
        e(r.empId).designation || '-',
        e(r.empId).site || '-',
        r.status,
        r.inTime || '-',
        r.outTime || '-',
      ]);

  const detailedTotalsRow = mode === 'employee' && wise.length
    ? ['Total', '', `${wise.length} Employees`, ...wiseTotals]
    : null;

  const detailedNumCols = mode === 'employee' ? new Set([3, 4, 5, 6, 7, 8]) : new Set([0, 5, 6, 7]);

  const exp = (fn) => {
    if (!body.length) return alert('No data to export for the selected filters.');
    fn(title, sub, head, body, company, { mode, totalsRow: detailedTotalsRow });
  };

  // Overall Attendance Report calculations
  const overallData = useMemo(() => {
    const effectiveTo = !allTime && ovTo && ovTo < t ? ovTo : t;
    const effectiveFrom = !allTime ? ovFrom : '';

    // Deduplicate attendance + matching site holidays by (empId, date) and exclude future dates
    const uniqueByEmpDate = new Map();
    mergedAttendance.forEach((r) => {
      if (!r || !r.empId || !r.date) return;
      if (r.date > t) return;
      if (!allTime) {
        if (effectiveFrom && r.date < effectiveFrom) return;
        if (effectiveTo && r.date > effectiveTo) return;
      }
      uniqueByEmpDate.set(`${r.empId}__${r.date}`, r);
    });

    const filteredRecords = Array.from(uniqueByEmpDate.values());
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
    let sumGH = 0;
    let sumSun = 0;

    const empRows = employees.map((x, idx) => {
      const recs = byEmp.get(x.id) || [];
      let present = 0;
      let absent = 0;
      let cl = 0;
      let sl = 0;
      let gh = 0;
      let sundays = 0;

      recs.forEach((r) => {
        if (r.status === 'Present') present += 1;
        else if (r.status === 'Absent / LOP') absent += 1;
        else if (r.status === 'Casual Leave') cl += 1;
        else if (r.status === 'Sick Leave') sl += 1;
        else if (r.status === 'Government Holiday') gh += 1;
        else if (r.status === 'Sunday') sundays += 1;
      });

      // Government Holidays & Sundays are strictly excluded from workingDays and Absent/LOP
      const workingDays = present + absent + cl + sl;
      const pct = workingDays > 0 ? (present / workingDays) * 100 : 0;
      const pctText = workingDays > 0 ? `${pct.toFixed(1)}%` : '0%';

      sumWorking += workingDays;
      sumPresent += present;
      sumAbsent += absent;
      sumCL += cl;
      sumSL += sl;
      sumGH += gh;
      sumSun += sundays;

      return {
        id: x.id,
        sno: idx + 1,
        code: x.code,
        name: x.name,
        designation: x.designation || '-',
        site: x.site || '-',
        workingDays,
        present,
        absent,
        cl,
        sl,
        gh,
        sundays,
        pctText,
        asArray: [idx + 1, x.code, x.name, x.designation || '-', x.site || '-', workingDays, present, absent, cl, sl, gh, sundays, pctText],
      };
    });

    const overallPct = sumWorking > 0 ? (sumPresent / sumWorking) * 100 : 0;
    const overallPctText = sumWorking > 0 ? `${overallPct.toFixed(1)}%` : '0%';
    const totalLeaves = sumCL + sumSL;

    const rangeLabel = allTime
      ? `All Time (up to ${formatDateDMY(t)})`
      : `${effectiveFrom ? formatDateDMY(effectiveFrom) : 'Start'} to ${formatDateDMY(effectiveTo)}${ovTo > t ? ` (future dates after ${formatDateDMY(t)} excluded)` : ''}`;

    const overallHead = [
      'S.No',
      'Employee ID',
      'Employee Name',
      'Designation',
      'Site',
      'Working Days',
      'Present',
      'Absent / LOP',
      'CL',
      'SL',
      'Gov. Hol.',
      'Sundays',
      'Att. %',
    ];

    return {
      rangeLabel,
      head: overallHead,
      empRows,
      rows: empRows.map((r) => r.asArray),
      summary: {
        totalEmployees: employees.length,
        workingDays: sumWorking,
        present: sumPresent,
        absent: sumAbsent,
        casualLeave: sumCL,
        sickLeave: sumSL,
        totalLeaves,
        govHolidays: sumGH,
        sundays: sumSun,
        pctText: overallPctText,
      },
    };
  }, [employees, mergedAttendance, allTime, ovFrom, ovTo, t]);

  const ovSummaryCards = [
    ['Total Employees', overallData.summary.totalEmployees, '#1d4ed8'],
    ['Total Present', overallData.summary.present, '#16a34a'],
    ['Total Absent / LOP', overallData.summary.absent, '#dc2626'],
    ['Casual Leave (CL)', overallData.summary.casualLeave, '#ca8a04'],
    ['Sick Leave (SL)', overallData.summary.sickLeave, '#d97706'],
    ['Gov. Holidays', overallData.summary.govHolidays, '#7c3aed'],
    ['Total Sundays', overallData.summary.sundays, '#f97316'],
    ['Overall Attendance %', overallData.summary.pctText, '#0f766e'],
  ];

  const exportOverall = (fn) => {
    if (!employees.length) return alert('No employees to include in the Overall Attendance Report.');
    fn(overallData, company);
  };

  // Client-wise Attendance Report calculations
  const clientData = useMemo(() => {
    const effectiveTo = !clAllTime && clTo && clTo < t ? clTo : t;
    const effectiveFrom = !clAllTime ? clFrom : '';

    const uniqueByEmpDate = new Map();
    mergedAttendance.forEach((r) => {
      if (!r || !r.empId || !r.date) return;
      if (r.date > t) return;
      if (!clAllTime) {
        if (effectiveFrom && r.date < effectiveFrom) return;
        if (effectiveTo && r.date > effectiveTo) return;
      }
      uniqueByEmpDate.set(`${r.empId}__${r.date}`, r);
    });

    const byEmp = new Map();
    uniqueByEmpDate.forEach((r) => {
      if (!byEmp.has(r.empId)) byEmp.set(r.empId, []);
      byEmp.get(r.empId).push(r);
    });

    const filterKey = clientSite ? clientSite.trim().toLowerCase() : '';
    const filteredEmps = employees.filter((x) => {
      if (!filterKey) return true;
      const s = (String(x.site || '').trim() || 'Unassigned').toLowerCase();
      return s === filterKey;
    });

    const bySite = new Map();
    const empBreakdown = [];

    let totalWorking = 0;
    let totalPresent = 0;
    let totalAbsent = 0;
    let totalCL = 0;
    let totalSL = 0;
    let totalGH = 0;
    let totalSun = 0;

    filteredEmps.forEach((x, idx) => {
      const siteName = String(x.site || '').trim() || 'Unassigned';
      const siteKey = siteName.toLowerCase();
      if (!bySite.has(siteKey)) {
        bySite.set(siteKey, {
          site: siteName,
          employees: 0,
          workingDays: 0,
          present: 0,
          absent: 0,
          cl: 0,
          sl: 0,
          gh: 0,
          sundays: 0,
        });
      }

      const recs = byEmp.get(x.id) || [];
      let p = 0; let ab = 0; let cl = 0; let sl = 0; let gh = 0; let su = 0;
      recs.forEach((r) => {
        if (r.status === 'Present') p += 1;
        else if (r.status === 'Absent / LOP') ab += 1;
        else if (r.status === 'Casual Leave') cl += 1;
        else if (r.status === 'Sick Leave') sl += 1;
        else if (r.status === 'Government Holiday') gh += 1;
        else if (r.status === 'Sunday') su += 1;
      });
      const wd = p + ab + cl + sl;
      const pct = wd > 0 ? `${((p / wd) * 100).toFixed(1)}%` : '0%';

      const bucket = bySite.get(siteKey);
      bucket.employees += 1;
      bucket.workingDays += wd;
      bucket.present += p;
      bucket.absent += ab;
      bucket.cl += cl;
      bucket.sl += sl;
      bucket.gh += gh;
      bucket.sundays += su;

      totalWorking += wd;
      totalPresent += p;
      totalAbsent += ab;
      totalCL += cl;
      totalSL += sl;
      totalGH += gh;
      totalSun += su;

      empBreakdown.push({
        id: x.id,
        sno: idx + 1,
        code: x.code,
        name: x.name,
        designation: x.designation || '-',
        site: siteName,
        workingDays: wd,
        present: p,
        absent: ab,
        cl,
        sl,
        gh,
        sundays: su,
        pctText: pct,
        asArray: [idx + 1, x.code, x.name, x.designation || '-', siteName, wd, p, ab, cl, sl, gh, su, pct],
      });
    });

    const siteRows = [...bySite.values()]
      .sort((x, y) => x.site.localeCompare(y.site))
      .map((r, idx) => {
        const pct = r.workingDays > 0 ? `${((r.present / r.workingDays) * 100).toFixed(1)}%` : '0%';
        return {
          ...r,
          sno: idx + 1,
          pctText: pct,
          asArray: [idx + 1, r.site, r.employees, r.workingDays, r.present, r.absent, r.cl, r.sl, r.gh, r.sundays, pct],
        };
      });

    const pctText = totalWorking > 0 ? `${((totalPresent / totalWorking) * 100).toFixed(1)}%` : '0%';
    const rangeLabel = clAllTime
      ? `All Time (up to ${formatDateDMY(t)})`
      : `${effectiveFrom ? formatDateDMY(effectiveFrom) : 'Start'} to ${formatDateDMY(effectiveTo)}${clTo > t ? ` (future dates after ${formatDateDMY(t)} excluded)` : ''}`;

    return {
      selectedSite: clientSite,
      rangeLabel,
      head: ['S.No', 'Client Site', 'Employees', 'Working Days', 'Present', 'Absent / LOP', 'CL', 'SL', 'Gov. Hol.', 'Sundays', 'Att. %'],
      siteRows,
      rows: siteRows.map((r) => r.asArray),
      summary: {
        totalClients: siteRows.length,
        totalEmployees: filteredEmps.length,
        workingDays: totalWorking,
        present: totalPresent,
        absent: totalAbsent,
        casualLeave: totalCL,
        sickLeave: totalSL,
        totalLeaves: totalCL + totalSL,
        govHolidays: totalGH,
        sundays: totalSun,
        pctText,
      },
      employeeExportData: {
        rangeLabel: `${clientSite ? `Client: ${clientSite} | ` : ''}${rangeLabel}`,
        head: ['S.No', 'Employee ID', 'Employee Name', 'Designation', 'Site', 'Working Days', 'Present', 'Absent / LOP', 'CL', 'SL', 'Gov. Hol.', 'Sundays', 'Att. %'],
        empRows: empBreakdown,
        rows: empBreakdown.map((r) => r.asArray),
        summary: {
          totalEmployees: filteredEmps.length,
          workingDays: totalWorking,
          present: totalPresent,
          absent: totalAbsent,
          casualLeave: totalCL,
          sickLeave: totalSL,
          totalLeaves: totalCL + totalSL,
          govHolidays: totalGH,
          sundays: totalSun,
          pctText,
        },
      },
    };
  }, [employees, mergedAttendance, clientSite, clAllTime, clFrom, clTo, t]);

  const exportClientSummary = (fn) => {
    if (!clientData.siteRows.length) return alert('No client site data to export.');
    fn(clientData, company);
  };

  const exportClientEmployees = (fn) => {
    if (!clientData.employeeExportData.empRows.length) return alert('No employees found for the selected client site.');
    fn(clientData.employeeExportData, company);
  };

  const clientNumCols = new Set([0, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const overallNumCols = new Set([0, 5, 6, 7, 8, 9, 10, 11, 12]);

  // Short Leave Report calculations (deduplicated per empId+date; Present & Absent/LOP excluded)
  const shortReportData = useMemo(() => {
    const invalidRange = Boolean(shortFrom && shortTo && shortTo < shortFrom);
    const filterKey = shortSite ? shortSite.trim().toLowerCase() : '';
    const scopedEmployees = employees.filter((x) => {
      if (!filterKey) return true;
      const s = (String(x.site || '').trim() || 'Unassigned').toLowerCase();
      return s === filterKey;
    });

    const leaveDatesByEmp = new Map();
    if (!invalidRange && shortFrom && shortTo) {
      mergedAttendance.forEach((r) => {
        if (!r || !r.empId || !r.date) return;
        if (r.date < shortFrom || r.date > shortTo) return;
        if (!LEAVE_STATUS_SET.has(r.status)) return;
        if (!leaveDatesByEmp.has(r.empId)) leaveDatesByEmp.set(r.empId, []);
        leaveDatesByEmp.get(r.empId).push(r.date);
      });
    }

    const rows = scopedEmployees.map((x) => {
      const sortedDates = (leaveDatesByEmp.get(x.id) || []).sort((d1, d2) => d1.localeCompare(d2));
      return {
        id: x.id,
        name: String(x.name || '-').trim(),
        site: String(x.site || '').trim() || '-',
        leaveDates: sortedDates.length ? sortedDates.map(formatShortDate).join(', ') : '-',
        leaveDays: sortedDates.length,
      };
    });

    const companyName = String(company?.name || '').trim() || 'COMPANY NAME';
    const rangeText = shortFrom && shortTo
      ? `${formatShortDate(shortFrom)} TO ${formatShortDate(shortTo)}${shortSite ? ` | CLIENT: ${shortSite.toUpperCase()}` : ''}`
      : '';

    return {
      invalidRange,
      companyName: companyName.toUpperCase(),
      rangeText,
      fromDate: shortFrom,
      toDate: shortTo,
      rows,
    };
  }, [employees, mergedAttendance, shortFrom, shortTo, shortSite, company?.name]);

  const exportShortReport = (fn) => {
    if (shortReportData.invalidRange) return alert('End Date cannot be earlier than Start Date.');
    if (!shortReportData.rows.length) return alert('No employees found for the selected scope.');
    fn(shortReportData);
  };

  return (
    <div>
      <div className="bar">
        <h2 className="title">Reports</h2>
        <div className="mode-tabs" role="tablist" aria-label="Report sections">
          <button type="button" className={sectionView === 'all' ? 'tab-btn active' : 'tab-btn'} onClick={() => setSectionView('all')}>
            All Reports
          </button>
          <button type="button" className={sectionView === 'overall' ? 'tab-btn active' : 'tab-btn'} onClick={() => setSectionView('overall')}>
            Overall Attendance Report
          </button>
          <button type="button" className={sectionView === 'detailed' ? 'tab-btn active' : 'tab-btn'} onClick={() => setSectionView('detailed')}>
            Daily / Monthly / Employee
          </button>
          <button type="button" className={sectionView === 'client' ? 'tab-btn active' : 'tab-btn'} onClick={() => setSectionView('client')}>
            Client-wise Report
          </button>
          <button type="button" className={sectionView === 'short' ? 'tab-btn active' : 'tab-btn'} onClick={() => setSectionView('short')}>
            Short Report Download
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
                  Complete employee-wise summary. Government Holidays &amp; Sundays are excluded from Working Days and Absent/LOP.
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
                  onChange={(ev) => { setAllTime(false); setOvFrom(ev.target.value); }}
                />
              </label>
              <label>
                To Date
                <input
                  type="date"
                  value={ovTo}
                  disabled={allTime}
                  max={t}
                  onChange={(ev) => { setAllTime(false); setOvTo(ev.target.value); }}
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
              Range: {overallData.rangeLabel} | Attendance % = (Present / Working Days) × 100 | Working Days = P + A + CL + SL
            </p>
            <table className="report-table">
              <thead>
                <tr>
                  {overallData.head.map((h, idx) => (
                    <th key={h} className={overallNumCols.has(idx) ? 'num-col' : ''}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {overallData.empRows.map((r) => (
                  <tr key={r.id}>
                    <td className="num-col">{r.sno}</td>
                    <td><strong>{r.code}</strong></td>
                    <td>{r.name}</td>
                    <td>{r.designation}</td>
                    <td>{r.site}</td>
                    <td className="num-col"><strong>{r.workingDays}</strong></td>
                    <td className="num-col"><span className="c-present"><strong>{r.present}</strong></span></td>
                    <td className="num-col"><span className="c-absent"><strong>{r.absent}</strong></span></td>
                    <td className="num-col">{r.cl}</td>
                    <td className="num-col">{r.sl}</td>
                    <td className="num-col"><span className="c-holiday"><strong>{r.gh}</strong></span></td>
                    <td className="num-col"><span className="c-sunday"><strong>{r.sundays}</strong></span></td>
                    <td className="num-col"><strong>{r.pctText}</strong></td>
                  </tr>
                ))}
                {!overallData.empRows.length && (
                  <tr>
                    <td colSpan={overallData.head.length} className="empty">No employees available.</td>
                  </tr>
                )}
              </tbody>
              {overallData.empRows.length > 0 && (
                <tfoot>
                  <tr className="totals-row">
                    <td colSpan="5"><strong>Total ({overallData.summary.totalEmployees} Employees)</strong></td>
                    <td className="num-col"><strong>{overallData.summary.workingDays}</strong></td>
                    <td className="num-col"><strong>{overallData.summary.present}</strong></td>
                    <td className="num-col"><strong>{overallData.summary.absent}</strong></td>
                    <td className="num-col"><strong>{overallData.summary.casualLeave}</strong></td>
                    <td className="num-col"><strong>{overallData.summary.sickLeave}</strong></td>
                    <td className="num-col"><strong className="c-holiday">{overallData.summary.govHolidays}</strong></td>
                    <td className="num-col"><strong>{overallData.summary.sundays}</strong></td>
                    <td className="num-col"><strong>{overallData.summary.pctText}</strong></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* SECTION 2: DETAILED REPORTS (DAILY / MONTHLY / EMPLOYEE-WISE) */}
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
            {[
              ['Present', sum.present, '#16a34a'],
              ['Leave', sum.leave, '#eab308'],
              ['Absent / LOP', sum.absent, '#dc2626'],
              ['Gov. Holiday', sum.holiday, '#7c3aed'],
              ['Sunday', sum.sunday, '#f97316'],
            ].map(([l, v, c]) => (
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
            <table className="report-table">
              <thead>
                <tr>
                  {head.map((h, idx) => (
                    <th key={h} className={detailedNumCols.has(idx) ? 'num-col' : ''}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {body.map((r, i) => (
                  <tr key={i}>
                    {r.map((cell, j) => (
                      <td key={j} className={detailedNumCols.has(j) ? 'num-col' : ''}>
                        {!mode || mode !== 'employee' ? (
                          j === 5 && cell === 'Government Holiday'
                            ? <span className="tag holiday">Government Holiday</span>
                            : cell
                        ) : (
                          j === 6
                            ? <span className="c-holiday"><strong>{cell}</strong></span>
                            : j === 8
                              ? <strong>{cell}</strong>
                              : cell
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
                {!body.length && (
                  <tr>
                    <td colSpan={head.length} className="empty">No records match the selected filters.</td>
                  </tr>
                )}
              </tbody>
              {mode === 'employee' && wise.length > 0 && (
                <tfoot>
                  <tr className="totals-row">
                    <td colSpan="3"><strong>Total ({wise.length} Employees)</strong></td>
                    <td className="num-col"><strong>{wiseTotals[0]}</strong></td>
                    <td className="num-col"><strong>{wiseTotals[1]}</strong></td>
                    <td className="num-col"><strong>{wiseTotals[2]}</strong></td>
                    <td className="num-col"><strong className="c-holiday">{wiseTotals[3]}</strong></td>
                    <td className="num-col"><strong>{wiseTotals[4]}</strong></td>
                    <td className="num-col"><strong>{wiseTotals[5]}</strong></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}
      {/* SECTION 3: CLIENT-WISE ATTENDANCE REPORT */}
      {(sectionView === 'all' || sectionView === 'client') && (
        <section className="report-section" aria-label="Client-wise Attendance Report" style={{ marginTop: 28 }}>
          <div className="panel">
            <div className="bar">
              <div>
                <h3 style={{ margin: 0 }}>Client-wise Attendance Report</h3>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  View and download attendance summaries grouped by client site / warehouse.
                </p>
              </div>
              <button
                type="button"
                className={clAllTime ? 'tab-btn active btn-sm' : 'tab-btn btn-sm'}
                onClick={() => setClAllTime((v) => !v)}
              >
                {clAllTime ? 'All Time: Active' : 'All Time'}
              </button>
            </div>

            <div className="client-pills-bar" role="group" aria-label="Filter report by client site">
              <button
                type="button"
                className={!clientSite ? 'tab-btn active btn-sm' : 'tab-btn btn-sm'}
                onClick={() => setClientSite('')}
              >
                All Clients ({employees.length})
              </button>
              {clientSites.map((s) => {
                const count = employees.filter((x) => (String(x.site || '').trim() || 'Unassigned').toLowerCase() === s.toLowerCase()).length;
                return (
                  <button
                    key={s}
                    type="button"
                    className={clientSite === s ? 'tab-btn active btn-sm' : 'tab-btn btn-sm'}
                    onClick={() => setClientSite(s)}
                  >
                    {s} ({count})
                  </button>
                );
              })}
            </div>

            <div className="form" style={{ marginTop: 12 }}>
              <label>
                Client Site
                <select value={clientSite} onChange={(ev) => setClientSite(ev.target.value)}>
                  <option value="">All Clients</option>
                  {clientSites.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>
                From Date
                <input
                  type="date"
                  value={clFrom}
                  disabled={clAllTime}
                  max={t}
                  onChange={(ev) => { setClAllTime(false); setClFrom(ev.target.value); }}
                />
              </label>
              <label>
                To Date
                <input
                  type="date"
                  value={clTo}
                  disabled={clAllTime}
                  max={t}
                  onChange={(ev) => { setClAllTime(false); setClTo(ev.target.value); }}
                />
              </label>
            </div>

            <div className="row-end">
              {canPdf && (
                <button type="button" className="btn-icon" onClick={() => exportClientSummary(clientSummaryReportPdf)}>
                  <DownloadIcon size={15} /> Client Summary PDF
                </button>
              )}
              {canExcel && (
                <button type="button" className="primary btn-icon" onClick={() => exportClientSummary(clientSummaryReportXlsx)}>
                  <DownloadIcon size={15} /> Client Summary Excel
                </button>
              )}
              {canPdf && (
                <button type="button" className="btn-icon" onClick={() => exportClientEmployees(overallReportPdf)}>
                  <DownloadIcon size={15} /> Employee List PDF
                </button>
              )}
              {canExcel && (
                <button type="button" className="primary-outline btn-icon" onClick={() => exportClientEmployees(overallReportXlsx)}>
                  <DownloadIcon size={15} /> Employee List Excel
                </button>
              )}
            </div>
          </div>

          <div className="panel tablewrap">
            <h3>Client Site Summary{clientSite ? ` — ${clientSite}` : ''}</h3>
            <p className="muted">Range: {clientData.rangeLabel} | Gov. Holidays &amp; Sundays excluded from Working Days &amp; Absent/LOP</p>
            <table className="report-table">
              <thead>
                <tr>
                  {clientData.head.map((h, idx) => (
                    <th key={h} className={clientNumCols.has(idx) ? 'num-col' : ''}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {clientData.siteRows.map((r) => (
                  <tr key={r.site}>
                    <td className="num-col">{r.sno}</td>
                    <td><strong>{r.site}</strong></td>
                    <td className="num-col">{r.employees}</td>
                    <td className="num-col"><strong>{r.workingDays}</strong></td>
                    <td className="num-col"><span className="c-present"><strong>{r.present}</strong></span></td>
                    <td className="num-col"><span className="c-absent"><strong>{r.absent}</strong></span></td>
                    <td className="num-col">{r.cl}</td>
                    <td className="num-col">{r.sl}</td>
                    <td className="num-col"><span className="c-holiday"><strong>{r.gh}</strong></span></td>
                    <td className="num-col"><span className="c-sunday"><strong>{r.sundays}</strong></span></td>
                    <td className="num-col"><strong>{r.pctText}</strong></td>
                  </tr>
                ))}
                {!clientData.siteRows.length && (
                  <tr>
                    <td colSpan={clientData.head.length} className="empty">No client site records found.</td>
                  </tr>
                )}
              </tbody>
              {clientData.siteRows.length > 0 && (
                <tfoot>
                  <tr className="totals-row">
                    <td colSpan="2"><strong>Total ({clientData.summary.totalClients} Client{clientData.summary.totalClients === 1 ? '' : 's'})</strong></td>
                    <td className="num-col"><strong>{clientData.summary.totalEmployees}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.workingDays}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.present}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.absent}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.casualLeave}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.sickLeave}</strong></td>
                    <td className="num-col"><strong className="c-holiday">{clientData.summary.govHolidays}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.sundays}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.pctText}</strong></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <div className="panel tablewrap">
            <h3>Employee Details{clientSite ? ` — ${clientSite}` : ' (All Clients)'}</h3>
            <table className="report-table">
              <thead>
                <tr>
                  {clientData.employeeExportData.head.map((h, idx) => (
                    <th key={h} className={overallNumCols.has(idx) ? 'num-col' : ''}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {clientData.employeeExportData.empRows.map((r) => (
                  <tr key={r.id}>
                    <td className="num-col">{r.sno}</td>
                    <td><strong>{r.code}</strong></td>
                    <td>{r.name}</td>
                    <td>{r.designation}</td>
                    <td>{r.site}</td>
                    <td className="num-col"><strong>{r.workingDays}</strong></td>
                    <td className="num-col"><span className="c-present"><strong>{r.present}</strong></span></td>
                    <td className="num-col"><span className="c-absent"><strong>{r.absent}</strong></span></td>
                    <td className="num-col">{r.cl}</td>
                    <td className="num-col">{r.sl}</td>
                    <td className="num-col"><span className="c-holiday"><strong>{r.gh}</strong></span></td>
                    <td className="num-col"><span className="c-sunday"><strong>{r.sundays}</strong></span></td>
                    <td className="num-col"><strong>{r.pctText}</strong></td>
                  </tr>
                ))}
                {!clientData.employeeExportData.empRows.length && (
                  <tr>
                    <td colSpan={clientData.employeeExportData.head.length} className="empty">No employees found for this client site.</td>
                  </tr>
                )}
              </tbody>
              {clientData.employeeExportData.empRows.length > 0 && (
                <tfoot>
                  <tr className="totals-row">
                    <td colSpan="5"><strong>Total ({clientData.summary.totalEmployees} Employees)</strong></td>
                    <td className="num-col"><strong>{clientData.summary.workingDays}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.present}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.absent}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.casualLeave}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.sickLeave}</strong></td>
                    <td className="num-col"><strong className="c-holiday">{clientData.summary.govHolidays}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.sundays}</strong></td>
                    <td className="num-col"><strong>{clientData.summary.pctText}</strong></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* SECTION 4: SHORT LEAVE REPORT (COMPACT 2-COLUMN FORMAT) */}
      {sectionView === 'short' && (
        <section className="report-section" aria-label="Short Leave Report">
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Short Leave Report</h3>
            <p className="muted" style={{ marginTop: 0 }}>
              Compact printable leave summary showing employee name, client site, leave dates, and total count (NIL if none). Includes Casual Leave (CL), Sick Leave (SL), and Absent / LOP only. Present, Sundays, and Government Holidays are excluded.
            </p>
            <div className="form" style={{ marginTop: 12 }}>
              <label>
                Start Date
                <input
                  type="date"
                  value={shortFrom}
                  onChange={(ev) => setShortFrom(ev.target.value)}
                />
              </label>
              <label>
                End Date
                <input
                  type="date"
                  value={shortTo}
                  min={shortFrom || undefined}
                  onChange={(ev) => setShortTo(ev.target.value)}
                />
              </label>
              {clientSites.length > 1 && (
                <label>
                  Client / Site
                  <select value={shortSite} onChange={(ev) => setShortSite(ev.target.value)}>
                    <option value="">All Clients</option>
                    {clientSites.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {shortReportData.invalidRange && (
              <div className="alert">End Date cannot be earlier than Start Date.</div>
            )}

            <div className="row-end">
              {canPdf && (
                <button
                  type="button"
                  className="btn-icon"
                  disabled={shortReportData.invalidRange || !shortReportData.rows.length}
                  onClick={() => exportShortReport(shortLeaveReportPdf)}
                >
                  <DownloadIcon size={15} /> Download Short Report PDF
                </button>
              )}
              {canExcel && (
                <button
                  type="button"
                  className="primary btn-icon"
                  disabled={shortReportData.invalidRange || !shortReportData.rows.length}
                  onClick={() => exportShortReport(shortLeaveReportXlsx)}
                >
                  <DownloadIcon size={15} /> Download Short Report Excel
                </button>
              )}
            </div>
          </div>

          <div className="panel tablewrap">
            <table className="report-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th
                    colSpan="4"
                    style={{ textAlign: 'center', fontSize: 15, fontWeight: 700, padding: '10px 12px', letterSpacing: '0.02em' }}
                  >
                    {shortReportData.companyName}
                  </th>
                </tr>
                <tr>
                  <th
                    colSpan="4"
                    style={{ textAlign: 'center', fontSize: 13, fontWeight: 700, padding: '8px 12px' }}
                  >
                    {shortReportData.rangeText}
                  </th>
                </tr>
                <tr>
                  <th style={{ textAlign: 'left', fontWeight: 700, padding: '8px 12px' }}>NAME</th>
                  <th style={{ textAlign: 'left', fontWeight: 700, padding: '8px 12px' }}>CLIENT SITE</th>
                  <th style={{ textAlign: 'left', fontWeight: 700, padding: '8px 12px' }}>LEAVE DATES</th>
                  <th style={{ textAlign: 'center', fontWeight: 700, padding: '8px 12px', width: 120 }}>LEAVE DAYS</th>
                </tr>
              </thead>
              <tbody>
                {shortReportData.rows.map((r) => (
                  <tr key={r.id}>
                    <td style={{ textAlign: 'left', padding: '7px 12px' }}>{r.name.toUpperCase()}</td>
                    <td style={{ textAlign: 'left', padding: '7px 12px' }}>{r.site.toUpperCase()}</td>
                    <td style={{ textAlign: 'left', padding: '7px 12px', fontSize: 12 }}>{r.leaveDates}</td>
                    <td style={{ textAlign: 'center', fontWeight: 700, padding: '7px 12px' }}>
                      {r.leaveDays > 0 ? r.leaveDays : 'NIL'}
                    </td>
                  </tr>
                ))}
                {!shortReportData.rows.length && (
                  <tr>
                    <td colSpan="4" className="empty">No employees found for the selected scope.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

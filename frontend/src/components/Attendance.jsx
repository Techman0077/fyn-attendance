import { useState, useEffect, useMemo } from 'react';
import { STATUS_META, statusLabel, todayIST, isAttendanceDateLocked, isSundayDate, uid, cat, formatDateDMY, enumerateDateRange, findHolidaysOnDate, findHolidayForEmpDate } from '../utils.js';
import {
  fetchAttendance,
  upsertAttendanceBatch,
  submitSickLeaveRange,
  deleteAttendanceRecord,
  deleteAttendanceByEmpDate,
  createHoliday,
  updateHoliday,
  deleteHoliday,
} from '../lib/api.js';
import { hasPerm } from '../lib/permissions.js';
import { CheckIcon, EditIcon, TrashIcon, CalendarIcon } from './Icons.jsx';
import EmployeePhoto from './EmployeePhoto.jsx';

export default function Attendance({ employees, attendance, setAttendance, holidays = [], setHolidays, access, systemConfig }) {
  const defaultIn = systemConfig?.defaultInTime || '09:00';
  const defaultOut = systemConfig?.defaultOutTime || '18:00';

  const canAdd = hasPerm(access, 'attendance.add');
  const canEdit = hasPerm(access, 'attendance.edit');
  const canDelete = hasPerm(access, 'attendance.delete');
  const isSuperAdmin = Boolean(access?.is_super_admin);
  // Automatic next-day lock at 12:00 AM IST applies to Admin and all non-Super-Admin users.
  // Super Admin exclusively has override access to add, edit, or delete previous attendance records.
  const canManageHolidays = Boolean(isSuperAdmin || hasPerm(access, 'holidays.manage'));
  const userAssignedSite = access?.profile?.assigned_site || '';

  const [selectedDate, setSelectedDate] = useState(todayIST());
  const [selectedSite, setSelectedSite] = useState('');
  const [mode, setMode] = useState('bulk');
  const [bulkDrafts, setBulkDrafts] = useState({});
  const [bulkMsg, setBulkMsg] = useState('');
  const [bulkErr, setBulkErr] = useState('');
  const [busy, setBusy] = useState(false);

  const [indEmpId, setIndEmpId] = useState('');
  const [indForm, setIndForm] = useState({ status: '', inTime: '', outTime: '' });
  const [indMsg, setIndMsg] = useState('');
  const [indErr, setIndErr] = useState('');
  const [q, setQ] = useState('');

  // Sick Leave Date Range form state
  const [slEmpId, setSlEmpId] = useState('');
  const [slFrom, setSlFrom] = useState(todayIST());
  const [slTo, setSlTo] = useState(todayIST());
  const [slReason, setSlReason] = useState('');
  const [slMsg, setSlMsg] = useState('');
  const [slErr, setSlErr] = useState('');
  const [slBusy, setSlBusy] = useState(false);
  const [slConflicts, setSlConflicts] = useState(null); // array of { date, dmy, status }

  // Government Holiday form state
  const [holForm, setHolForm] = useState({
    id: '',
    date: todayIST(),
    name: '',
    site: isSuperAdmin ? 'ALL' : (userAssignedSite || 'ALL'),
  });
  const [holMsg, setHolMsg] = useState('');
  const [holErr, setHolErr] = useState('');
  const [holBusy, setHolBusy] = useState(false);

  const availableSites = useMemo(() => {
    const s = new Set();
    employees.forEach((e) => {
      if (e.site && String(e.site).trim()) s.add(String(e.site).trim());
    });
    holidays.forEach((h) => {
      if (h.site && h.site !== 'ALL' && String(h.site).trim()) s.add(String(h.site).trim());
    });
    if (userAssignedSite) s.add(userAssignedSite);
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [employees, holidays, userAssignedSite]);

  const filteredEmployees = useMemo(() => {
    if (!selectedSite) return employees;
    const key = selectedSite.trim().toLowerCase();
    return employees.filter((e) => (String(e.site || '').trim() || 'Unassigned').toLowerCase() === key);
  }, [employees, selectedSite]);

  const filteredEmpIdSet = useMemo(() => new Set(filteredEmployees.map((e) => e.id)), [filteredEmployees]);

  const holidaysOnSelectedDate = useMemo(
    () => findHolidaysOnDate(holidays, selectedDate),
    [holidays, selectedDate]
  );

  const t = todayIST();
  const isFuture = selectedDate > t;
  const isPast = isAttendanceDateLocked(selectedDate);
  const isSun = isSundayDate(selectedDate);
  // Locked for Admin and all non-Super-Admin users; Super Admin can exclusively override
  const prevBlocked = isPast && !isSuperAdmin;

  const dateRecordMap = useMemo(() => {
    const m = {};
    attendance.forEach((a) => {
      if (a.date === selectedDate) m[a.empId] = a;
    });
    return m;
  }, [attendance, selectedDate]);

  useEffect(() => {
    const next = {};
    employees.forEach((e) => {
      const existing = dateRecordMap[e.id];
      if (existing) {
        next[e.id] = {
          status: existing.status,
          inTime: existing.status === 'Present' ? (existing.inTime || defaultIn) : '',
          outTime: existing.status === 'Present' ? (existing.outTime || defaultOut) : '',
        };
      } else {
        next[e.id] = { status: '', inTime: '', outTime: '' };
      }
    });
    setBulkDrafts(next);
    setBulkErr('');
  }, [selectedDate, employees, dateRecordMap, defaultIn, defaultOut]);

  useEffect(() => {
    if (!indEmpId) {
      setIndForm({ status: '', inTime: '', outTime: '' });
      setIndErr('');
      return;
    }
    const existing = dateRecordMap[indEmpId];
    if (existing) {
      setIndForm({
        status: existing.status,
        inTime: existing.status === 'Present' ? (existing.inTime || defaultIn) : '',
        outTime: existing.status === 'Present' ? (existing.outTime || defaultOut) : '',
      });
    } else {
      setIndForm({ status: '', inTime: '', outTime: '' });
    }
    setIndErr('');
  }, [indEmpId, selectedDate, dateRecordMap, defaultIn, defaultOut]);

  const handleDateChange = (newDate) => {
    if (!newDate) return;
    setSelectedDate(newDate);
    setBulkMsg('');
    setBulkErr('');
    setIndMsg('');
    setIndErr('');
  };

  const upsertAttendanceRecords = async (entries) => {
    const prepared = entries.map(({ empId, date, status, inTime, outTime }) => {
      const existing = attendance.find((a) => a.empId === empId && a.date === date);
      return {
        id: existing?.id || uid(),
        empId,
        date,
        status,
        inTime: status === 'Present' ? inTime : '',
        outTime: status === 'Present' ? outTime : '',
      };
    });

    let savedRows;
    try {
      savedRows = await upsertAttendanceBatch(prepared);
    } catch (error) {
      // If a network drop/timeout occurred after sending the request, verify in MongoDB
      // whether the atomic upsert already committed so we never falsely report failure or lose data.
      if (error?.isNetworkError || error?.kind === 'timeout' || error?.kind === 'proxy_waking') {
        try {
          const latest = await fetchAttendance();
          const matched = prepared.map((p) =>
            latest.find(
              (r) =>
                r.empId === p.empId &&
                r.date === p.date &&
                r.status === p.status &&
                (p.status !== 'Present' || ((r.inTime || '') === (p.inTime || '') && (r.outTime || '') === (p.outTime || '')))
            )
          );
          if (matched.every(Boolean)) {
            setAttendance(latest);
            return;
          }
        } catch {
          // fall through to rethrow original error while keeping all draft inputs intact
        }
      }
      throw error;
    }

    setAttendance((prev) => {
      let next = [...prev];
      savedRows.forEach((rec) => {
        next = next.filter((a) => !(a.empId === rec.empId && a.date === rec.date));
        next.push(rec);
      });
      return next;
    });
  };

  const setBulkRow = (empId, field, value) => {
    setBulkMsg('');
    setBulkErr('');
    setBulkDrafts((prev) => {
      const cur = prev[empId] || { status: '', inTime: '', outTime: '' };
      if (field === 'status') {
        if (value === 'Present') {
          return {
            ...prev,
            [empId]: { status: value, inTime: cur.inTime || defaultIn, outTime: cur.outTime || defaultOut },
          };
        }
        return { ...prev, [empId]: { status: value, inTime: '', outTime: '' } };
      }
      return { ...prev, [empId]: { ...cur, [field]: value } };
    });
  };

  const markUnmarkedBulk = (status) => {
    setBulkMsg('');
    setBulkErr('');
    setBulkDrafts((prev) => {
      const next = { ...prev };
      filteredEmployees.forEach((e) => {
        if (!next[e.id]?.status) {
          next[e.id] = {
            status,
            inTime: status === 'Present' ? defaultIn : '',
            outTime: status === 'Present' ? defaultOut : '',
          };
        }
      });
      return next;
    });
  };

  const saveAllBulk = async () => {
    setBulkMsg('');
    setBulkErr('');
    if (!selectedDate) return setBulkErr('Please select a date.');
    if (prevBlocked) return setBulkErr(`Attendance for ${formatDateDMY(selectedDate)} is locked (12:00 AM IST next-day lock). Only Super Admin can add or edit previous attendance.`);
    if (!filteredEmployees.length) return setBulkErr(selectedSite ? `No employees found for client "${selectedSite}".` : 'Add employees first.');

    const toSave = [];
    for (const e of filteredEmployees) {
      const row = bulkDrafts[e.id];
      if (!row || !row.status) continue;
      const existing = dateRecordMap[e.id];
      // Already-saved rows are edited exclusively via the single Edit button in Saved Attendance Records
      if (existing) continue;
      if (!canAdd) {
        return setBulkErr('Your role does not have permission to add attendance records.');
      }
      if (row.status === 'Present' && row.inTime && row.outTime && row.outTime < row.inTime) {
        return setBulkErr(`Check-out time must be after check-in time for ${e.name} (${e.code}).`);
      }
      toSave.push({
        empId: e.id,
        date: selectedDate,
        status: row.status,
        inTime: row.inTime,
        outTime: row.outTime,
      });
    }

    if (!toSave.length) {
      return setBulkErr('No new unmarked attendance rows to save. Use the Edit button in Saved Attendance Records to update an existing entry.');
    }

    setBusy(true);
    try {
      await upsertAttendanceRecords(toSave);
      setBulkMsg(`Saved attendance for ${toSave.length} employee${toSave.length > 1 ? 's' : ''} on ${formatDateDMY(selectedDate)}.`);
    } catch (error) {
      setBulkErr(error?.message || 'Failed to save attendance.');
    } finally {
      setBusy(false);
    }
  };

  const clearSavedRow = async (empId) => {
    if (!canDelete) return;
    try {
      await deleteAttendanceByEmpDate(empId, selectedDate);
      setAttendance((prev) => prev.filter((a) => !(a.empId === empId && a.date === selectedDate)));
      setBulkMsg('');
    } catch (error) {
      alert(error?.message || 'Could not clear attendance record.');
    }
  };

  const selectIndStatus = (status) => {
    setIndMsg('');
    setIndErr('');
    setIndForm((prev) => ({
      status,
      inTime: status === 'Present' ? (prev.inTime || defaultIn) : '',
      outTime: status === 'Present' ? (prev.outTime || defaultOut) : '',
    }));
  };

  const saveIndividual = async () => {
    setIndMsg('');
    setIndErr('');
    if (!selectedDate) return setIndErr('Select a date first.');
    if (prevBlocked) return setIndErr(`Attendance for ${formatDateDMY(selectedDate)} is locked (12:00 AM IST next-day lock). Only Super Admin can add or edit previous attendance.`);
    if (!indEmpId) return setIndErr('Select an employee.');
    const existing = dateRecordMap[indEmpId];
    if (existing && !canEdit) return setIndErr('Your role does not have permission to edit existing attendance.');
    if (!existing && !canAdd) return setIndErr('Your role does not have permission to add attendance.');
    if (!indForm.status) return setIndErr('Select an attendance status (P, A, CL, SL, Sunday, or Gov. Holiday).');
    if (indForm.status === 'Present' && indForm.inTime && indForm.outTime && indForm.outTime < indForm.inTime) {
      return setIndErr('Check-out time must be after check-in time.');
    }

    setBusy(true);
    try {
      await upsertAttendanceRecords([
        {
          empId: indEmpId,
          date: selectedDate,
          status: indForm.status,
          inTime: indForm.inTime,
          outTime: indForm.outTime,
        },
      ]);
      const e = employees.find((x) => x.id === indEmpId);
      setIndMsg(`Saved ${statusLabel(indForm.status)} for ${e?.name || 'employee'} on ${formatDateDMY(selectedDate)}.`);
    } catch (error) {
      setIndErr(error?.message || 'Failed to save attendance.');
    } finally {
      setBusy(false);
    }
  };

  const slDateList = useMemo(() => enumerateDateRange(slFrom, slTo), [slFrom, slTo]);
  const slInvalidRange = Boolean(slFrom && slTo && slTo < slFrom);
  const slOverLimit = slDateList.length > 366;
  const slPastBlocked = Boolean(slFrom && isAttendanceDateLocked(slFrom) && !isSuperAdmin);
  const slSelectedEmp = slEmpId ? employees.find((x) => x.id === slEmpId) : null;

  const mergeAttendanceRecords = (savedRows) => {
    if (!Array.isArray(savedRows) || !savedRows.length) return;
    setAttendance((prev) => {
      const next = [...prev];
      const byKey = new Map(next.map((a, idx) => [`${a.empId}__${a.date}`, idx]));
      savedRows.forEach((rec) => {
        const key = `${rec.empId}__${rec.date}`;
        if (byKey.has(key)) {
          next[byKey.get(key)] = rec;
        } else {
          byKey.set(key, next.length);
          next.push(rec);
        }
      });
      return next;
    });
  };

  const handleSickLeaveSubmit = async (conflictMode = '') => {
    setSlMsg('');
    setSlErr('');
    if (!slEmpId) return setSlErr('Please select an employee.');
    if (!slFrom || !slTo) return setSlErr('Please select both From Date and To Date.');
    if (slInvalidRange) return setSlErr('To Date cannot be earlier than From Date.');
    if (slOverLimit) return setSlErr('Date range cannot exceed 366 days at once.');
    if (slPastBlocked) return setSlErr(`Cannot mark Sick Leave for past date (${formatDateDMY(slFrom)}). Attendance locks automatically at 12:00 AM IST. Only Super Admin can modify previous attendance.`);
    if (!canAdd && !canEdit) return setSlErr('Your role does not have permission to mark attendance.');

    setSlBusy(true);
    try {
      const res = await submitSickLeaveRange({
        empId: slEmpId,
        fromDate: slFrom,
        toDate: slTo,
        reason: slReason.trim(),
        conflictMode,
      });
      mergeAttendanceRecords(res.attendance);
      setSlConflicts(null);
      const empName = slSelectedEmp?.name || 'employee';
      const skipNote = res.skippedCount > 0 ? ` (${res.skippedCount} existing date${res.skippedCount === 1 ? '' : 's'} skipped)` : '';
      setSlMsg(
        `Sick Leave saved for ${empName}: ${formatDateDMY(slFrom)} to ${formatDateDMY(slTo)} — ${res.savedCount} day${res.savedCount === 1 ? '' : 's'} marked${skipNote}.`
      );
      if (res.savedCount > 0) setSlReason('');
    } catch (error) {
      if (error?.status === 409 && Array.isArray(error.conflicts) && error.conflicts.length > 0) {
        setSlConflicts(error.conflicts);
        setSlErr('');
      } else {
        setSlConflicts(null);
        setSlErr(error?.message || 'Failed to save Sick Leave date range.');
      }
    } finally {
      setSlBusy(false);
    }
  };

  const handleSaveHoliday = async (e) => {
    e.preventDefault();
    setHolErr('');
    setHolMsg('');
    if (!holForm.date) return setHolErr('Please select a holiday date.');
    if (!holForm.name.trim()) return setHolErr('Please enter a holiday name.');
    const targetSite = String(holForm.site || (isSuperAdmin ? 'ALL' : userAssignedSite)).trim();
    if (!targetSite) return setHolErr('Please select a warehouse/site.');

    setHolBusy(true);
    try {
      if (holForm.id) {
        const updated = await updateHoliday(holForm.id, {
          date: holForm.date,
          name: holForm.name.trim(),
          site: targetSite,
        });
        setHolidays?.((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
        setHolMsg(`Updated Government Holiday "${updated.name}" (${formatDateDMY(updated.date)}).`);
      } else {
        const created = await createHoliday({
          date: holForm.date,
          name: holForm.name.trim(),
          site: targetSite,
        });
        setHolidays?.((prev) =>
          [...prev, created].sort((a, b) => b.date.localeCompare(a.date))
        );
        setHolMsg(`Saved Government Holiday "${created.name}" on ${formatDateDMY(created.date)} (${created.site === 'ALL' ? 'All Sites' : created.site}).`);
      }
      setHolForm({
        id: '',
        date: selectedDate,
        name: '',
        site: isSuperAdmin ? 'ALL' : (userAssignedSite || 'ALL'),
      });
    } catch (error) {
      setHolErr(error?.message || 'Could not save Government Holiday.');
    } finally {
      setHolBusy(false);
    }
  };

  const handleEditHoliday = (h) => {
    setHolErr('');
    setHolMsg('');
    setHolForm({
      id: h.id,
      date: h.date,
      name: h.name,
      site: h.site || 'ALL',
    });
  };

  const handleDeleteHoliday = async (h) => {
    if (!confirm(`Delete Government Holiday "${h.name}" on ${formatDateDMY(h.date)} (${h.site === 'ALL' ? 'All Sites' : h.site})?`)) return;
    setHolErr('');
    setHolMsg('');
    setHolBusy(true);
    try {
      await deleteHoliday(h.id);
      setHolidays?.((prev) => prev.filter((x) => x.id !== h.id));
      if (holForm.id === h.id) {
        setHolForm({ id: '', date: selectedDate, name: '', site: isSuperAdmin ? 'ALL' : (userAssignedSite || 'ALL') });
      }
      setHolMsg(`Deleted Government Holiday "${h.name}".`);
    } catch (error) {
      setHolErr(error?.message || 'Could not delete Government Holiday.');
    } finally {
      setHolBusy(false);
    }
  };

  const emp = (id) => employees.find((e) => e.id === id);
  const selectedIndEmp = indEmpId ? emp(indEmpId) : null;
  const savedIndRecord = indEmpId ? dateRecordMap[indEmpId] : null;
  const selectedIndHoliday = selectedIndEmp ? findHolidayForEmpDate(holidays, selectedIndEmp, selectedDate) : null;

  const dateStats = useMemo(() => {
    const recs = filteredEmployees
      .map((e) => dateRecordMap[e.id])
      .filter(Boolean);
    return {
      marked: recs.length,
      present: recs.filter((r) => r.status === 'Present').length,
      absent: recs.filter((r) => r.status === 'Absent / LOP').length,
      leave: recs.filter((r) => cat(r.status) === 'leave').length,
      sunday: recs.filter((r) => r.status === 'Sunday').length,
      holiday: recs.filter((r) => r.status === 'Government Holiday').length,
    };
  }, [dateRecordMap, filteredEmployees]);

  const list = [...attendance]
    .filter((a) => !selectedSite || filteredEmpIdSet.has(a.empId))
    .filter((a) =>
      `${emp(a.empId)?.name || ''} ${emp(a.empId)?.code || ''} ${emp(a.empId)?.site || ''} ${a.date} ${formatDateDMY(a.date)} ${a.status} ${a.reason || ''}`
        .toLowerCase()
        .includes(q.toLowerCase())
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div>
      <div className="bar">
        <h2 className="title">Attendance</h2>
        <div className="date-picker-box">
          <label className="inline-label">
            <span>Select Date</span>
            <input
              type="date"
              value={selectedDate}
              min={isSuperAdmin ? undefined : t}
              onChange={(e) => handleDateChange(e.target.value)}
              aria-label="Attendance Date"
            />
          </label>
          <button type="button" className="btn-sm" onClick={() => handleDateChange(t)}>
            Today
          </button>
          {selectedDate === t && <span className="tag present">Today (Editable)</span>}
          {isPast && isSuperAdmin && <span className="tag holiday">Past Date (Super Admin Edit)</span>}
          {isPast && !isSuperAdmin && <span className="tag absent">Locked</span>}
          {isSun && <span className="tag sunday">Sunday</span>}
          {holidaysOnSelectedDate.length > 0 && <span className="tag holiday">Gov. Holiday</span>}
          {isFuture && <span className="tag future-pill">Future Date</span>}
        </div>
      </div>

      <div className="att-toolbar panel">
        <div className="mode-tabs" role="tablist" aria-label="Attendance Entry Mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'bulk'}
            className={mode === 'bulk' ? 'tab-btn active' : 'tab-btn'}
            onClick={() => { setMode('bulk'); setBulkMsg(''); setBulkErr(''); }}
          >
            Option 1: Date-wise Bulk Attendance
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'individual'}
            className={mode === 'individual' ? 'tab-btn active' : 'tab-btn'}
            onClick={() => { setMode('individual'); setIndMsg(''); setIndErr(''); }}
          >
            Option 2: Individual Employee Attendance
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'holidays'}
            className={mode === 'holidays' ? 'tab-btn active' : 'tab-btn'}
            onClick={() => { setMode('holidays'); setHolMsg(''); setHolErr(''); }}
          >
            Option 3: Government Holiday ({holidays.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'sickleave'}
            className={mode === 'sickleave' ? 'tab-btn active' : 'tab-btn'}
            onClick={() => { setMode('sickleave'); setSlMsg(''); setSlErr(''); setSlConflicts(null); }}
          >
            Option 4: Sick Leave (Date Range)
          </button>
        </div>

        <div className="att-mini-stats">
          <span>Marked: <strong>{dateStats.marked}/{filteredEmployees.length}</strong></span>
          <span className="dot-sep">•</span>
          <span className="c-present">P: <strong>{dateStats.present}</strong></span>
          <span className="c-absent">A: <strong>{dateStats.absent}</strong></span>
          <span className="c-leave">Leave: <strong>{dateStats.leave}</strong></span>
          <span className="c-sunday">Sun: <strong>{dateStats.sunday}</strong></span>
          <span className="c-holiday">GH: <strong>{dateStats.holiday}</strong></span>
        </div>
      </div>

      {availableSites.length > 0 && (
        <div className="panel client-menu-panel" aria-label="Client-wise Attendance Filter">
          <div className="client-menu-head">
            <strong>Client-wise Menu:</strong>
            {selectedSite && (
              <span className="tag holiday">Active: {selectedSite} ({filteredEmployees.length})</span>
            )}
          </div>
          <div className="client-pills-bar" role="group" aria-label="Select Client Site">
            <button
              type="button"
              className={!selectedSite ? 'tab-btn active btn-sm' : 'tab-btn btn-sm'}
              onClick={() => { setSelectedSite(''); setIndEmpId(''); setSlEmpId(''); setSlConflicts(null); }}
            >
              All Clients ({employees.length})
            </button>
            {availableSites.map((s) => {
              const count = employees.filter((e) => (String(e.site || '').trim() || 'Unassigned').toLowerCase() === s.toLowerCase()).length;
              return (
                <button
                  key={s}
                  type="button"
                  className={selectedSite === s ? 'tab-btn active btn-sm' : 'tab-btn btn-sm'}
                  onClick={() => {
                    setSelectedSite(s);
                    setIndEmpId('');
                    setSlEmpId('');
                    setSlConflicts(null);
                    if (isSuperAdmin) {
                      setHolForm((p) => ({ ...p, site: s }));
                    }
                  }}
                >
                  {s} ({count})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {prevBlocked && (
        <div className="alert">
          Attendance for <strong>{formatDateDMY(selectedDate)}</strong> is locked (automatic next-day lock at 12:00 AM IST). View only — only Super Admin can add, edit, or delete previous attendance records.
        </div>
      )}

      {isPast && isSuperAdmin && (
        <div className="info-banner">
          <strong>Super Admin Override Active — {formatDateDMY(selectedDate)}:</strong> This previous date is locked for Admin and Users, but you can add, edit, or delete attendance records. All modifications are recorded in Activity Logs with your username and timestamp.
        </div>
      )}

      {holidaysOnSelectedDate.length > 0 && (
        <div className="holiday-banner">
          <strong>Government Holiday on {formatDateDMY(selectedDate)}:</strong>{' '}
          {holidaysOnSelectedDate.map((h) => `${h.name} (${h.site === 'ALL' ? 'All Sites' : h.site})`).join(' • ')}
          {' '}— excluded from working days &amp; Absent/LOP.
        </div>
      )}

      {isFuture && (
        <div className="info-banner">
          Selected date (<strong>{formatDateDMY(selectedDate)}</strong>) is a future date. Records are not automatically marked Present or Absent — you may manually set statuses if needed.
        </div>
      )}

      {!employees.length && (
        <div className="alert">Add employees on the Employees page first to mark attendance.</div>
      )}

      {mode === 'bulk' && (
        <div className="panel">
          <div className="bar">
            <div>
              <h3 style={{ margin: 0 }}>Bulk Attendance — {formatDateDMY(selectedDate)}{selectedSite ? ` (${selectedSite})` : ''}</h3>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                Mark attendance for {selectedSite ? `${selectedSite} employees` : 'all employees'} on {formatDateDMY(selectedDate)}. Existing records load automatically.
              </p>
            </div>
            {(canAdd || canEdit) && !prevBlocked && (
              <div className="bulk-quick-actions">
                {!isFuture && employees.length > 0 && (
                  <button type="button" className="btn-sm" onClick={() => markUnmarkedBulk('Present')}>
                    Mark Unmarked as P – Present
                  </button>
                )}
                {isSun && employees.length > 0 && (
                  <button type="button" className="btn-sm" onClick={() => markUnmarkedBulk('Sunday')}>
                    Mark Unmarked as Sunday
                  </button>
                )}
                {holidaysOnSelectedDate.length > 0 && employees.length > 0 && (
                  <button type="button" className="btn-sm holiday-btn" onClick={() => markUnmarkedBulk('Government Holiday')}>
                    Mark Unmarked as Gov. Holiday
                  </button>
                )}
              </div>
            )}
          </div>

          {bulkErr && <div className="alert">{bulkErr}</div>}
          {bulkMsg && <div className="ok-banner">{bulkMsg}</div>}

          <div className="tablewrap" style={{ marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>Employee ID</th>
                  <th>Employee Name</th>
                  <th>Designation</th>
                  <th>Attendance Status</th>
                  <th>Check-in Time</th>
                  <th>Check-out Time</th>
                  <th>Saved</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((e) => {
                  const row = bulkDrafts[e.id] || { status: '', inTime: '', outTime: '' };
                  const savedRec = dateRecordMap[e.id];
                  const noTime = row.status !== 'Present';
                  const rowDisabled = prevBlocked || Boolean(savedRec) || !canAdd;
                  return (
                    <tr key={e.id} className={savedRec ? 'row-saved' : ''}>
                      <td><strong>{e.code}</strong></td>
                      <td>{e.name}</td>
                      <td>{e.designation}</td>
                      <td style={{ minWidth: 195 }}>
                        <select
                          aria-label={`Status for ${e.name}`}
                          value={row.status}
                          disabled={rowDisabled}
                          onChange={(ev) => setBulkRow(e.id, 'status', ev.target.value)}
                          className={row.status ? `status-select ${cat(row.status)}` : 'status-select'}
                        >
                          <option value="">-- Select Status --</option>
                          {STATUS_META.map((s) => (
                            <option key={s.value} value={s.value}>{s.label}</option>
                          ))}
                        </select>
                      </td>
                      <td style={{ minWidth: 130 }}>
                        <input
                          type="time"
                          aria-label={`Check-in time for ${e.name}`}
                          disabled={noTime || rowDisabled}
                          value={noTime ? '' : row.inTime}
                          onChange={(ev) => setBulkRow(e.id, 'inTime', ev.target.value)}
                        />
                      </td>
                      <td style={{ minWidth: 130 }}>
                        <input
                          type="time"
                          aria-label={`Check-out time for ${e.name}`}
                          disabled={noTime || rowDisabled}
                          value={noTime ? '' : row.outTime}
                          onChange={(ev) => setBulkRow(e.id, 'outTime', ev.target.value)}
                        />
                      </td>
                      <td className="actions">
                        {savedRec ? (
                          <div className="saved-cell">
                            <span className={`tag ${cat(savedRec.status)}`}>{statusLabel(savedRec.status)}</span>
                          </div>
                        ) : (
                          <span className="muted">Not saved</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!filteredEmployees.length && (
                  <tr>
                    <td colSpan="7" className="empty">No employees available{selectedSite ? ` for ${selectedSite}` : ''}.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {employees.length > 0 && (canAdd || canEdit) && !prevBlocked && (
            <div className="row-end">
              <button type="button" className="primary btn-icon" onClick={saveAllBulk} disabled={busy}>
                <CheckIcon /> {busy ? 'Saving...' : 'Save All Attendance'}
              </button>
            </div>
          )}
        </div>
      )}

      {mode === 'individual' && (
        <div className="panel">
          <h3>Individual Employee Attendance — {formatDateDMY(selectedDate)}</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Select an employee for <strong>{formatDateDMY(selectedDate)}</strong> to view or update their status. Saving updates only this employee and syncs with the bulk table.
          </p>

          <div className="form" style={{ marginBottom: 16 }}>
            <label>
              Select Employee
              <select
                value={indEmpId}
                onChange={(e) => {
                  setIndEmpId(e.target.value);
                  setIndMsg('');
                  setIndErr('');
                }}
              >
                <option value="">-- Choose an employee --</option>
                {filteredEmployees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.code} - {e.name} ({e.designation}){e.site ? ` • ${e.site}` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {selectedIndEmp ? (
            <div className="ind-card">
              <div className="ind-emp-head">
                <div className="ind-emp-info">
                  <EmployeePhoto src={selectedIndEmp.photo} alt={selectedIndEmp.name} className="thumb" />
                  <div>
                    <strong>{selectedIndEmp.name}</strong>
                    <div className="muted">
                      ID: {selectedIndEmp.code} • {selectedIndEmp.designation} • Site: {selectedIndEmp.site}
                    </div>
                  </div>
                </div>
                <div>
                  {savedIndRecord ? (
                    <span className={`tag ${cat(savedIndRecord.status)}`}>
                      Saved: {statusLabel(savedIndRecord.status)}
                      {savedIndRecord.inTime ? ` (${savedIndRecord.inTime}–${savedIndRecord.outTime || ''})` : ''}
                    </span>
                  ) : (
                    <span className="tag future-pill">No saved attendance for {formatDateDMY(selectedDate)}</span>
                  )}
                </div>
              </div>

              <div className="ind-section-label">Primary Status (P / A)</div>
              <div className="pa-grid">
                <button
                  type="button"
                  disabled={prevBlocked}
                  className={`pa-btn present ${indForm.status === 'Present' ? 'selected' : ''}`}
                  onClick={() => selectIndStatus('Present')}
                >
                  <span className="pa-code">P</span>
                  <span>
                    <strong>Present</strong>
                    <small>Mark employee as present</small>
                  </span>
                </button>
                <button
                  type="button"
                  disabled={prevBlocked}
                  className={`pa-btn absent ${indForm.status === 'Absent / LOP' ? 'selected' : ''}`}
                  onClick={() => selectIndStatus('Absent / LOP')}
                >
                  <span className="pa-code">A</span>
                  <span>
                    <strong>Absent / LOP</strong>
                    <small>Loss of pay / absent</small>
                  </span>
                </button>
              </div>

              <div className="ind-section-label">Leave, Sunday &amp; Government Holiday Options</div>
              {selectedIndHoliday && (
                <div className="holiday-banner" style={{ marginBottom: 10 }}>
                  Applicable holiday for <strong>{selectedIndEmp.site || 'this site'}</strong>:{' '}
                  <strong>{selectedIndHoliday.name}</strong> ({formatDateDMY(selectedIndHoliday.date)})
                </div>
              )}
              <div className="other-status-grid">
                {STATUS_META.filter((s) => s.value !== 'Present' && s.value !== 'Absent / LOP').map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    disabled={prevBlocked}
                    className={`status-chip ${s.cat} ${indForm.status === s.value ? 'selected' : ''}`}
                    onClick={() => selectIndStatus(s.value)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="form" style={{ marginTop: 16 }}>
                <label>
                  Check-in Time
                  <input
                    type="time"
                    disabled={indForm.status !== 'Present' || prevBlocked}
                    value={indForm.status === 'Present' ? indForm.inTime : ''}
                    onChange={(e) => { setIndForm((p) => ({ ...p, inTime: e.target.value })); setIndErr(''); }}
                  />
                </label>
                <label>
                  Check-out Time
                  <input
                    type="time"
                    disabled={indForm.status !== 'Present' || prevBlocked}
                    value={indForm.status === 'Present' ? indForm.outTime : ''}
                    onChange={(e) => { setIndForm((p) => ({ ...p, outTime: e.target.value })); setIndErr(''); }}
                  />
                </label>
              </div>

              {indErr && <div className="alert">{indErr}</div>}
              {indMsg && <div className="ok-banner">{indMsg}</div>}

              <div className="row-end">
                {(canAdd || canEdit) && !prevBlocked && (
                  <button type="button" className="primary btn-icon" onClick={saveIndividual} disabled={busy}>
                    <CheckIcon /> {busy ? 'Saving...' : savedIndRecord ? 'Update Attendance' : 'Save Attendance'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="empty">Choose an employee above to mark or update attendance for {formatDateDMY(selectedDate)}.</p>
          )}
        </div>
      )}

      {mode === 'holidays' && (
        <div className="panel">
          <div className="bar">
            <div>
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <CalendarIcon size={18} /> Government Holiday Management
              </h3>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                Manually declare Government Holidays per site or for all sites. Holidays are shown in purple on calendars, excluded from working days, and never counted as Absent/LOP.
              </p>
            </div>
          </div>

          {canManageHolidays ? (
            <form onSubmit={handleSaveHoliday} className="holiday-form-box">
              <div className="form">
                <label>
                  Holiday Date *
                  <input
                    type="date"
                    required
                    value={holForm.date}
                    onChange={(e) => setHolForm((p) => ({ ...p, date: e.target.value }))}
                  />
                </label>
                <label>
                  Holiday Name *
                  <input
                    type="text"
                    required
                    placeholder="e.g. Christmas, Pongal, Independence Day"
                    value={holForm.name}
                    onChange={(e) => setHolForm((p) => ({ ...p, name: e.target.value }))}
                  />
                </label>
                <label>
                  Warehouse / Site *
                  <select
                    value={holForm.site}
                    disabled={!isSuperAdmin && Boolean(userAssignedSite)}
                    onChange={(e) => setHolForm((p) => ({ ...p, site: e.target.value }))}
                  >
                    {isSuperAdmin && <option value="ALL">All Sites</option>}
                    {availableSites.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Status
                  <input type="text" readOnly value="Government Holiday" />
                </label>
              </div>
              {holErr && <div className="alert">{holErr}</div>}
              {holMsg && <div className="ok-banner">{holMsg}</div>}
              <div className="row-end">
                {holForm.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setHolErr('');
                      setHolForm({ id: '', date: selectedDate, name: '', site: isSuperAdmin ? 'ALL' : (userAssignedSite || 'ALL') });
                    }}
                  >
                    Cancel Edit
                  </button>
                )}
                <button type="submit" className="primary btn-icon holiday-submit-btn" disabled={holBusy}>
                  <CheckIcon /> {holBusy ? 'Saving...' : holForm.id ? 'Update Holiday' : 'Save Government Holiday'}
                </button>
              </div>
            </form>
          ) : (
            <div className="info-banner">
              You have view-only access to Government Holidays. Only authorized Admin and Super Admin users can add, edit, or delete holidays.
            </div>
          )}

          <div className="tablewrap" style={{ marginTop: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Holiday Name</th>
                  <th>Site / Warehouse</th>
                  <th>Status</th>
                  {canManageHolidays && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {holidays.map((h) => {
                  const canEditThis =
                    isSuperAdmin ||
                    (canManageHolidays &&
                      h.site !== 'ALL' &&
                      (!userAssignedSite || h.site.toLowerCase() === userAssignedSite.toLowerCase()));
                  return (
                    <tr key={h.id}>
                      <td><strong>{formatDateDMY(h.date)}</strong></td>
                      <td>{h.name}</td>
                      <td>{h.site === 'ALL' ? 'All Sites' : h.site}</td>
                      <td><span className="tag holiday">Government Holiday</span></td>
                      {canManageHolidays && (
                        <td className="actions">
                          {canEditThis ? (
                            <div className="action-group">
                              <button type="button" className="btn-sm btn-icon" onClick={() => handleEditHoliday(h)}>
                                <EditIcon size={14} /> Edit
                              </button>
                              <button type="button" className="btn-sm btn-icon danger" disabled={holBusy} onClick={() => handleDeleteHoliday(h)}>
                                <TrashIcon size={14} /> Delete
                              </button>
                            </div>
                          ) : (
                            <span className="muted">Super Admin only</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
                {!holidays.length && (
                  <tr>
                    <td colSpan={canManageHolidays ? 5 : 4} className="empty">
                      No Government Holidays declared yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'sickleave' && (
        <div className="panel">
          <div className="bar">
            <div>
              <h3 style={{ margin: 0 }}>Sick Leave — Date Range Entry</h3>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                Select an employee, From Date, and To Date to automatically mark individual daily <strong>Sick Leave</strong> records for every date in the range.
              </p>
            </div>
            {slDateList.length > 0 && !slInvalidRange && (
              <span className="tag leave sl-duration-badge">
                Total: {slDateList.length} Day{slDateList.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          {!(canAdd || canEdit) ? (
            <div className="alert">Your role does not have permission to mark Sick Leave attendance.</div>
          ) : (
            <form
              className="sl-range-form"
              onSubmit={(e) => {
                e.preventDefault();
                handleSickLeaveSubmit('');
              }}
            >
              <div className="form">
                <label>
                  Employee *
                  <select
                    required
                    value={slEmpId}
                    onChange={(e) => {
                      setSlEmpId(e.target.value);
                      setSlMsg('');
                      setSlErr('');
                      setSlConflicts(null);
                    }}
                  >
                    <option value="">-- Choose an employee --</option>
                    {filteredEmployees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.code} - {e.name} ({e.designation}){e.site ? ` • ${e.site}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  From Date (DD-MM-YYYY: {formatDateDMY(slFrom)}) *
                  <input
                    type="date"
                    required
                    value={slFrom}
                    min={isSuperAdmin ? undefined : t}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSlFrom(val);
                      if (val && slTo && slTo < val) setSlTo(val);
                      setSlMsg('');
                      setSlErr('');
                      setSlConflicts(null);
                    }}
                  />
                </label>
                <label>
                  To Date (DD-MM-YYYY: {formatDateDMY(slTo)}) *
                  <input
                    type="date"
                    required
                    value={slTo}
                    min={isSuperAdmin ? (slFrom || undefined) : (slFrom || t)}
                    onChange={(e) => {
                      setSlTo(e.target.value);
                      setSlMsg('');
                      setSlErr('');
                      setSlConflicts(null);
                    }}
                  />
                </label>
                <label>
                  Reason (optional)
                  <input
                    type="text"
                    maxLength={300}
                    placeholder="e.g. Fever, medical checkup, hospitalization..."
                    value={slReason}
                    onChange={(e) => {
                      setSlReason(e.target.value);
                      setSlMsg('');
                    }}
                  />
                </label>
              </div>

              {slInvalidRange && (
                <div className="alert">To Date ({formatDateDMY(slTo)}) cannot be earlier than From Date ({formatDateDMY(slFrom)}).</div>
              )}
              {slOverLimit && (
                <div className="alert">Date range cannot exceed 366 days at once.</div>
              )}
              {slPastBlocked && (
                <div className="alert">Past dates are locked (12:00 AM IST next-day lock). Only Super Admin can modify previous attendance.</div>
              )}

              {!slInvalidRange && !slOverLimit && slDateList.length > 0 && (
                <div className="sl-preview-box">
                  <div className="sl-preview-head">
                    <strong>
                      {formatDateDMY(slFrom)} to {formatDateDMY(slTo)} — {slDateList.length} day{slDateList.length === 1 ? '' : 's'} will be marked as Sick Leave
                    </strong>
                  </div>
                  <div className="sl-date-chips">
                    {slDateList.slice(0, 14).map((d) => (
                      <span key={d} className="tag leave">{formatDateDMY(d)}</span>
                    ))}
                    {slDateList.length > 14 && (
                      <span className="tag future-pill">+{slDateList.length - 14} more day(s)</span>
                    )}
                  </div>
                </div>
              )}

              {slConflicts && slConflicts.length > 0 && (
                <div className="sl-conflict-box" role="alert">
                  <p style={{ margin: '0 0 8px' }}>
                    <strong>Attendance already exists for {slConflicts.length} date{slConflicts.length === 1 ? '' : 's'} in this range:</strong>
                  </p>
                  <div className="sl-date-chips" style={{ marginBottom: 10 }}>
                    {slConflicts.map((c) => (
                      <span key={c.date} className={`tag ${cat(c.status)}`}>
                        {c.dmy} — {statusLabel(c.status)}
                      </span>
                    ))}
                  </div>
                  <div className="bulk-quick-actions">
                    <button
                      type="button"
                      className="btn-sm primary"
                      disabled={slBusy}
                      onClick={() => handleSickLeaveSubmit('skip')}
                    >
                      Skip Existing &amp; Save Remaining
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn-sm danger"
                        disabled={slBusy}
                        onClick={() => handleSickLeaveSubmit('overwrite')}
                      >
                        Overwrite Existing with Sick Leave
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-sm"
                      disabled={slBusy}
                      onClick={() => setSlConflicts(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {slErr && <div className="alert">{slErr}</div>}
              {slMsg && <div className="ok-banner">{slMsg}</div>}

              <div className="row-end">
                <button
                  type="submit"
                  className="primary btn-icon"
                  disabled={slBusy || !slEmpId || slInvalidRange || slOverLimit || slPastBlocked}
                >
                  <CheckIcon /> {slBusy ? 'Saving...' : `Submit Sick Leave (${slDateList.length} Day${slDateList.length === 1 ? '' : 's'})`}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <div className="bar" style={{ marginTop: 22 }}>
        <h3>Saved Attendance Records ({list.length})</h3>
        <input
          className="search"
          placeholder="Search records by employee, date, status..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <div className="panel tablewrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Employee ID</th>
              <th>Employee Name</th>
              <th>Designation</th>
              <th>Status</th>
              <th>Check-in</th>
              <th>Check-out</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {list.map((a) => {
              const e = emp(a.empId);
              return (
                <tr key={a.id}>
                  <td>{formatDateDMY(a.date)}</td>
                  <td>{e?.code || '-'}</td>
                  <td>{e?.name || 'Deleted Employee'}</td>
                  <td>{e?.designation || '-'}</td>
                  <td>
                    <span className={`tag ${cat(a.status)}`}>{statusLabel(a.status)}</span>
                    {a.reason && (
                      <div className="muted" style={{ fontSize: 11, marginTop: 2, maxWidth: 180 }}>
                        {a.reason}
                      </div>
                    )}
                    {a.previousOverride && a.updatedByName && (
                      <div className="muted" style={{ fontSize: 10, marginTop: 2 }}>
                        Edited by {a.updatedByName}{a.updatedAt ? ` • ${formatDateDMY(a.updatedAt.slice(0, 10))} ${a.updatedAt.slice(11, 16)}` : ''}
                      </div>
                    )}
                  </td>
                  <td>{a.inTime || '-'}</td>
                  <td>{a.outTime || '-'}</td>
                  <td className="actions">
                    <div className="action-group">
                      {(a.locked || isAttendanceDateLocked(a.date)) && !isSuperAdmin ? (
                        <span className="tag future-pill" title="Locked automatically at 12:00 AM IST next day. Only Super Admin can edit previous attendance.">
                          Locked
                        </span>
                      ) : (
                        <>
                          {(a.locked || isAttendanceDateLocked(a.date)) && isSuperAdmin && (
                            <span className="tag holiday" title="Past date — locked for Admin & Users, editable by Super Admin">
                              Past
                            </span>
                          )}
                          {(canEdit || isSuperAdmin) && (
                            <button
                              type="button"
                              className="btn-sm btn-icon"
                              onClick={() => {
                                setSelectedDate(a.date);
                                setIndEmpId(a.empId);
                                setMode('individual');
                                setIndMsg('');
                                setIndErr('');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                            >
                              <EditIcon size={14} /> Edit
                            </button>
                          )}
                          {(canDelete || isSuperAdmin) && (
                            <button
                              type="button"
                              className="btn-sm btn-icon danger"
                              onClick={async () => {
                                if (!confirm('Delete this record?')) return;
                                try {
                                  await deleteAttendanceRecord(a);
                                  setAttendance((p) => p.filter((x) => x.id !== a.id));
                                } catch (error) {
                                  alert(error?.message || 'Could not delete record.');
                                }
                              }}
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
            {!list.length && (
              <tr>
                <td colSpan="8" className="empty">No attendance records yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

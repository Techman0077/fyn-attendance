import { Router } from 'express';
import { col, nowSqlDateTime } from '../db/connection.js';
import { isEmployeeAccessible, requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { shortId } from '../utils/crypto.js';

const router = Router();

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Current calendar date (YYYY-MM-DD) strictly in Asia/Kolkata (IST) timezone
export function todayIST(now = new Date()) {
  return IST_DATE_FORMATTER.format(now);
}

export function isAttendanceLocked(dateStr, now = new Date()) {
  if (!isValidIsoDate(dateStr)) return false;
  return String(dateStr).slice(0, 10) < todayIST(now);
}

const lockedMessage = (dateStr) =>
  `Attendance for ${formatDateDMY(dateStr)} is locked (automatic lock at 12:00 AM IST on the next day). Only Super Admin can add, edit, or delete previous attendance records.`;

const mapAtt = (r, refTodayIST = todayIST()) => ({
  id: r.id,
  empId: r.emp_id,
  date: r.date,
  status: r.status,
  inTime: r.in_time || '',
  outTime: r.out_time || '',
  reason: r.reason || '',
  locked: Boolean(r.date && r.date < refTodayIST),
  previousOverride: Boolean(r.previous_override),
  updatedByName: r.updated_by_name || r.override_by_name || '',
  updatedByUsername: r.updated_by_username || r.override_by_username || '',
  updatedAt: r.updated_at || r.created_at || '',
});

const ALLOWED_STATUSES = new Set([
  'Present',
  'Absent / LOP',
  'Casual Leave',
  'Sick Leave',
  'Sunday',
  'Government Holiday',
]);

function isValidIsoDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(str || ''))) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function formatDateDMY(iso) {
  if (!isValidIsoDate(iso)) return String(iso || '');
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

// Timezone-safe inclusive YYYY-MM-DD enumeration using pure UTC calendar math
function enumerateDateRange(fromDate, toDate) {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  const startMs = Date.UTC(fy, fm - 1, fd);
  const endMs = Date.UTC(ty, tm - 1, td);
  const dates = [];
  for (let ms = startMs; ms <= endMs; ms += 86400000) {
    const dt = new Date(ms);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const day = String(dt.getUTCDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${day}`);
  }
  return dates;
}

router.get(
  '/',
  requireAuth,
  requireAnyPerm(['attendance.view', 'calendar.view', 'reports.view', 'dashboard.view']),
  asyncHandler(async (req, res) => {
    const serverDateIST = todayIST();
    let filter = {};
    if (!req.access.is_super_admin) {
      const allowedIds = [...(req.allocatedEmployeeIds || [])];
      if (!allowedIds.length) {
        return res.json({ attendance: [], serverDateIST });
      }
      filter = { emp_id: { $in: allowedIds } };
    }
    const rows = await col('attendance')
      .find(filter, { projection: { _id: 0 } })
      .sort({ date: -1 })
      .toArray();
    res.json({
      attendance: rows.map((r) => mapAtt(r, serverDateIST)),
      serverDateIST,
    });
  })
);

router.post(
  '/batch',
  requireAuth,
  requireAnyPerm(['attendance.add', 'attendance.edit']),
  asyncHandler(async (req, res) => {
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (!entries.length) return res.status(400).json({ error: 'No attendance entries supplied.' });

    const today = todayIST();
    const isSuper = Boolean(req.access.is_super_admin);
    const canAdd = isSuper || req.permSet.has('attendance.add');
    const canEdit = isSuper || req.permSet.has('attendance.edit');

    const attCol = col('attendance');
    const existingMap = new Map();

    for (const item of entries) {
      if (!item.empId || !item.date || !item.status) {
        return res.status(400).json({ error: 'empId, date, and status are required for each entry.' });
      }
      if (item.status === 'Personal Leave') {
        return res.status(400).json({ error: 'Personal Leave has been removed from the system.' });
      }
      if (!ALLOWED_STATUSES.has(item.status)) {
        return res.status(400).json({ error: `Invalid attendance status: ${item.status}` });
      }
      if (!isValidIsoDate(item.date)) {
        return res.status(400).json({ error: `Invalid date format: ${item.date}` });
      }
      if (!isEmployeeAccessible(req, item.empId)) {
        return res.status(403).json({
          error: 'Access denied: you cannot mark attendance for an employee not allocated to your account.',
        });
      }
      // Automatic next-day lock (12:00 AM IST) — strictly enforced for Admin and all non-Super-Admin users.
      // ONLY Super Admin (req.access.is_super_admin) can override to add/edit previous attendance records.
      if (item.date < today && !isSuper) {
        return res.status(403).json({
          error: lockedMessage(item.date),
          code: 'ATTENDANCE_LOCKED',
          locked: true,
        });
      }
      const existing = await attCol.findOne(
        { emp_id: item.empId, date: item.date },
        { projection: { _id: 0, id: 1, status: 1 } }
      );
      existingMap.set(`${item.empId}::${item.date}`, existing);
      if (existing && !canEdit) {
        return res.status(403).json({ error: 'Permission denied: attendance.edit required.' });
      }
      if (!existing && !canAdd) {
        return res.status(403).json({ error: 'Permission denied: attendance.add required.' });
      }
    }

    const now = nowSqlDateTime();
    const actorName = req.user.full_name || req.user.username;
    const savedIds = [];
    const overrideChanges = [];
    for (const item of entries) {
      const existing = existingMap.get(`${item.empId}::${item.date}`);
      const id = existing?.id || item.id || shortId();
      const inTime = item.status === 'Present' ? String(item.inTime || '') : '';
      const outTime = item.status === 'Present' ? String(item.outTime || '') : '';
      const isPastOverride = item.date < today && isSuper;
      const setDoc = {
        status: item.status,
        in_time: inTime,
        out_time: outTime,
        ...(item.reason !== undefined ? { reason: String(item.reason || '').trim().slice(0, 300) } : {}),
        marked_by: req.user.id,
        updated_by: req.user.id,
        updated_by_username: req.user.username,
        updated_by_name: actorName,
        updated_at: now,
      };
      if (isPastOverride) {
        setDoc.previous_override = true;
        setDoc.override_by = req.user.id;
        setDoc.override_by_username = req.user.username;
        setDoc.override_by_name = actorName;
        setDoc.override_at = now;
        if (existing?.status) setDoc.previous_status = existing.status;
        overrideChanges.push({
          empId: item.empId,
          date: formatDateDMY(item.date),
          action: existing ? 'edited' : 'added',
          from: existing?.status || null,
          to: item.status,
        });
      }
      await attCol.updateOne(
        { emp_id: item.empId, date: item.date },
        {
          $set: setDoc,
          $setOnInsert: {
            id,
            emp_id: item.empId,
            date: item.date,
            created_by: req.user.id,
            created_at: now,
          },
        },
        { upsert: true }
      );
      savedIds.push(id);
    }

    const savedRows = await attCol
      .find({ id: { $in: savedIds } }, { projection: { _id: 0 } })
      .toArray();
    const saved = savedRows.map((r) => mapAtt(r, today));

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: overrideChanges.length > 0 ? 'Previous Attendance Modified (Super Admin)' : 'Attendance Saved',
      module: 'Attendance',
      details: {
        count: saved.length,
        dates: [...new Set(saved.map((r) => r.date))],
        override: overrideChanges.length > 0,
        ...(overrideChanges.length > 0 ? { changes: overrideChanges.slice(0, 50) } : {}),
      },
    });

    res.json({ attendance: saved });
  })
);

// Sick Leave Date Range: creates individual daily attendance records for every date in [fromDate, toDate]
router.post(
  '/sick-leave-range',
  requireAuth,
  requireAnyPerm(['attendance.add', 'attendance.edit']),
  asyncHandler(async (req, res) => {
    const empId = String(req.body?.empId || '').trim();
    const fromDate = String(req.body?.fromDate || '').trim();
    const toDate = String(req.body?.toDate || '').trim();
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    const conflictMode = String(req.body?.conflictMode || '').trim().toLowerCase(); // '' | 'skip' | 'overwrite'

    if (!empId) return res.status(400).json({ error: 'Please select an employee.' });
    if (!isEmployeeAccessible(req, empId)) {
      return res.status(403).json({
        error: 'Access denied: you cannot mark Sick Leave for an employee not allocated to your account.',
      });
    }
    const empExists = await col('employees').findOne({ id: empId }, { projection: { _id: 0, id: 1, code: 1, name: 1 } });
    if (!empExists) return res.status(404).json({ error: 'Employee not found.' });

    if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) {
      return res.status(400).json({ error: 'Please provide valid From Date and To Date.' });
    }
    if (toDate < fromDate) {
      return res.status(400).json({ error: 'To Date cannot be earlier than From Date.' });
    }

    const dates = enumerateDateRange(fromDate, toDate);
    if (dates.length > 366) {
      return res.status(400).json({ error: 'Date range cannot exceed 366 days at once.' });
    }

    const today = todayIST();
    const isSuper = Boolean(req.access.is_super_admin);
    const canAdd = isSuper || req.permSet.has('attendance.add');
    const canEdit = isSuper || req.permSet.has('attendance.edit');

    const lockedDate = dates.find((d) => d < today);
    if (lockedDate && !isSuper) {
      return res.status(403).json({
        error: lockedMessage(lockedDate),
        code: 'ATTENDANCE_LOCKED',
        locked: true,
      });
    }

    const attCol = col('attendance');
    const existingRows = await attCol
      .find({ emp_id: empId, date: { $in: dates } }, { projection: { _id: 0 } })
      .sort({ date: 1 })
      .toArray();
    const existingByDate = new Map(existingRows.map((r) => [r.date, r]));

    // Require explicit user choice before overwriting existing attendance records
    if (existingRows.length > 0 && conflictMode !== 'skip' && conflictMode !== 'overwrite') {
      const conflicts = existingRows.map((r) => ({
        date: r.date,
        dmy: formatDateDMY(r.date),
        status: r.status,
      }));
      return res.status(409).json({
        error: `Attendance already exists for ${conflicts.length} date(s) in this range (${conflicts.map((c) => c.dmy).join(', ')}).`,
        conflicts,
        totalDays: dates.length,
      });
    }

    const datesToWrite = dates.filter((d) => {
      const hasExisting = existingByDate.has(d);
      if (hasExisting && conflictMode === 'skip') return false;
      return true;
    });

    if (!datesToWrite.length) {
      return res.json({
        ok: true,
        totalDays: dates.length,
        savedCount: 0,
        skippedCount: existingRows.length,
        dates: [],
        attendance: [],
      });
    }

    for (const d of datesToWrite) {
      const hasExisting = existingByDate.has(d);
      if (hasExisting && !canEdit) {
        return res.status(403).json({ error: 'Permission denied: attendance.edit required to overwrite existing dates.' });
      }
      if (!hasExisting && !canAdd) {
        return res.status(403).json({ error: 'Permission denied: attendance.add required to add new Sick Leave dates.' });
      }
    }

    const now = nowSqlDateTime();
    const actorName = req.user.full_name || req.user.username;
    const savedIds = [];
    let hasPastOverride = false;
    for (const d of datesToWrite) {
      const existing = existingByDate.get(d);
      const id = existing?.id || shortId();
      const isPastOverride = d < today && isSuper;
      if (isPastOverride) hasPastOverride = true;
      const setDoc = {
        status: 'Sick Leave',
        in_time: '',
        out_time: '',
        reason,
        marked_by: req.user.id,
        updated_by: req.user.id,
        updated_by_username: req.user.username,
        updated_by_name: actorName,
        updated_at: now,
      };
      if (isPastOverride) {
        setDoc.previous_override = true;
        setDoc.override_by = req.user.id;
        setDoc.override_by_username = req.user.username;
        setDoc.override_by_name = actorName;
        setDoc.override_at = now;
        if (existing?.status) setDoc.previous_status = existing.status;
      }
      await attCol.updateOne(
        { emp_id: empId, date: d },
        {
          $set: setDoc,
          $setOnInsert: {
            id,
            emp_id: empId,
            date: d,
            created_by: req.user.id,
            created_at: now,
          },
        },
        { upsert: true }
      );
      savedIds.push(id);
    }

    const savedDocs = await attCol
      .find({ id: { $in: savedIds } }, { projection: { _id: 0 } })
      .sort({ date: 1 })
      .toArray();
    const saved = savedDocs.map((r) => mapAtt(r, today));

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: hasPastOverride ? 'Sick Leave Range Saved (Previous Date Override)' : 'Sick Leave Range Saved',
      module: 'Attendance',
      details: {
        employee_code: empExists.code,
        employee_name: empExists.name,
        from: formatDateDMY(fromDate),
        to: formatDateDMY(toDate),
        days_saved: saved.length,
        days_skipped: dates.length - datesToWrite.length,
        override: hasPastOverride,
        reason: reason || null,
      },
    });

    res.json({
      ok: true,
      totalDays: dates.length,
      savedCount: saved.length,
      skippedCount: dates.length - datesToWrite.length,
      dates: datesToWrite,
      attendance: saved,
    });
  })
);

router.delete(
  '/by-emp-date',
  requireAuth,
  requirePerm('attendance.delete'),
  asyncHandler(async (req, res) => {
    const empId = String(req.query.empId || '');
    const date = String(req.query.date || '');
    if (!empId || !date) return res.status(400).json({ error: 'empId and date are required.' });
    if (!isValidIsoDate(date)) return res.status(400).json({ error: `Invalid date format: ${date}` });
    if (!isEmployeeAccessible(req, empId)) {
      return res.status(403).json({
        error: 'Access denied: you cannot delete attendance for an unallocated employee.',
      });
    }
    const isSuper = Boolean(req.access?.is_super_admin);
    const isPastDate = date < todayIST();
    if (isPastDate && !isSuper) {
      return res.status(403).json({
        error: lockedMessage(date),
        code: 'ATTENDANCE_LOCKED',
        locked: true,
      });
    }

    await col('attendance').deleteOne({ emp_id: empId, date });
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: isPastDate ? 'Previous Attendance Cleared (Super Admin)' : 'Attendance Cleared',
      module: 'Attendance',
      details: { empId, date, override: isPastDate },
    });
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireAuth,
  requirePerm('attendance.delete'),
  asyncHandler(async (req, res) => {
    const existing = await col('attendance').findOne(
      { id: req.params.id },
      { projection: { _id: 0, emp_id: 1, date: 1, status: 1 } }
    );
    if (!existing) return res.status(404).json({ error: 'Attendance record not found.' });
    if (!isEmployeeAccessible(req, existing.emp_id)) {
      return res.status(403).json({
        error: 'Access denied: you cannot delete attendance for an unallocated employee.',
      });
    }
    const isSuper = Boolean(req.access?.is_super_admin);
    const isPastDate = existing.date < todayIST();
    if (isPastDate && !isSuper) {
      return res.status(403).json({
        error: lockedMessage(existing.date),
        code: 'ATTENDANCE_LOCKED',
        locked: true,
      });
    }

    await col('attendance').deleteOne({ id: req.params.id });
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: isPastDate ? 'Previous Attendance Deleted (Super Admin)' : 'Attendance Deleted',
      module: 'Attendance',
      details: { empId: existing.emp_id, date: existing.date, previousStatus: existing.status, override: isPastDate },
    });
    res.json({ ok: true });
  })
);

export default router;

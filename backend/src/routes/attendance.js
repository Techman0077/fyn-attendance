import { Router } from 'express';
import { col, nowSqlDateTime } from '../db/connection.js';
import { isEmployeeAccessible, requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { shortId } from '../utils/crypto.js';

const router = Router();

const mapAtt = (r) => ({
  id: r.id,
  empId: r.emp_id,
  date: r.date,
  status: r.status,
  inTime: r.in_time || '',
  outTime: r.out_time || '',
});

const todayStr = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

router.get(
  '/',
  requireAuth,
  requireAnyPerm(['attendance.view', 'calendar.view', 'reports.view', 'dashboard.view']),
  asyncHandler(async (req, res) => {
    let filter = {};
    if (!req.access.is_super_admin) {
      const allowedIds = [...(req.allocatedEmployeeIds || [])];
      if (!allowedIds.length) {
        return res.json({ attendance: [] });
      }
      filter = { emp_id: { $in: allowedIds } };
    }
    const rows = await col('attendance')
      .find(filter, { projection: { _id: 0 } })
      .sort({ date: -1 })
      .toArray();
    res.json({ attendance: rows.map(mapAtt) });
  })
);

router.post(
  '/batch',
  requireAuth,
  requireAnyPerm(['attendance.add', 'attendance.edit']),
  asyncHandler(async (req, res) => {
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (!entries.length) return res.status(400).json({ error: 'No attendance entries supplied.' });

    const today = todayStr();
    const isSuper = req.access.is_super_admin;
    const canAdd = isSuper || req.permSet.has('attendance.add');
    const canEdit = isSuper || req.permSet.has('attendance.edit');
    const canPrev = isSuper || req.permSet.has('attendance.previous_date');

    const attCol = col('attendance');
    const existingMap = new Map();

    for (const item of entries) {
      if (!item.empId || !item.date || !item.status) {
        return res.status(400).json({ error: 'empId, date, and status are required for each entry.' });
      }
      if (!isEmployeeAccessible(req, item.empId)) {
        return res.status(403).json({
          error: 'Access denied: you cannot mark attendance for an employee not allocated to your account.',
        });
      }
      if (item.date < today && !canPrev) {
        return res.status(403).json({ error: 'Permission denied: Previous Date Attendance access required.' });
      }
      const existing = await attCol.findOne(
        { emp_id: item.empId, date: item.date },
        { projection: { _id: 0, id: 1 } }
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
    const savedIds = [];
    for (const item of entries) {
      const existing = existingMap.get(`${item.empId}::${item.date}`);
      const id = existing?.id || item.id || shortId();
      const inTime = item.status === 'Present' ? String(item.inTime || '') : '';
      const outTime = item.status === 'Present' ? String(item.outTime || '') : '';
      await attCol.updateOne(
        { emp_id: item.empId, date: item.date },
        {
          $set: {
            status: item.status,
            in_time: inTime,
            out_time: outTime,
            marked_by: req.user.id,
            updated_at: now,
          },
          $setOnInsert: {
            id,
            emp_id: item.empId,
            date: item.date,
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
    const saved = savedRows.map(mapAtt);

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Attendance Saved',
      module: 'Attendance',
      details: { count: saved.length, dates: [...new Set(saved.map((r) => r.date))] },
    });

    res.json({ attendance: saved });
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
    if (!isEmployeeAccessible(req, empId)) {
      return res.status(403).json({
        error: 'Access denied: you cannot delete attendance for an unallocated employee.',
      });
    }

    await col('attendance').deleteOne({ emp_id: empId, date });
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Attendance Cleared',
      module: 'Attendance',
      details: { empId, date },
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
      { projection: { _id: 0, emp_id: 1, date: 1 } }
    );
    if (!existing) return res.status(404).json({ error: 'Attendance record not found.' });
    if (!isEmployeeAccessible(req, existing.emp_id)) {
      return res.status(403).json({
        error: 'Access denied: you cannot delete attendance for an unallocated employee.',
      });
    }

    await col('attendance').deleteOne({ id: req.params.id });
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Attendance Deleted',
      module: 'Attendance',
      details: { empId: existing.emp_id, date: existing.date },
    });
    res.json({ ok: true });
  })
);

export default router;

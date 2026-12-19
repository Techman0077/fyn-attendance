import { Router } from 'express';
import { db } from '../db/connection.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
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
  (req, res) => {
    const rows = db.prepare('SELECT * FROM attendance ORDER BY date DESC').all();
    res.json({ attendance: rows.map(mapAtt) });
  }
);

router.post('/batch', requireAuth, requireAnyPerm(['attendance.add', 'attendance.edit']), (req, res) => {
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  if (!entries.length) return res.status(400).json({ error: 'No attendance entries supplied.' });

  const today = todayStr();
  const isSuper = req.access.is_super_admin;
  const canAdd = isSuper || req.permSet.has('attendance.add');
  const canEdit = isSuper || req.permSet.has('attendance.edit');
  const canPrev = isSuper || req.permSet.has('attendance.previous_date');

  const checkExisting = db.prepare('SELECT id FROM attendance WHERE emp_id = ? AND date = ?');
  const upsertStmt = db.prepare(`
    INSERT INTO attendance (id, emp_id, date, status, in_time, out_time, marked_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(emp_id, date) DO UPDATE SET
      status = excluded.status,
      in_time = excluded.in_time,
      out_time = excluded.out_time,
      marked_by = excluded.marked_by,
      updated_at = datetime('now')
  `);

  for (const item of entries) {
    if (!item.empId || !item.date || !item.status) {
      return res.status(400).json({ error: 'empId, date, and status are required for each entry.' });
    }
    if (item.date < today && !canPrev) {
      return res.status(403).json({ error: 'Permission denied: Previous Date Attendance access required.' });
    }
    const existing = checkExisting.get(item.empId, item.date);
    if (existing && !canEdit) {
      return res.status(403).json({ error: 'Permission denied: attendance.edit required.' });
    }
    if (!existing && !canAdd) {
      return res.status(403).json({ error: 'Permission denied: attendance.add required.' });
    }
  }

  const savedIds = [];
  db.exec('BEGIN');
  try {
    for (const item of entries) {
      const existing = checkExisting.get(item.empId, item.date);
      const id = existing?.id || item.id || shortId();
      const inTime = item.status === 'Present' ? String(item.inTime || '') : '';
      const outTime = item.status === 'Present' ? String(item.outTime || '') : '';
      upsertStmt.run(id, item.empId, item.date, item.status, inTime, outTime, req.user.id);
      savedIds.push(id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(400).json({ error: err.message || 'Failed to save attendance.' });
  }

  const saved = savedIds.map((id) => mapAtt(db.prepare('SELECT * FROM attendance WHERE id = ?').get(id)));
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Attendance Saved',
    module: 'Attendance',
    details: { count: saved.length, dates: [...new Set(saved.map((r) => r.date))] },
  });

  res.json({ attendance: saved });
});

router.delete('/by-emp-date', requireAuth, requirePerm('attendance.delete'), (req, res) => {
  const empId = String(req.query.empId || '');
  const date = String(req.query.date || '');
  if (!empId || !date) return res.status(400).json({ error: 'empId and date are required.' });

  db.prepare('DELETE FROM attendance WHERE emp_id = ? AND date = ?').run(empId, date);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Attendance Cleared',
    module: 'Attendance',
    details: { empId, date },
  });
  res.json({ ok: true });
});

router.delete('/:id', requireAuth, requirePerm('attendance.delete'), (req, res) => {
  const existing = db.prepare('SELECT emp_id, date FROM attendance WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Attendance record not found.' });

  db.prepare('DELETE FROM attendance WHERE id = ?').run(req.params.id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Attendance Deleted',
    module: 'Attendance',
    details: { empId: existing.emp_id, date: existing.date },
  });
  res.json({ ok: true });
});

export default router;

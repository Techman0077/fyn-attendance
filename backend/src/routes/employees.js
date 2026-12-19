import { Router } from 'express';
import { db } from '../db/connection.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { logActivity } from '../utils/audit.js';
import { shortId } from '../utils/crypto.js';

const router = Router();

const mapEmp = (r) => ({
  id: r.id,
  code: r.code,
  name: r.name,
  photo: r.photo || '',
  designation: r.designation || '',
  ctc: Number(r.ctc || 0),
  site: r.site || '',
  contact: r.contact || '',
  emergency: r.emergency || '',
  blood: r.blood || '',
  address: r.address || '',
});

router.get(
  '/',
  requireAuth,
  requireAnyPerm(['employees.view', 'attendance.view', 'calendar.view', 'reports.view', 'idcards.view', 'dashboard.view']),
  (req, res) => {
    const rows = db.prepare('SELECT * FROM employees ORDER BY created_at ASC').all();
    res.json({ employees: rows.map(mapEmp) });
  }
);

router.post('/', requireAuth, requirePerm('employees.add'), (req, res) => {
  const b = req.body || {};
  const code = String(b.code || '').trim();
  const name = String(b.name || '').trim();
  if (!code || !name) return res.status(400).json({ error: 'Employee ID and Name are required.' });

  const dup = db.prepare('SELECT id FROM employees WHERE lower(code) = lower(?)').get(code);
  if (dup) return res.status(409).json({ error: 'This Employee ID already exists.' });

  const id = String(b.id || shortId());
  db.prepare(`
    INSERT INTO employees (id, code, name, photo, designation, ctc, site, contact, emergency, blood, address, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    code,
    name,
    String(b.photo || ''),
    String(b.designation || ''),
    Number(b.ctc || 0),
    String(b.site || ''),
    String(b.contact || ''),
    String(b.emergency || ''),
    String(b.blood || ''),
    String(b.address || ''),
    req.user.id
  );

  const saved = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Employee Added',
    module: 'Employees',
    details: { code, name },
  });
  res.status(201).json({ employee: mapEmp(saved) });
});

router.put('/:id', requireAuth, requirePerm('employees.edit'), (req, res) => {
  const id = req.params.id;
  const existing = db.prepare('SELECT id FROM employees WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Employee not found.' });

  const b = req.body || {};
  const code = String(b.code || '').trim();
  const name = String(b.name || '').trim();
  if (!code || !name) return res.status(400).json({ error: 'Employee ID and Name are required.' });

  const dup = db.prepare('SELECT id FROM employees WHERE lower(code) = lower(?) AND id <> ?').get(code, id);
  if (dup) return res.status(409).json({ error: 'This Employee ID already exists.' });

  db.prepare(`
    UPDATE employees
    SET code = ?, name = ?, photo = ?, designation = ?, ctc = ?, site = ?, contact = ?, emergency = ?, blood = ?, address = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    code,
    name,
    String(b.photo || ''),
    String(b.designation || ''),
    Number(b.ctc || 0),
    String(b.site || ''),
    String(b.contact || ''),
    String(b.emergency || ''),
    String(b.blood || ''),
    String(b.address || ''),
    id
  );

  const saved = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Employee Updated',
    module: 'Employees',
    details: { code, name },
  });
  res.json({ employee: mapEmp(saved) });
});

router.delete('/:id', requireAuth, requirePerm('employees.delete'), (req, res) => {
  const id = req.params.id;
  const existing = db.prepare('SELECT code, name FROM employees WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Employee not found.' });

  db.prepare('DELETE FROM employees WHERE id = ?').run(id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Employee Deleted',
    module: 'Employees',
    details: { code: existing.code, name: existing.name },
  });
  res.json({ ok: true });
});

export default router;

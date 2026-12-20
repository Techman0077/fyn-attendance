import { Router } from 'express';
import { col, escapeRegex, nowSqlDateTime } from '../db/connection.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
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
  asyncHandler(async (req, res) => {
    const rows = await col('employees')
      .find({}, { projection: { _id: 0 } })
      .sort({ created_at: 1 })
      .toArray();
    res.json({ employees: rows.map(mapEmp) });
  })
);

router.post(
  '/',
  requireAuth,
  requirePerm('employees.add'),
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    const code = String(b.code || '').trim();
    const name = String(b.name || '').trim();
    if (!code || !name) return res.status(400).json({ error: 'Employee ID and Name are required.' });

    const dup = await col('employees').findOne(
      { code: { $regex: `^${escapeRegex(code)}$`, $options: 'i' } },
      { projection: { _id: 0, id: 1 } }
    );
    if (dup) return res.status(409).json({ error: 'This Employee ID already exists.' });

    const id = String(b.id || shortId());
    const now = nowSqlDateTime();
    const doc = {
      id,
      code,
      name,
      photo: String(b.photo || ''),
      designation: String(b.designation || ''),
      ctc: Number(b.ctc || 0),
      site: String(b.site || ''),
      contact: String(b.contact || ''),
      emergency: String(b.emergency || ''),
      blood: String(b.blood || ''),
      address: String(b.address || ''),
      created_by: req.user.id,
      created_at: now,
      updated_at: now,
    };
    await col('employees').insertOne(doc);

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Employee Added',
      module: 'Employees',
      details: { code, name },
    });
    res.status(201).json({ employee: mapEmp(doc) });
  })
);

router.put(
  '/:id',
  requireAuth,
  requirePerm('employees.edit'),
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    const existing = await col('employees').findOne({ id }, { projection: { _id: 0, id: 1 } });
    if (!existing) return res.status(404).json({ error: 'Employee not found.' });

    const b = req.body || {};
    const code = String(b.code || '').trim();
    const name = String(b.name || '').trim();
    if (!code || !name) return res.status(400).json({ error: 'Employee ID and Name are required.' });

    const dup = await col('employees').findOne(
      { code: { $regex: `^${escapeRegex(code)}$`, $options: 'i' }, id: { $ne: id } },
      { projection: { _id: 0, id: 1 } }
    );
    if (dup) return res.status(409).json({ error: 'This Employee ID already exists.' });

    await col('employees').updateOne(
      { id },
      {
        $set: {
          code,
          name,
          photo: String(b.photo || ''),
          designation: String(b.designation || ''),
          ctc: Number(b.ctc || 0),
          site: String(b.site || ''),
          contact: String(b.contact || ''),
          emergency: String(b.emergency || ''),
          blood: String(b.blood || ''),
          address: String(b.address || ''),
          updated_at: nowSqlDateTime(),
        },
      }
    );

    const saved = await col('employees').findOne({ id }, { projection: { _id: 0 } });
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Employee Updated',
      module: 'Employees',
      details: { code, name },
    });
    res.json({ employee: mapEmp(saved) });
  })
);

router.delete(
  '/:id',
  requireAuth,
  requirePerm('employees.delete'),
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    const existing = await col('employees').findOne({ id }, { projection: { _id: 0, code: 1, name: 1 } });
    if (!existing) return res.status(404).json({ error: 'Employee not found.' });

    await col('employees').deleteOne({ id });
    await col('attendance').deleteMany({ emp_id: id });
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Employee Deleted',
      module: 'Employees',
      details: { code: existing.code, name: existing.name },
    });
    res.json({ ok: true });
  })
);

export default router;

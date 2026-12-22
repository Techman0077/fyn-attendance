import { Router } from 'express';
import { col, escapeRegex, nowSqlDateTime } from '../db/connection.js';
import { isEmployeeAccessible, requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { shortId, uid } from '../utils/crypto.js';
import { isImageDataUrl, isTemporaryBlobUrl, storeImageFromDataUrl } from '../utils/mediaStorage.js';

const router = Router();

// Hide CTC completely from non-Super-Admin users at the backend level
const mapEmp = (r, includeCtc = false) => {
  const emp = {
    id: r.id,
    code: r.code,
    name: r.name,
    photo: r.photo || '',
    photo_public_id: r.photo_public_id || '',
    photo_storage: r.photo_storage || '',
    designation: r.designation || '',
    site: r.site || '',
    contact: r.contact || '',
    emergency: r.emergency || '',
    blood: r.blood || '',
    address: r.address || '',
    custom_details: r.custom_details && typeof r.custom_details === 'object' ? r.custom_details : {},
    source: r.source || '',
  };
  if (includeCtc) {
    emp.ctc = Number(r.ctc || 0);
  }
  return emp;
};

router.get(
  '/',
  requireAuth,
  requireAnyPerm(['employees.view', 'attendance.view', 'calendar.view', 'reports.view', 'idcards.view', 'dashboard.view']),
  asyncHandler(async (req, res) => {
    const isSa = Boolean(req.access?.is_super_admin);
    let filter = {};
    if (!isSa) {
      const allowedIds = [...(req.allocatedEmployeeIds || [])];
      if (!allowedIds.length) {
        return res.json({ employees: [] });
      }
      filter = { id: { $in: allowedIds } };
    }
    const rows = await col('employees')
      .find(filter, { projection: isSa ? { _id: 0 } : { _id: 0, ctc: 0 } })
      .sort({ created_at: 1 })
      .toArray();
    res.json({ employees: rows.map((r) => mapEmp(r, isSa)) });
  })
);

// Direct single-employee lookup with strict allocation check
router.get(
  '/:id',
  requireAuth,
  requireAnyPerm(['employees.view', 'attendance.view', 'calendar.view', 'reports.view', 'idcards.view', 'dashboard.view']),
  asyncHandler(async (req, res) => {
    const isSa = Boolean(req.access?.is_super_admin);
    const id = req.params.id;
    if (!isEmployeeAccessible(req, id)) {
      return res.status(403).json({ error: 'Access denied: this employee is not allocated to your account.' });
    }
    const emp = await col('employees').findOne(
      { id },
      { projection: isSa ? { _id: 0 } : { _id: 0, ctc: 0 } }
    );
    if (!emp) return res.status(404).json({ error: 'Employee not found.' });
    res.json({ employee: mapEmp(emp, isSa) });
  })
);

router.post(
  '/',
  requireAuth,
  requirePerm('employees.add'),
  asyncHandler(async (req, res) => {
    const isSa = Boolean(req.access?.is_super_admin);
    const b = req.body || {};
    const code = String(b.code || '').trim();
    const name = String(b.name || '').trim();
    if (!code || !name) return res.status(400).json({ error: 'Employee ID and Name are required.' });

    const dup = await col('employees').findOne(
      { code: { $regex: `^${escapeRegex(code)}$`, $options: 'i' } },
      { projection: { _id: 0, id: 1 } }
    );
    if (dup) return res.status(409).json({ error: 'This Employee ID already exists.' });

    // Generate a unique ID server-side if a non-Super-Admin attempts to supply an existing ID
    let id = String(b.id || shortId()).trim();
    const idConflict = await col('employees').findOne({ id }, { projection: { _id: 0, id: 1 } });
    if (idConflict) {
      if (!isSa) {
        id = shortId();
      } else {
        return res.status(409).json({ error: 'An employee with this ID already exists.' });
      }
    }

    let photoUrl = '';
    let photoPublicId = '';
    let photoStorage = '';
    if (b.photo !== undefined && b.photo !== null && String(b.photo).trim() !== '') {
      const rawPhoto = String(b.photo).trim();
      if (isTemporaryBlobUrl(rawPhoto)) {
        return res.status(400).json({ error: 'Temporary blob image URLs cannot be saved. Please upload the photo properly.' });
      }
      if (isImageDataUrl(rawPhoto)) {
        const stored = await storeImageFromDataUrl(rawPhoto, { folder: 'employees' });
        photoUrl = stored.url;
        photoPublicId = stored.public_id;
        photoStorage = stored.storage;
      } else {
        photoUrl = rawPhoto;
        photoPublicId = String(b.photo_public_id || '');
        photoStorage = String(b.photo_storage || '');
      }
    }

    const now = nowSqlDateTime();
    const doc = {
      id,
      code,
      name,
      photo: photoUrl,
      photo_public_id: photoPublicId,
      photo_storage: photoStorage,
      designation: String(b.designation || ''),
      ctc: isSa ? Number(b.ctc || 0) : 0,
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

    // If a non-Super-Admin with employees.add creates an employee, allocate it to them so they can view it
    if (!isSa) {
      await col('user_employee_allocations').updateOne(
        { user_id: req.user.id, employee_id: id },
        {
          $setOnInsert: {
            id: uid(),
            user_id: req.user.id,
            employee_id: id,
            allocated_by: req.user.id,
            created_at: now,
          },
        },
        { upsert: true }
      );
    }

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Employee Added',
      module: 'Employees',
      details: { code, name },
    });
    res.status(201).json({ employee: mapEmp(doc, isSa) });
  })
);

router.put(
  '/:id',
  requireAuth,
  requirePerm('employees.edit'),
  asyncHandler(async (req, res) => {
    const isSa = Boolean(req.access?.is_super_admin);
    const id = req.params.id;
    if (!isEmployeeAccessible(req, id)) {
      return res.status(403).json({ error: 'Access denied: this employee is not allocated to your account.' });
    }
    const existing = await col('employees').findOne(
      { id },
      { projection: { _id: 0, id: 1, ctc: 1, photo: 1, photo_public_id: 1, photo_storage: 1 } }
    );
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

    const updateFields = {
      code,
      name,
      designation: String(b.designation || ''),
      site: String(b.site || ''),
      contact: String(b.contact || ''),
      emergency: String(b.emergency || ''),
      blood: String(b.blood || ''),
      address: String(b.address || ''),
      updated_at: nowSqlDateTime(),
    };

    // Preserve existing photo unless caller explicitly replaces or removes it
    if (b.remove_photo === true) {
      updateFields.photo = '';
      updateFields.photo_public_id = '';
      updateFields.photo_storage = '';
    } else if (b.photo !== undefined && b.photo !== null) {
      const rawPhoto = String(b.photo).trim();
      if (isTemporaryBlobUrl(rawPhoto)) {
        return res.status(400).json({ error: 'Temporary blob image URLs cannot be saved. Please upload the photo properly.' });
      }
      if (isImageDataUrl(rawPhoto)) {
        const stored = await storeImageFromDataUrl(rawPhoto, { folder: 'employees' });
        updateFields.photo = stored.url;
        updateFields.photo_public_id = stored.public_id;
        updateFields.photo_storage = stored.storage;
      } else if (rawPhoto === '') {
        updateFields.photo = '';
        updateFields.photo_public_id = '';
        updateFields.photo_storage = '';
      } else if (rawPhoto !== existing.photo) {
        updateFields.photo = rawPhoto;
        updateFields.photo_public_id = String(b.photo_public_id || '');
        updateFields.photo_storage = String(b.photo_storage || '');
      }
    }

    // Preserve existing CTC when a non-Super-Admin edits an employee
    if (isSa) {
      updateFields.ctc = Number(b.ctc || 0);
    }

    await col('employees').updateOne({ id }, { $set: updateFields });

    const saved = await col('employees').findOne(
      { id },
      { projection: isSa ? { _id: 0 } : { _id: 0, ctc: 0 } }
    );
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Employee Updated',
      module: 'Employees',
      details: { code, name },
    });
    res.json({ employee: mapEmp(saved, isSa) });
  })
);

router.delete(
  '/:id',
  requireAuth,
  requirePerm('employees.delete'),
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!isEmployeeAccessible(req, id)) {
      return res.status(403).json({ error: 'Access denied: this employee is not allocated to your account.' });
    }
    const existing = await col('employees').findOne({ id }, { projection: { _id: 0, code: 1, name: 1 } });
    if (!existing) return res.status(404).json({ error: 'Employee not found.' });

    await col('employees').deleteOne({ id });
    await col('attendance').deleteMany({ emp_id: id });
    await col('user_employee_allocations').deleteMany({ employee_id: id });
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

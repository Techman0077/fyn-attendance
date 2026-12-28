import crypto from 'node:crypto';
import { Router } from 'express';
import { col, escapeRegex, nowSqlDateTime, parseJsonField } from '../db/connection.js';
import { requireAuth, requireSuperAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { safeEqual, shortId, uid } from '../utils/crypto.js';
import { isImageDataUrl, storeImageFromDataUrl } from '../utils/mediaStorage.js';

const router = Router();

// Form fields that Super Admin can toggle ON/OFF for the QR New Employee Registration Form
// Note: CTC is NEVER included on the public QR registration form.
export const DEFAULT_QR_FORM_FIELDS = {
  photo: true,
  name: true,
  designation: true,
  site: true,
  contact: true,
  emergency: true,
  blood: true,
  address: true,
};

function generateQrToken() {
  return crypto.randomBytes(18).toString('base64url');
}

function sanitizeFormFields(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const clean = {};
  for (const [key, defVal] of Object.entries(DEFAULT_QR_FORM_FIELDS)) {
    clean[key] = src[key] !== undefined ? Boolean(src[key]) : defVal;
  }
  // Employee Name is always required for creating an employee record
  clean.name = true;
  return clean;
}

function sanitizeCustomFields(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 25)
    .map((item) => ({
      id: String(item?.id || uid()).trim(),
      label: String(item?.label || '').trim().slice(0, 80),
      placeholder: String(item?.placeholder || '').trim().slice(0, 120),
      type: ['text', 'number', 'date', 'tel', 'email', 'textarea'].includes(item?.type) ? item.type : 'text',
      required: Boolean(item?.required),
      enabled: item?.enabled !== false,
    }))
    .filter((item) => item.label);
}

async function generateNextEmployeeCode() {
  const [empRows, retiredRows] = await Promise.all([
    col('employees').find({}, { projection: { _id: 0, code: 1 } }).toArray(),
    col('retired_employee_codes').find({}, { projection: { _id: 0, code: 1 } }).toArray(),
  ]);
  const allCodes = [...empRows, ...retiredRows].map((r) => String(r.code || '').trim()).filter(Boolean);
  let maxNum = 0;
  let prefix = 'FYN';
  for (const code of allCodes) {
    const m = /^([A-Za-z]+)(\d+)$/.exec(code);
    if (m) {
      const n = Number(m[2]);
      if (n > maxNum) {
        maxNum = n;
        prefix = m[1].toUpperCase();
      }
    }
  }
  let nextNum = maxNum + 1;
  let candidate = `${prefix}${String(nextNum).padStart(3, '0')}`;
  const existingSet = new Set(allCodes.map((c) => c.toLowerCase()));
  while (existingSet.has(candidate.toLowerCase())) {
    nextNum += 1;
    candidate = `${prefix}${String(nextNum).padStart(3, '0')}`;
  }
  return candidate;
}

async function getOrInitQrConfig() {
  const s = await col('app_settings').findOne({ id: 'global' }, { projection: { _id: 0 } });
  const existing = parseJsonField(s?.qr_config, null);
  if (existing && typeof existing.token === 'string' && existing.token.length >= 16) {
    return {
      token: existing.token,
      enabled: existing.enabled !== false,
      title: String(existing.title || 'New Employee Registration').trim(),
      subtitle: String(existing.subtitle || 'Please fill in your details carefully and submit.').trim(),
      default_site: String(existing.default_site || '').trim(),
      form_fields: sanitizeFormFields(existing.form_fields || existing.visible_fields),
      custom_fields: sanitizeCustomFields(existing.custom_fields),
      updated_at: existing.updated_at || nowSqlDateTime(),
    };
  }

  const created = {
    token: generateQrToken(),
    enabled: true,
    title: 'New Employee Registration',
    subtitle: 'Please fill in your details carefully and submit.',
    default_site: '',
    form_fields: { ...DEFAULT_QR_FORM_FIELDS },
    custom_fields: [],
    updated_at: nowSqlDateTime(),
  };

  await col('app_settings').updateOne(
    { id: 'global' },
    { $set: { qr_config: created, updated_at: created.updated_at } }
  );
  return created;
}

// Super Admin ONLY: fetch permanent QR code configuration
router.get(
  '/config',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const qr_config = await getOrInitQrConfig();
    const empRows = await col('employees').find({}, { projection: { _id: 0, site: 1 } }).toArray();
    const sites = [...new Set(empRows.map((e) => String(e.site || '').trim()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );
    res.json({ qr_config, sites });
  })
);

// Super Admin ONLY: update registration form fields & custom manual fields (token stays PERMANENT)
router.put(
  '/config',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const cur = await getOrInitQrConfig();
    const b = req.body || {};

    const next = {
      token: cur.token, // PERMANENT token — never changes on save!
      enabled: b.enabled !== undefined ? Boolean(b.enabled) : cur.enabled,
      title: String(b.title ?? cur.title).trim().slice(0, 100) || 'New Employee Registration',
      subtitle: String(b.subtitle ?? cur.subtitle).trim().slice(0, 200),
      default_site: String(b.default_site ?? cur.default_site).trim().slice(0, 100),
      form_fields: b.form_fields !== undefined ? sanitizeFormFields(b.form_fields) : cur.form_fields,
      custom_fields: b.custom_fields !== undefined ? sanitizeCustomFields(b.custom_fields) : cur.custom_fields,
      updated_at: nowSqlDateTime(),
    };

    await col('app_settings').updateOne(
      { id: 'global' },
      { $set: { qr_config: next, updated_by: req.user.id, updated_at: next.updated_at } }
    );

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Permanent QR Form Updated',
      module: 'QR Registration',
      details: {
        enabled: next.enabled,
        form_fields: next.form_fields,
        custom_field_count: next.custom_fields.length,
        default_site: next.default_site || null,
      },
    });

    res.json({ qr_config: next });
  })
);

// Super Admin ONLY: explicitly regenerate permanent token (invalidates previously printed QR codes)
router.post(
  '/regenerate',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const cur = await getOrInitQrConfig();
    const next = {
      ...cur,
      token: generateQrToken(),
      updated_at: nowSqlDateTime(),
    };

    await col('app_settings').updateOne(
      { id: 'global' },
      { $set: { qr_config: next, updated_by: req.user.id, updated_at: next.updated_at } }
    );

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Permanent QR Token Regenerated',
      module: 'QR Registration',
      details: { note: 'Previous QR code invalidated' },
    });

    res.json({ qr_config: next });
  })
);

// PUBLIC GET: Returns ONLY the registration form schema (NEVER returns existing employee details!)
router.get(
  '/public/:token',
  asyncHandler(async (req, res) => {
    const supplied = String(req.params.token || '').trim();
    if (!supplied || supplied.length < 16) {
      return res.status(404).json({ error: 'Invalid QR code.' });
    }

    const s = await col('app_settings').findOne({ id: 'global' }, { projection: { _id: 0 } });
    const qrCfg = parseJsonField(s?.qr_config, null);
    if (!qrCfg?.token || !safeEqual(supplied, qrCfg.token)) {
      return res.status(404).json({ error: 'QR code not found or no longer valid.' });
    }
    if (qrCfg.enabled === false) {
      return res.status(403).json({ error: 'This QR registration form is currently paused by the Super Admin.' });
    }

    const form_fields = sanitizeFormFields(qrCfg.form_fields || qrCfg.visible_fields);
    const brandingRaw = parseJsonField(s?.branding, {});
    const branding = {
      appName: brandingRaw.appName || 'Attendance Management System',
      companyName: brandingRaw.companyName || '',
      companyLogo: brandingRaw.companyLogo || '',
      companyAddress: brandingRaw.companyAddress || '',
      idCardColor: brandingRaw.idCardColor || '#1d4ed8',
    };

    let sites = [];
    if (form_fields.site) {
      const empSites = await col('employees').find({}, { projection: { _id: 0, site: 1 } }).toArray();
      const siteSet = new Set(empSites.map((e) => String(e.site || '').trim()).filter(Boolean));
      if (qrCfg.default_site) siteSet.add(String(qrCfg.default_site).trim());
      sites = [...siteSet].sort((a, b) => a.localeCompare(b));
    }

    const custom_fields = sanitizeCustomFields(qrCfg.custom_fields).filter((f) => f.enabled);

    res.json({
      title: String(qrCfg.title || 'New Employee Registration'),
      subtitle: String(qrCfg.subtitle || ''),
      default_site: String(qrCfg.default_site || ''),
      branding,
      form_fields,
      custom_fields,
      sites,
    });
  })
);

// PUBLIC POST: New employee submits their own details via permanent QR code
router.post(
  '/public/:token/submit',
  asyncHandler(async (req, res) => {
    const supplied = String(req.params.token || '').trim();
    if (!supplied || supplied.length < 16) {
      return res.status(404).json({ error: 'Invalid QR code.' });
    }

    const s = await col('app_settings').findOne({ id: 'global' }, { projection: { _id: 0 } });
    const qrCfg = parseJsonField(s?.qr_config, null);
    if (!qrCfg?.token || !safeEqual(supplied, qrCfg.token)) {
      return res.status(404).json({ error: 'QR code not found or no longer valid.' });
    }
    if (qrCfg.enabled === false) {
      return res.status(403).json({ error: 'This QR registration form is currently paused by the Super Admin.' });
    }

    const ff = sanitizeFormFields(qrCfg.form_fields || qrCfg.visible_fields);
    const activeCustomFields = sanitizeCustomFields(qrCfg.custom_fields).filter((f) => f.enabled);
    const b = req.body || {};

    const name = String(b.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Full Name is required.' });

    const contact = ff.contact ? String(b.contact || '').trim() : '';
    const emergency = ff.emergency ? String(b.emergency || '').trim() : '';
    if (contact && !/^[+\d][\d\s-]{6,14}$/.test(contact)) {
      return res.status(400).json({ error: 'Please enter a valid Contact Number.' });
    }
    if (emergency && !/^[+\d][\d\s-]{6,14}$/.test(emergency)) {
      return res.status(400).json({ error: 'Please enter a valid Emergency Contact Number.' });
    }

    const site = ff.site
      ? String(b.site || qrCfg.default_site || '').trim()
      : String(qrCfg.default_site || '').trim();
    const designation = ff.designation ? String(b.designation || '').trim() : '';
    const blood = ff.blood ? String(b.blood || '').trim() : '';
    const address = ff.address ? String(b.address || '').trim() : '';

    // Persist uploaded photo permanently (Cloudinary if configured, else MongoDB media_assets)
    let photo = '';
    let photo_public_id = '';
    let photo_storage = '';
    if (ff.photo && isImageDataUrl(b.photo)) {
      const stored = await storeImageFromDataUrl(b.photo, { folder: 'employees' });
      photo = stored.url;
      photo_public_id = stored.public_id;
      photo_storage = stored.storage;
    }

    // Validate & collect enabled custom manual fields
    const submittedCustom = b.custom_details && typeof b.custom_details === 'object' ? b.custom_details : {};
    const custom_details = {};
    for (const cf of activeCustomFields) {
      const val = String(submittedCustom[cf.label] ?? submittedCustom[cf.id] ?? '').trim().slice(0, 500);
      if (cf.required && !val) {
        return res.status(400).json({ error: `${cf.label} is required.` });
      }
      if (val) {
        custom_details[cf.label] = val;
      }
    }

    // Prevent accidental duplicate submission (same name + same contact)
    if (contact) {
      const dup = await col('employees').findOne(
        { name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' }, contact },
        { projection: { _id: 0, code: 1 } }
      );
      if (dup) {
        return res.status(409).json({
          error: `An employee with this name and contact number is already registered (ID: ${dup.code}).`,
        });
      }
    }

    const code = await generateNextEmployeeCode();
    const id = shortId();
    const now = nowSqlDateTime();

    // Auto-assign QR self-registered employee to the matching site's Admin if one exists
    let ownerAdminId = '';
    if (site) {
      const adminRole = await col('roles').findOne({ slug: 'admin' }, { projection: { _id: 0, id: 1 } });
      if (adminRole) {
        const adminUr = await col('user_roles').find({ role_id: adminRole.id }, { projection: { _id: 0, user_id: 1 } }).toArray();
        const adminIds = adminUr.map((r) => r.user_id);
        if (adminIds.length) {
          const matchedAdmin = await col('users').findOne(
            {
              id: { $in: adminIds },
              status: 'active',
              is_super_admin: { $nin: [1, true] },
              assigned_site: { $regex: `^${escapeRegex(site)}$`, $options: 'i' },
            },
            { projection: { _id: 0, id: 1 } }
          );
          if (matchedAdmin) ownerAdminId = matchedAdmin.id;
        }
      }
    }

    const doc = {
      id,
      code,
      name,
      photo,
      photo_public_id,
      photo_storage,
      designation,
      ctc: 0, // Never accepted or exposed on public QR form — Super Admin fills later if needed
      site,
      contact,
      emergency,
      blood,
      address,
      owner_admin_id: ownerAdminId,
      custom_details,
      source: 'qr_self_registration',
      created_by: null,
      created_at: now,
      updated_at: now,
    };

    await col('employees').insertOne(doc);

    if (ownerAdminId) {
      await col('user_employee_allocations').updateOne(
        { user_id: ownerAdminId, employee_id: id },
        {
          $setOnInsert: {
            id: uid(),
            user_id: ownerAdminId,
            employee_id: id,
            allocated_by: null,
            created_at: now,
          },
        },
        { upsert: true }
      );
    }

    await logActivity({
      userId: null,
      username: 'qr-registration',
      action: 'New Employee Self-Registered via QR',
      module: 'Employees',
      details: { code, name, site: site || null },
    });

    res.status(201).json({
      ok: true,
      employee: {
        code,
        name,
        site,
        designation,
      },
    });
  })
);

export default router;

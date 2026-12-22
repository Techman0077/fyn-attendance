import crypto from 'node:crypto';
import { Router } from 'express';
import { col, nowSqlDateTime, parseJsonField } from '../db/connection.js';
import { requireAuth, requireSuperAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { safeEqual, uid } from '../utils/crypto.js';

const router = Router();

export const DEFAULT_QR_VISIBLE_FIELDS = {
  photo: true,
  code: true,
  name: true,
  designation: true,
  site: true,
  contact: true,
  emergency: true,
  blood: true,
  address: false,
  ctc: false,
};

function generateQrToken() {
  return crypto.randomBytes(18).toString('base64url');
}

function sanitizeVisibleFields(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const clean = {};
  for (const [key, defVal] of Object.entries(DEFAULT_QR_VISIBLE_FIELDS)) {
    clean[key] = src[key] !== undefined ? Boolean(src[key]) : defVal;
  }
  return clean;
}

function sanitizeCustomFields(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 30)
    .map((item) => ({
      id: String(item?.id || uid()).trim(),
      label: String(item?.label || '').trim().slice(0, 80),
      value: String(item?.value || '').trim().slice(0, 300),
      enabled: item?.enabled !== false,
    }))
    .filter((item) => item.label || item.value);
}

async function getOrInitQrConfig() {
  const s = await col('app_settings').findOne({ id: 'global' }, { projection: { _id: 0 } });
  const existing = parseJsonField(s?.qr_config, null);
  if (existing && typeof existing.token === 'string' && existing.token.length >= 16) {
    return {
      token: existing.token,
      enabled: existing.enabled !== false,
      title: String(existing.title || 'Employee Details Portal').trim(),
      subtitle: String(existing.subtitle || 'Verified Employee Directory').trim(),
      visible_fields: sanitizeVisibleFields(existing.visible_fields),
      custom_fields: sanitizeCustomFields(existing.custom_fields),
      updated_at: existing.updated_at || nowSqlDateTime(),
    };
  }

  const created = {
    token: generateQrToken(),
    enabled: true,
    title: 'Employee Details Portal',
    subtitle: 'Verified Employee Directory',
    visible_fields: { ...DEFAULT_QR_VISIBLE_FIELDS },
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
    res.json({ qr_config });
  })
);

// Super Admin ONLY: update visible fields, custom manual fields, title/subtitle, or enabled flag (token stays PERMANENT)
router.put(
  '/config',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const cur = await getOrInitQrConfig();
    const b = req.body || {};

    const next = {
      token: cur.token, // NEVER changed on normal save -> QR code stays permanent!
      enabled: b.enabled !== undefined ? Boolean(b.enabled) : cur.enabled,
      title: String(b.title ?? cur.title).trim().slice(0, 100) || 'Employee Details Portal',
      subtitle: String(b.subtitle ?? cur.subtitle).trim().slice(0, 200),
      visible_fields: b.visible_fields !== undefined ? sanitizeVisibleFields(b.visible_fields) : cur.visible_fields,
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
      action: 'Permanent QR Settings Updated',
      module: 'QR Directory',
      details: {
        enabled: next.enabled,
        visible_fields: next.visible_fields,
        custom_field_count: next.custom_fields.length,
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
      module: 'QR Directory',
      details: { note: 'Previous QR code invalidated' },
    });

    res.json({ qr_config: next });
  })
);

// PUBLIC endpoint opened when scanning the permanent QR code (returns ONLY enabled fields)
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
      return res.status(403).json({ error: 'This QR code is currently disabled by the Super Admin.' });
    }

    const vf = sanitizeVisibleFields(qrCfg.visible_fields);
    const brandingRaw = parseJsonField(s?.branding, {});
    const branding = {
      appName: brandingRaw.appName || 'Attendance Management System',
      companyName: brandingRaw.companyName || '',
      companyLogo: brandingRaw.companyLogo || '',
      companyAddress: brandingRaw.companyAddress || '',
      idCardColor: brandingRaw.idCardColor || '#1d4ed8',
    };

    // Build strict MongoDB projection so hidden fields are never even read or returned
    const projection = { _id: 0, id: 1 };
    for (const [field, visible] of Object.entries(vf)) {
      if (visible) projection[field] = 1;
    }

    const rawEmps = await col('employees')
      .find({}, { projection })
      .sort({ code: 1, name: 1 })
      .toArray();

    const employees = rawEmps.map((e) => {
      const out = { id: e.id };
      if (vf.photo) out.photo = e.photo || '';
      if (vf.code) out.code = e.code || '';
      if (vf.name) out.name = e.name || '';
      if (vf.designation) out.designation = e.designation || '';
      if (vf.site) out.site = e.site || '';
      if (vf.contact) out.contact = e.contact || '';
      if (vf.emergency) out.emergency = e.emergency || '';
      if (vf.blood) out.blood = e.blood || '';
      if (vf.address) out.address = e.address || '';
      if (vf.ctc) out.ctc = Number(e.ctc || 0);
      return out;
    });

    const sites = vf.site
      ? [...new Set(employees.map((e) => String(e.site || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))
      : [];

    const custom_fields = sanitizeCustomFields(qrCfg.custom_fields).filter((f) => f.enabled);

    res.json({
      title: String(qrCfg.title || 'Employee Details Portal'),
      subtitle: String(qrCfg.subtitle || ''),
      branding,
      visible_fields: vf,
      custom_fields,
      sites,
      employees,
    });
  })
);

export default router;

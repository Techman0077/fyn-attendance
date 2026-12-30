import { Router } from 'express';
import { col, nowSqlDateTime, parseJsonField } from '../db/connection.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { uid } from '../utils/crypto.js';
import { isImageDataUrl, isTemporaryBlobUrl, storeImageFromDataUrl } from '../utils/mediaStorage.js';
import { invalidateBootstrapCache } from './auth.js';

const router = Router();

const mapTheme = (t) => ({
  id: t.id,
  name: t.name,
  style_type: t.style_type,
  is_preset: Boolean(t.is_preset),
  config: parseJsonField(t.config, {}),
  created_at: t.created_at,
  updated_at: t.updated_at,
});

async function persistMediaValue(value, folder = 'branding') {
  if (value === undefined) return undefined;
  if (value === null) return '';
  const str = String(value).trim();
  if (!str) return '';
  if (isTemporaryBlobUrl(str)) {
    throw new Error('Temporary browser image URLs cannot be saved. Please re-upload the image file.');
  }
  if (isImageDataUrl(str)) {
    const saved = await storeImageFromDataUrl(str, { folder });
    return saved.url;
  }
  return str;
}

// One-time non-destructive startup migration: moves legacy inline base64 images out of app_settings
// into permanent media_assets (/api/media/:id) so /api/auth/bootstrap drops from ~173 KB to ~1.5 KB.
export async function migrateInlineSettingsImages() {
  try {
    const cur = await col('app_settings').findOne({ id: 'global' }, { projection: { _id: 0 } });
    if (!cur) return;

    const updates = {};
    const curBranding = parseJsonField(cur.branding, {});
    const nextBranding = { ...curBranding };
    let brandingChanged = false;
    for (const field of ['companyLogo', 'loginLogo', 'favicon']) {
      if (isImageDataUrl(curBranding[field])) {
        const saved = await storeImageFromDataUrl(curBranding[field], { folder: 'branding' });
        nextBranding[field] = saved.url;
        brandingChanged = true;
      }
    }
    if (brandingChanged) updates.branding = nextBranding;

    const curLogin = parseJsonField(cur.login_config, {});
    const nextLogin = { ...curLogin };
    let loginChanged = false;
    for (const field of ['logo', 'backgroundImage']) {
      if (isImageDataUrl(curLogin[field])) {
        const saved = await storeImageFromDataUrl(curLogin[field], { folder: 'branding' });
        nextLogin[field] = saved.url;
        loginChanged = true;
      }
    }
    if (loginChanged) updates.login_config = nextLogin;

    if (Object.keys(updates).length > 0) {
      updates.updated_at = nowSqlDateTime();
      await col('app_settings').updateOne({ id: 'global' }, { $set: updates });
      invalidateBootstrapCache();
      console.log(`[Settings] Migrated inline base64 images (${Object.keys(updates).filter((k) => k !== 'updated_at').join(', ')}) to permanent media storage.`);
    }
  } catch (err) {
    console.warn('[Settings] Inline image migration skipped:', err?.message || err);
  }
}

const mapSettings = (s) => ({
  branding: parseJsonField(s?.branding, {}),
  colors: parseJsonField(s?.colors, {}),
  login_config: parseJsonField(s?.login_config, {}),
  menu_config: parseJsonField(s?.menu_config, []),
  system_config: parseJsonField(s?.system_config, {}),
  active_theme_id: s?.active_theme_id || null,
});

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const s = await col('app_settings').findOne({ id: 'global' }, { projection: { _id: 0 } });
    const themeDocs = await col('themes')
      .find({}, { projection: { _id: 0 } })
      .sort({ is_preset: -1, name: 1 })
      .toArray();

    res.json({
      settings: mapSettings(s),
      themes: themeDocs.map(mapTheme),
    });
  })
);

router.put(
  '/',
  requireAuth,
  requireAnyPerm(['customization.access', 'themes.access', 'settings.access', 'company.edit']),
  asyncHandler(async (req, res) => {
    const patch = req.body?.patch || {};
    const auditAction = String(req.body?.auditAction || 'Settings Updated');
    const auditModule = String(req.body?.auditModule || 'System Settings');

    const cur = await col('app_settings').findOne({ id: 'global' }, { projection: { _id: 0 } });
    if (!cur) return res.status(404).json({ error: 'Global settings row missing.' });

    const updateFields = {
      updated_by: req.user.id,
      updated_at: nowSqlDateTime(),
    };

    try {
      if (patch.branding !== undefined && typeof patch.branding === 'object' && patch.branding !== null) {
        const curBranding = parseJsonField(cur.branding, {});
        const nextBranding = { ...curBranding, ...patch.branding };
        for (const field of ['companyLogo', 'loginLogo', 'favicon']) {
          if (patch.branding[field] !== undefined) {
            nextBranding[field] = await persistMediaValue(patch.branding[field], 'branding');
          }
        }
        updateFields.branding = nextBranding;
      }

      if (patch.colors !== undefined && typeof patch.colors === 'object' && patch.colors !== null) {
        const curColors = parseJsonField(cur.colors, {});
        updateFields.colors = { ...curColors, ...patch.colors };
      }

      if (patch.login_config !== undefined && typeof patch.login_config === 'object' && patch.login_config !== null) {
        const curLogin = parseJsonField(cur.login_config, {});
        const nextLogin = { ...curLogin, ...patch.login_config };
        for (const field of ['logo', 'backgroundImage']) {
          if (patch.login_config[field] !== undefined) {
            nextLogin[field] = await persistMediaValue(patch.login_config[field], 'branding');
          }
        }
        updateFields.login_config = nextLogin;
      }
    } catch (err) {
      return res.status(400).json({ error: err?.message || 'Failed to save uploaded image asset.' });
    }

    if (patch.menu_config !== undefined) updateFields.menu_config = patch.menu_config;
    if (patch.system_config !== undefined && typeof patch.system_config === 'object' && patch.system_config !== null) {
      const curSys = parseJsonField(cur.system_config, {});
      updateFields.system_config = { ...curSys, ...patch.system_config };
    }
    if (patch.active_theme_id !== undefined) {
      if (patch.active_theme_id) {
        const exists = await col('themes').findOne(
          { id: patch.active_theme_id },
          { projection: { _id: 0, id: 1 } }
        );
        if (!exists) {
          return res.status(400).json({ error: 'Selected theme was not found.' });
        }
      }
      updateFields.active_theme_id = patch.active_theme_id || null;
    }

    await col('app_settings').updateOne({ id: 'global' }, { $set: updateFields });
    invalidateBootstrapCache();
    const updated = await col('app_settings').findOne({ id: 'global' }, { projection: { _id: 0 } });

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: auditAction,
      module: auditModule,
      details: { keys: Object.keys(patch) },
    });

    res.json({ ok: true, settings: mapSettings(updated) });
  })
);

router.post(
  '/themes',
  requireAuth,
  requirePerm('themes.access'),
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const styleType = String(b.style_type || 'corporate').trim();
    if (!name) return res.status(400).json({ error: 'Theme name is required.' });

    const id = uid();
    const now = nowSqlDateTime();
    const doc = {
      id,
      name,
      style_type: styleType,
      is_preset: 0,
      config: parseJsonField(b.config, {}),
      created_by: req.user.id,
      created_at: now,
      updated_at: now,
    };
    await col('themes').insertOne(doc);

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Theme Created',
      module: 'Theme Management',
      details: { name, style: styleType },
    });
    res.status(201).json({ theme: mapTheme(doc) });
  })
);

router.put(
  '/themes/:id',
  requireAuth,
  requirePerm('themes.access'),
  asyncHandler(async (req, res) => {
    const existing = await col('themes').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    if (!existing) return res.status(404).json({ error: 'Theme not found.' });

    const b = req.body || {};
    const name = String(b.name || existing.name).trim();
    const styleType = String(b.style_type || existing.style_type).trim();

    await col('themes').updateOne(
      { id: req.params.id },
      {
        $set: {
          name,
          style_type: styleType,
          config: parseJsonField(b.config, {}),
          updated_at: nowSqlDateTime(),
        },
      }
    );

    const updated = await col('themes').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    invalidateBootstrapCache();
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Theme Updated',
      module: 'Theme Management',
      details: { name, style: styleType },
    });
    res.json({ theme: mapTheme(updated) });
  })
);

router.delete(
  '/themes/:id',
  requireAuth,
  requirePerm('themes.access'),
  asyncHandler(async (req, res) => {
    const existing = await col('themes').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    if (!existing) return res.status(404).json({ error: 'Theme not found.' });
    if (existing.is_preset === 1 || existing.is_preset === true) {
      return res.status(400).json({ error: 'Preset themes cannot be deleted.' });
    }

    await col('themes').deleteOne({ id: req.params.id });
    invalidateBootstrapCache();
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Theme Deleted',
      module: 'Theme Management',
      details: { name: existing.name },
    });
    res.json({ ok: true });
  })
);

// Upload image permanently to Cloudinary (if configured) or MongoDB media_assets
router.post(
  '/upload',
  requireAuth,
  requireAnyPerm(['employees.add', 'employees.edit', 'company.edit', 'customization.access']),
  asyncHandler(async (req, res) => {
    const dataUrl = String(req.body?.dataUrl || '');
    const folder = String(req.body?.folder || 'uploads').replace(/[^a-zA-Z0-9_-]/g, '') || 'uploads';
    try {
      const saved = await storeImageFromDataUrl(dataUrl, { folder });
      res.json(saved);
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Failed to upload image.' });
    }
  })
);

export default router;

import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { CONFIG } from '../config.js';
import { col, nowSqlDateTime, parseJsonField } from '../db/connection.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { uid } from '../utils/crypto.js';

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
      settings: {
        branding: parseJsonField(s?.branding, {}),
        colors: parseJsonField(s?.colors, {}),
        login_config: parseJsonField(s?.login_config, {}),
        menu_config: parseJsonField(s?.menu_config, []),
        system_config: parseJsonField(s?.system_config, {}),
        active_theme_id: s?.active_theme_id || null,
      },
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
    if (patch.branding !== undefined) updateFields.branding = patch.branding;
    if (patch.colors !== undefined) updateFields.colors = patch.colors;
    if (patch.login_config !== undefined) updateFields.login_config = patch.login_config;
    if (patch.menu_config !== undefined) updateFields.menu_config = patch.menu_config;
    if (patch.system_config !== undefined) updateFields.system_config = patch.system_config;
    if (patch.active_theme_id !== undefined) updateFields.active_theme_id = patch.active_theme_id;

    await col('app_settings').updateOne({ id: 'global' }, { $set: updateFields });

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: auditAction,
      module: auditModule,
      details: { keys: Object.keys(patch) },
    });

    res.json({ ok: true });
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

// Upload base64 dataUrl image to backend/data/uploads/ and return served URL
router.post(
  '/upload',
  requireAuth,
  requireAnyPerm(['employees.add', 'employees.edit', 'company.edit', 'customization.access']),
  (req, res) => {
    const dataUrl = String(req.body?.dataUrl || '');
    const folder = String(req.body?.folder || 'uploads').replace(/[^a-zA-Z0-9_-]/g, '');
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(dataUrl);
    if (!match) return res.status(400).json({ error: 'Invalid image payload.' });

    const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
    const buf = Buffer.from(match[2], 'base64');
    const dir = path.join(CONFIG.uploadsDir, folder);
    fs.mkdirSync(dir, { recursive: true });
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    fs.writeFileSync(path.join(dir, filename), buf);

    res.json({ url: `/uploads/${folder}/${filename}` });
  }
);

export default router;

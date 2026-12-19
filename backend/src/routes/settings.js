import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { CONFIG } from '../config.js';
import { db } from '../db/connection.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { logActivity } from '../utils/audit.js';
import { uid } from '../utils/crypto.js';

const router = Router();

const mapTheme = (t) => ({
  id: t.id,
  name: t.name,
  style_type: t.style_type,
  is_preset: Boolean(t.is_preset),
  config: JSON.parse(t.config || '{}'),
  created_at: t.created_at,
  updated_at: t.updated_at,
});

router.get('/', requireAuth, (req, res) => {
  const s = db.prepare('SELECT * FROM app_settings WHERE id = ?').get('global');
  const themes = db.prepare('SELECT * FROM themes ORDER BY is_preset DESC, name ASC').all().map(mapTheme);

  res.json({
    settings: {
      branding: JSON.parse(s?.branding || '{}'),
      colors: JSON.parse(s?.colors || '{}'),
      login_config: JSON.parse(s?.login_config || '{}'),
      menu_config: JSON.parse(s?.menu_config || '[]'),
      system_config: JSON.parse(s?.system_config || '{}'),
      active_theme_id: s?.active_theme_id || null,
    },
    themes,
  });
});

router.put(
  '/',
  requireAuth,
  requireAnyPerm(['customization.access', 'themes.access', 'settings.access', 'company.edit']),
  (req, res) => {
    const patch = req.body?.patch || {};
    const auditAction = String(req.body?.auditAction || 'Settings Updated');
    const auditModule = String(req.body?.auditModule || 'System Settings');

    const cur = db.prepare('SELECT * FROM app_settings WHERE id = ?').get('global');
    if (!cur) return res.status(404).json({ error: 'Global settings row missing.' });

    const branding = patch.branding !== undefined ? JSON.stringify(patch.branding) : cur.branding;
    const colors = patch.colors !== undefined ? JSON.stringify(patch.colors) : cur.colors;
    const loginConfig = patch.login_config !== undefined ? JSON.stringify(patch.login_config) : cur.login_config;
    const menuConfig = patch.menu_config !== undefined ? JSON.stringify(patch.menu_config) : cur.menu_config;
    const systemConfig = patch.system_config !== undefined ? JSON.stringify(patch.system_config) : cur.system_config;
    const activeThemeId = patch.active_theme_id !== undefined ? patch.active_theme_id : cur.active_theme_id;

    db.prepare(`
      UPDATE app_settings
      SET branding = ?, colors = ?, login_config = ?, menu_config = ?, system_config = ?, active_theme_id = ?, updated_by = ?, updated_at = datetime('now')
      WHERE id = 'global'
    `).run(branding, colors, loginConfig, menuConfig, systemConfig, activeThemeId, req.user.id);

    logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: auditAction,
      module: auditModule,
      details: { keys: Object.keys(patch) },
    });

    res.json({ ok: true });
  }
);

router.post('/themes', requireAuth, requirePerm('themes.access'), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const styleType = String(b.style_type || 'corporate').trim();
  if (!name) return res.status(400).json({ error: 'Theme name is required.' });

  const id = uid();
  db.prepare(`
    INSERT INTO themes (id, name, style_type, is_preset, config, created_by)
    VALUES (?, ?, ?, 0, ?, ?)
  `).run(id, name, styleType, JSON.stringify(b.config || {}), req.user.id);

  const created = db.prepare('SELECT * FROM themes WHERE id = ?').get(id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Theme Created',
    module: 'Theme Management',
    details: { name, style: styleType },
  });
  res.status(201).json({ theme: mapTheme(created) });
});

router.put('/themes/:id', requireAuth, requirePerm('themes.access'), (req, res) => {
  const existing = db.prepare('SELECT * FROM themes WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Theme not found.' });

  const b = req.body || {};
  const name = String(b.name || existing.name).trim();
  const styleType = String(b.style_type || existing.style_type).trim();

  db.prepare(`
    UPDATE themes
    SET name = ?, style_type = ?, config = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(name, styleType, JSON.stringify(b.config || {}), req.params.id);

  const updated = db.prepare('SELECT * FROM themes WHERE id = ?').get(req.params.id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Theme Updated',
    module: 'Theme Management',
    details: { name, style: styleType },
  });
  res.json({ theme: mapTheme(updated) });
});

router.delete('/themes/:id', requireAuth, requirePerm('themes.access'), (req, res) => {
  const existing = db.prepare('SELECT * FROM themes WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Theme not found.' });
  if (existing.is_preset === 1) return res.status(400).json({ error: 'Preset themes cannot be deleted.' });

  db.prepare('DELETE FROM themes WHERE id = ?').run(req.params.id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Theme Deleted',
    module: 'Theme Management',
    details: { name: existing.name },
  });
  res.json({ ok: true });
});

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

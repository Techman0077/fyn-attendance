import { Router } from 'express';
import { db } from '../db/connection.js';
import { hashPassword, signToken, verifyPassword } from '../utils/crypto.js';
import { logActivity } from '../utils/audit.js';
import { buildUserAccess, requireAuth } from '../middleware/auth.js';

const router = Router();

// Public bootstrap (login page customization + active theme only)
router.get('/bootstrap', (req, res) => {
  const s = db.prepare('SELECT branding, colors, login_config, active_theme_id FROM app_settings WHERE id = ?').get('global');
  let activeTheme = null;
  if (s?.active_theme_id) {
    const t = db.prepare('SELECT id, name, style_type, is_preset, config FROM themes WHERE id = ?').get(s.active_theme_id);
    if (t) {
      activeTheme = { ...t, is_preset: Boolean(t.is_preset), config: JSON.parse(t.config || '{}') };
    }
  }
  res.json({
    branding: JSON.parse(s?.branding || '{}'),
    colors: JSON.parse(s?.colors || '{}'),
    login_config: JSON.parse(s?.login_config || '{}'),
    active_theme_id: s?.active_theme_id || null,
    active_theme: activeTheme,
  });
});

// Username + password login (no public registration)
router.post('/login', (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }
  if (user.status !== 'active') {
    return res.status(403).json({ error: 'This account is inactive. Contact the Super Admin to activate it.' });
  }

  const access = buildUserAccess(user.id);
  const token = signToken({ sub: user.id, username: user.username });

  logActivity({
    userId: user.id,
    username: user.username,
    action: 'User Login',
    module: 'Authentication',
    details: { username: user.username },
  });

  res.json({ token, access });
});

router.post('/logout', requireAuth, (req, res) => {
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'User Logout',
    module: 'Authentication',
    details: { username: req.user.username },
  });
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json(req.access);
});

router.post('/change-password', requireAuth, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (!currentPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'Current password and new password (min 6 chars) are required.' });
  }

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }

  const nextHash = hashPassword(newPassword);
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(nextHash, req.user.id);

  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Password Changed',
    module: 'Authentication',
    details: { username: req.user.username },
  });

  res.json({ ok: true });
});

export default router;

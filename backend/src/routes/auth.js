import { Router } from 'express';
import { db } from '../db/connection.js';
import { hashPassword, safeEqual, signToken, uid, verifyPassword } from '../utils/crypto.js';
import { logActivity } from '../utils/audit.js';
import { buildUserAccess, requireAuth } from '../middleware/auth.js';

const router = Router();

function readEnvSuperAdminCredentials() {
  const username = String(process.env.SUPER_ADMIN_USERNAME || '').trim().toLowerCase();
  const password = String(process.env.SUPER_ADMIN_PASSWORD || '');
  return {
    username,
    password,
    fullName: String(process.env.SUPER_ADMIN_FULL_NAME || 'Super Administrator').trim() || 'Super Administrator',
    email: String(process.env.SUPER_ADMIN_EMAIL || '').trim(),
    configured: Boolean(username && password),
  };
}

function sanitizeForLog(value) {
  return String(value || '').replace(/[\r\n]/g, '').slice(0, 64);
}

function ensureEnvSuperAdminUser(envCreds) {
  const saRole = db.prepare(`SELECT id, name FROM roles WHERE slug = 'super_admin'`).get();
  if (!saRole) {
    throw new Error('Super Admin role is missing from the database.');
  }

  let user = db.prepare('SELECT * FROM users WHERE lower(username) = ?').get(envCreds.username);
  if (!user) {
    const id = uid();
    const pwHash = hashPassword(envCreds.password);
    db.exec('BEGIN');
    try {
      db.prepare(`
        INSERT INTO users (id, username, password_hash, full_name, email, phone, status, is_super_admin, is_initial_super_admin)
        VALUES (?, ?, ?, ?, ?, '', 'active', 1, 1)
      `).run(id, envCreds.username, pwHash, envCreds.fullName, envCreds.email);
      db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)').run(id, saRole.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    console.log(`[Auth] Created Super Admin account from environment (username: ${sanitizeForLog(envCreds.username)}).`);
    return user;
  }

  // Non-destructive: preserve existing user row, password_hash, profile, and all other DB data.
  if (user.status !== 'active' || user.is_super_admin !== 1) {
    db.prepare(`
      UPDATE users
      SET status = 'active', is_super_admin = 1, updated_at = datetime('now')
      WHERE id = ?
    `).run(user.id);
    console.log(`[Auth] Ensured active Super Admin status for environment user (username: ${sanitizeForLog(envCreds.username)}).`);
  }

  const hasRole = db.prepare('SELECT 1 FROM user_roles WHERE user_id = ? AND role_id = ?').get(user.id, saRole.id);
  if (!hasRole) {
    db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)').run(user.id, saRole.id);
    console.log(`[Auth] Assigned super_admin role to environment user (username: ${sanitizeForLog(envCreds.username)}).`);
  }

  return db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
}

export function initSuperAdminFromEnv() {
  const envCreds = readEnvSuperAdminCredentials();
  console.log(
    `[Auth Config] SUPER_ADMIN_USERNAME configured: ${Boolean(envCreds.username)}, SUPER_ADMIN_PASSWORD configured: ${Boolean(envCreds.password)}`
  );
  if (!envCreds.configured) {
    console.warn('[Auth Config] Environment Super Admin login inactive (missing SUPER_ADMIN_USERNAME or SUPER_ADMIN_PASSWORD).');
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(envCreds.username);
  if (!existing) {
    ensureEnvSuperAdminUser(envCreds);
  } else {
    console.log(`[Auth Config] Existing database account found for SUPER_ADMIN_USERNAME (username: ${sanitizeForLog(envCreds.username)}).`);
  }
}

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
    console.warn('[Auth] Login failed (400): missing username or password.');
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  // 1. Authenticate Super Admin directly against Render/environment credentials
  const envCreds = readEnvSuperAdminCredentials();
  const matchesEnvUsername = envCreds.configured && safeEqual(username, envCreds.username);
  const matchesEnvPassword = envCreds.configured && safeEqual(password, envCreds.password);

  if (matchesEnvUsername && matchesEnvPassword) {
    const user = ensureEnvSuperAdminUser(envCreds);
    const access = buildUserAccess(user.id);
    const token = signToken({ sub: user.id, username: user.username });

    logActivity({
      userId: user.id,
      username: user.username,
      action: 'Super Admin Login',
      module: 'Authentication',
      details: { username: user.username, source: 'env' },
    });

    console.log(`[Auth] Super Admin login succeeded via environment credentials (username: ${sanitizeForLog(user.username)}).`);
    return res.json({ token, access });
  }

  // 2. Normal database user login (preserves existing users and DB-changed passwords)
  const user = db.prepare('SELECT * FROM users WHERE lower(username) = ?').get(username);
  if (!user) {
    console.warn(
      `[Auth] Login failed (401): user not found (username: ${sanitizeForLog(username)}, env_configured: ${envCreds.configured}, env_username_match: ${matchesEnvUsername}).`
    );
    return res.status(401).json({ error: 'Invalid username or password.' });
  }
  if (!verifyPassword(password, user.password_hash)) {
    console.warn(
      `[Auth] Login failed (401): password mismatch (username: ${sanitizeForLog(username)}, env_configured: ${envCreds.configured}, env_username_match: ${matchesEnvUsername}).`
    );
    return res.status(401).json({ error: 'Invalid username or password.' });
  }
  if (user.status !== 'active') {
    console.warn(`[Auth] Login blocked (403): account inactive (username: ${sanitizeForLog(username)}).`);
    return res.status(403).json({ error: 'This account is inactive. Contact the Super Admin to activate it.' });
  }

  const access = buildUserAccess(user.id);
  const token = signToken({ sub: user.id, username: user.username });

  logActivity({
    userId: user.id,
    username: user.username,
    action: 'User Login',
    module: 'Authentication',
    details: { username: user.username, source: 'database' },
  });

  console.log(`[Auth] User login succeeded via database (username: ${sanitizeForLog(user.username)}).`);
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

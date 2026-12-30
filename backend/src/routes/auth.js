import crypto from 'node:crypto';
import { Router } from 'express';
import { col, escapeRegex, nowSqlDateTime, parseJsonField } from '../db/connection.js';
import { hashPassword, safeEqual, signToken, uid, verifyPassword, verifyPasswordAsync } from '../utils/crypto.js';
import { logActivity } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildUserAccess, requireAuth } from '../middleware/auth.js';

const router = Router();

// In-memory cache for public /api/auth/bootstrap (invalidated whenever settings or themes change)
let bootstrapCache = null;
let bootstrapCacheAt = 0;
const BOOTSTRAP_CACHE_TTL_MS = 60_000;

export function invalidateBootstrapCache() {
  bootstrapCache = null;
  bootstrapCacheAt = 0;
}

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

async function findUserByUsername(username) {
  const clean = String(username || '').trim().toLowerCase();
  if (!clean) return null;
  // Hit the unique { username: 1 } index first; only fall back to regex for mixed-case legacy records
  const exact = await col('users').findOne(
    { username: clean },
    { projection: { _id: 0 } }
  );
  if (exact) return exact;
  return col('users').findOne(
    { username: { $regex: `^${escapeRegex(clean)}$`, $options: 'i' } },
    { projection: { _id: 0 } }
  );
}

async function ensureEnvSuperAdminUser(envCreds) {
  const [saRole, existingUser] = await Promise.all([
    col('roles').findOne({ slug: 'super_admin' }, { projection: { _id: 0, id: 1 } }),
    findUserByUsername(envCreds.username),
  ]);
  if (!saRole) {
    throw new Error('Super Admin role is missing from the database.');
  }

  const now = nowSqlDateTime();
  let user = existingUser;
  if (!user) {
    const id = uid();
    const pwHash = hashPassword(envCreds.password);
    await col('users').insertOne({
      id,
      username: envCreds.username,
      password_hash: pwHash,
      full_name: envCreds.fullName,
      email: envCreds.email,
      phone: '',
      status: 'active',
      is_super_admin: 1,
      is_initial_super_admin: 1,
      created_by: null,
      created_at: now,
      updated_at: now,
    });
    await col('user_roles').updateOne(
      { user_id: id, role_id: saRole.id },
      { $setOnInsert: { user_id: id, role_id: saRole.id, assigned_at: now, assigned_by: null } },
      { upsert: true }
    );
    user = await col('users').findOne({ id }, { projection: { _id: 0 } });
    console.log(`[Auth] Created Super Admin account from environment (username: ${sanitizeForLog(envCreds.username)}).`);
    return user;
  }

  // Non-destructive: preserve existing user row, password_hash, profile, and all other DB data.
  const needsStatusFix = user.status !== 'active' || (user.is_super_admin !== 1 && user.is_super_admin !== true);
  if (needsStatusFix) {
    await col('users').updateOne(
      { id: user.id },
      { $set: { status: 'active', is_super_admin: 1, updated_at: now } }
    );
    user = { ...user, status: 'active', is_super_admin: 1 };
    console.log(`[Auth] Ensured active Super Admin status for environment user (username: ${sanitizeForLog(envCreds.username)}).`);
  }

  const hasRole = await col('user_roles').findOne({ user_id: user.id, role_id: saRole.id }, { projection: { _id: 1 } });
  if (!hasRole) {
    await col('user_roles').updateOne(
      { user_id: user.id, role_id: saRole.id },
      { $setOnInsert: { user_id: user.id, role_id: saRole.id, assigned_at: now, assigned_by: null } },
      { upsert: true }
    );
    console.log(`[Auth] Assigned super_admin role to environment user (username: ${sanitizeForLog(envCreds.username)}).`);
  }

  return user;
}

export async function initSuperAdminFromEnv() {
  const envCreds = readEnvSuperAdminCredentials();
  console.log(
    `[Auth Config] SUPER_ADMIN_USERNAME configured: ${Boolean(envCreds.username)}, SUPER_ADMIN_PASSWORD configured: ${Boolean(envCreds.password)}`
  );
  if (!envCreds.configured) {
    console.warn('[Auth Config] Environment Super Admin login inactive (missing SUPER_ADMIN_USERNAME or SUPER_ADMIN_PASSWORD).');
    return;
  }

  const existing = await findUserByUsername(envCreds.username);
  if (!existing) {
    await ensureEnvSuperAdminUser(envCreds);
  } else {
    console.log(`[Auth Config] Existing database account found for SUPER_ADMIN_USERNAME (username: ${sanitizeForLog(envCreds.username)}).`);
  }
}

// Public bootstrap (login page customization + active theme only) — cached with ETag
router.get(
  '/bootstrap',
  asyncHandler(async (req, res) => {
    const now = Date.now();
    if (!bootstrapCache || now - bootstrapCacheAt >= BOOTSTRAP_CACHE_TTL_MS) {
      const s = await col('app_settings').findOne({ id: 'global' }, { projection: { _id: 0 } });
      let activeTheme = null;
      if (s?.active_theme_id) {
        const t = await col('themes').findOne(
          { id: s.active_theme_id },
          { projection: { _id: 0, id: 1, name: 1, style_type: 1, is_preset: 1, config: 1 } }
        );
        if (t) {
          activeTheme = {
            ...t,
            is_preset: Boolean(t.is_preset),
            config: parseJsonField(t.config, {}),
          };
        }
      }
      const payload = {
        branding: parseJsonField(s?.branding, {}),
        colors: parseJsonField(s?.colors, {}),
        login_config: parseJsonField(s?.login_config, {}),
        active_theme_id: s?.active_theme_id || null,
        active_theme: activeTheme,
      };
      const body = JSON.stringify(payload);
      const etag = `"${crypto.createHash('sha1').update(body).digest('hex')}"`;
      bootstrapCache = { body, etag };
      bootstrapCacheAt = now;
    }

    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.setHeader('ETag', bootstrapCache.etag);
    if (req.headers['if-none-match'] === bootstrapCache.etag) {
      return res.status(304).end();
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(bootstrapCache.body);
  })
);

// Username + password login (no public registration)
router.post(
  '/login',
  asyncHandler(async (req, res) => {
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
      const user = await ensureEnvSuperAdminUser(envCreds);
      const access = await buildUserAccess(user.id);
      const token = signToken({ sub: user.id, username: user.username });

      void logActivity({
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
    const user = await findUserByUsername(username);
    if (!user) {
      console.warn(
        `[Auth] Login failed (401): user not found (username: ${sanitizeForLog(username)}, env_configured: ${envCreds.configured}, env_username_match: ${matchesEnvUsername}).`
      );
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    const passwordOk = await verifyPasswordAsync(password, user.password_hash);
    if (!passwordOk) {
      console.warn(
        `[Auth] Login failed (401): password mismatch (username: ${sanitizeForLog(username)}, env_configured: ${envCreds.configured}, env_username_match: ${matchesEnvUsername}).`
      );
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    if (user.status !== 'active') {
      console.warn(`[Auth] Login blocked (403): account inactive (username: ${sanitizeForLog(username)}).`);
      return res.status(403).json({ error: 'This account is inactive. Contact the Super Admin to activate it.' });
    }

    const access = await buildUserAccess(user.id);
    const token = signToken({ sub: user.id, username: user.username });

    void logActivity({
      userId: user.id,
      username: user.username,
      action: 'User Login',
      module: 'Authentication',
      details: { username: user.username, source: 'database' },
    });

    console.log(`[Auth] User login succeeded via database (username: ${sanitizeForLog(user.username)}).`);
    res.json({ token, access });
  })
);

router.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'User Logout',
      module: 'Authentication',
      details: { username: req.user.username },
    });
    res.json({ ok: true });
  })
);

router.get('/me', requireAuth, (req, res) => {
  res.json(req.access);
});

// Authenticated users can change ONLY their own password (verifying current password)
router.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (!currentPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'Current password and new password (min 6 chars) are required.' });
    }

    const row = await col('users').findOne(
      { id: req.user.id },
      { projection: { _id: 0, password_hash: 1 } }
    );
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const nextHash = hashPassword(newPassword);
    await col('users').updateOne(
      { id: req.user.id },
      { $set: { password_hash: nextHash, updated_at: nowSqlDateTime() } }
    );

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Password Changed',
      module: 'Authentication',
      details: { username: req.user.username },
    });

    res.json({ ok: true });
  })
);

export default router;

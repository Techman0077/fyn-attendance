import crypto from 'node:crypto';
import { Router } from 'express';
import { col, escapeRegex, nowSqlDateTime, parseJsonField } from '../db/connection.js';
import { hashPasswordAsync, signToken, verifyPasswordAsync } from '../utils/crypto.js';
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

// Verify Super Admin account exists in MongoDB (authentication reads strictly from MongoDB, never env vars)
export async function verifySuperAdminInDb() {
  const saUsers = await col('users')
    .find(
      { is_super_admin: { $in: [1, true] }, status: 'active' },
      { projection: { _id: 0, username: 1 } }
    )
    .toArray();
  if (saUsers.length > 0) {
    console.log(
      `[Auth Config] MongoDB-only authentication active. Active Super Admin account(s): ${saUsers.map((u) => sanitizeForLog(u.username)).join(', ')}.`
    );
  } else {
    console.warn(
      '[Auth Config] WARNING: No active Super Admin account found in MongoDB users collection. Run seed script or create one in MongoDB.'
    );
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

    // Authenticate ALL accounts (Super Admin, Admin, Users) strictly against MongoDB users collection
    const user = await findUserByUsername(username);
    if (!user) {
      console.warn(`[Auth] Login failed (401): user not found (username: ${sanitizeForLog(username)}).`);
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    const passwordOk = await verifyPasswordAsync(password, user.password_hash);
    if (!passwordOk) {
      console.warn(`[Auth] Login failed (401): password mismatch (username: ${sanitizeForLog(username)}).`);
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    if (user.status !== 'active') {
      console.warn(`[Auth] Login blocked (403): account inactive (username: ${sanitizeForLog(username)}).`);
      return res.status(403).json({ error: 'This account is inactive. Contact the Super Admin to activate it.' });
    }

    const access = await buildUserAccess(user.id);
    const token = signToken({ sub: user.id, username: user.username });
    const isSa = Boolean(access?.is_super_admin);

    void logActivity({
      userId: user.id,
      username: user.username,
      action: isSa ? 'Super Admin Login' : 'User Login',
      module: 'Authentication',
      details: { username: user.username, source: 'mongodb' },
    });

    console.log(`[Auth] ${isSa ? 'Super Admin' : 'User'} login succeeded via MongoDB (username: ${sanitizeForLog(user.username)}).`);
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
    if (!row || !(await verifyPasswordAsync(currentPassword, row.password_hash))) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const nextHash = await hashPasswordAsync(newPassword);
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

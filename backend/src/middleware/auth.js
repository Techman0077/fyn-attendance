import { db } from '../db/connection.js';
import { verifyToken } from '../utils/crypto.js';

export function buildUserAccess(userId) {
  const user = db.prepare(`
    SELECT id, username, full_name, email, phone, status, is_super_admin, is_initial_super_admin, created_at
    FROM users
    WHERE id = ?
  `).get(userId);

  if (!user) return null;

  const role = db.prepare(`
    SELECT r.id, r.name, r.slug, r.is_super_admin
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = ?
    LIMIT 1
  `).get(userId);

  const isSuperAdmin = user.is_super_admin === 1 || role?.is_super_admin === 1;

  let permissions = [];
  if (isSuperAdmin) {
    permissions = db.prepare('SELECT key FROM permissions').all().map((p) => p.key);
  } else if (role) {
    permissions = db.prepare(`
      SELECT p.key
      FROM role_permissions rp
      JOIN permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = ?
    `).all(role.id).map((p) => p.key);
  }

  return {
    profile: {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      status: user.status,
      is_super_admin: Boolean(user.is_super_admin),
      is_initial_super_admin: Boolean(user.is_initial_super_admin),
    },
    role: role
      ? {
          id: role.id,
          name: role.name,
          slug: role.slug,
          is_super_admin: Boolean(role.is_super_admin),
        }
      : null,
    is_super_admin: Boolean(isSuperAdmin),
    permissions,
  };
}

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const token = authHeader.slice(7).trim();
  try {
    const decoded = verifyToken(token);
    const access = buildUserAccess(decoded.sub);
    if (!access || access.profile.status !== 'active') {
      return res.status(403).json({ error: 'Account is inactive or no longer exists.' });
    }
    req.access = access;
    req.user = access.profile;
    req.permSet = new Set(access.permissions);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
}

export function requireAnyPerm(keys) {
  return (req, res, next) => {
    if (req.access?.is_super_admin) return next();
    const ok = keys.some((k) => req.permSet?.has(k));
    if (!ok) {
      return res.status(403).json({ error: `Permission denied (requires one of: ${keys.join(', ')}).` });
    }
    next();
  };
}

export function requirePerm(key) {
  return requireAnyPerm([key]);
}

export function requireSuperAdmin(req, res, next) {
  if (!req.access?.is_super_admin) {
    return res.status(403).json({ error: 'Forbidden: Super Admin privileges required.' });
  }
  next();
}

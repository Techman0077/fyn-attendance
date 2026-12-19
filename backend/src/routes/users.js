import { Router } from 'express';
import { db } from '../db/connection.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { logActivity } from '../utils/audit.js';
import { hashPassword, uid } from '../utils/crypto.js';

const router = Router();

function listUsersWithRoles() {
  const rows = db.prepare(`
    SELECT u.id, u.username, u.full_name, u.email, u.phone, u.status, u.is_super_admin, u.is_initial_super_admin, u.created_at,
           r.id AS role_id, r.name AS role_name, r.slug AS role_slug, r.is_super_admin AS role_is_sa
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id
    ORDER BY u.created_at DESC
  `).all();

  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    status: row.status,
    is_super_admin: Boolean(row.is_super_admin),
    is_initial_super_admin: Boolean(row.is_initial_super_admin),
    created_at: row.created_at,
    user_roles: row.role_id
      ? [
          {
            role_id: row.role_id,
            roles: {
              id: row.role_id,
              name: row.role_name,
              slug: row.role_slug,
              is_super_admin: Boolean(row.role_is_sa),
            },
          },
        ]
      : [],
  }));
}

router.get('/', requireAuth, requirePerm('users.view'), (req, res) => {
  res.json({ users: listUsersWithRoles() });
});

router.post('/', requireAuth, requirePerm('users.create'), (req, res) => {
  const b = req.body || {};
  const username = String(b.username || '').trim().toLowerCase();
  const fullName = String(b.full_name || '').trim();
  const password = String(b.password || '');
  const email = String(b.email || '').trim();
  const phone = String(b.phone || '').trim();
  const roleId = String(b.role_id || '').trim();
  const status = b.status === 'inactive' ? 'inactive' : 'active';

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return res.status(400).json({ error: 'Username must be 3-32 characters (a-z, 0-9, ., _, -).' });
  }
  if (!fullName) return res.status(400).json({ error: 'Full name is required.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (!roleId) return res.status(400).json({ error: 'Role is required.' });

  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(roleId);
  if (!role) return res.status(400).json({ error: 'Selected role not found.' });

  if (role.is_super_admin === 1 && !req.access.is_super_admin) {
    return res.status(403).json({ error: 'Normal Admin users cannot create another Super Admin.' });
  }

  const dup = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (dup) return res.status(409).json({ error: 'Username already exists.' });

  const id = uid();
  const pwHash = hashPassword(password);

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO users (id, username, password_hash, full_name, email, phone, status, is_super_admin, is_initial_super_admin, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(id, username, pwHash, fullName, email, phone, status, role.is_super_admin ? 1 : 0, req.user.id);

    db.prepare(`
      INSERT INTO user_roles (user_id, role_id, assigned_by)
      VALUES (?, ?, ?)
    `).run(id, roleId, req.user.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(400).json({ error: err.message });
  }

  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'User Created',
    module: 'User Management',
    details: { target_username: username, role: role.name, status },
  });

  res.status(201).json({ ok: true, user_id: id });
});

router.put('/:id', requireAuth, requirePerm('users.edit'), (req, res) => {
  const userId = req.params.id;
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  if (target.is_initial_super_admin === 1 && !req.user.is_initial_super_admin && userId !== req.user.id) {
    return res.status(403).json({ error: 'Only the initial Super Admin can modify this account.' });
  }

  const b = req.body || {};
  const fullName = String(b.full_name || '').trim();
  const email = String(b.email || '').trim();
  const phone = String(b.phone || '').trim();
  const status = b.status === 'inactive' ? 'inactive' : 'active';
  const roleId = String(b.role_id || '').trim();

  if (!fullName) return res.status(400).json({ error: 'Full name is required.' });
  if (target.is_initial_super_admin === 1 && status === 'inactive') {
    return res.status(400).json({ error: 'Initial Super Admin cannot be deactivated.' });
  }
  if (userId === req.user.id && status === 'inactive') {
    return res.status(400).json({ error: 'You cannot deactivate your own account.' });
  }

  let nextIsSa = target.is_super_admin;
  if (roleId) {
    const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(roleId);
    if (!role) return res.status(400).json({ error: 'Selected role not found.' });
    if (target.is_initial_super_admin === 1 && role.is_super_admin !== 1) {
      return res.status(400).json({ error: 'Initial Super Admin role cannot be changed.' });
    }
    if (role.is_super_admin === 1 && !req.access.is_super_admin) {
      return res.status(403).json({ error: 'Only Super Admin can assign the Super Admin role.' });
    }
    if (userId === req.user.id && !req.access.is_super_admin) {
      return res.status(403).json({ error: 'Users cannot change their own role.' });
    }
    nextIsSa = role.is_super_admin ? 1 : 0;

    db.prepare('DELETE FROM user_roles WHERE user_id = ?').run(userId);
    db.prepare('INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(userId, roleId, req.user.id);
  }

  db.prepare(`
    UPDATE users
    SET full_name = ?, email = ?, phone = ?, status = ?, is_super_admin = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(fullName, email, phone, status, nextIsSa, userId);

  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'User Updated',
    module: 'User Management',
    details: { target_username: target.username, status },
  });

  res.json({ ok: true });
});

router.patch('/:id/status', requireAuth, requirePerm('users.edit'), (req, res) => {
  const userId = req.params.id;
  const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!target) return res.status(404).json({ error: 'User not found.' });
  if (target.is_initial_super_admin === 1 && status === 'inactive') {
    return res.status(400).json({ error: 'Initial Super Admin cannot be deactivated.' });
  }
  if (userId === req.user.id && status === 'inactive') {
    return res.status(400).json({ error: 'You cannot deactivate your own account.' });
  }

  db.prepare(`UPDATE users SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, userId);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: status === 'active' ? 'User Activated' : 'User Deactivated',
    module: 'User Management',
    details: { target_username: target.username },
  });
  res.json({ ok: true });
});

router.post('/:id/reset-password', requireAuth, requirePerm('users.edit'), (req, res) => {
  const userId = req.params.id;
  const newPassword = String(req.body?.password || '');
  if (newPassword.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!target) return res.status(404).json({ error: 'User not found.' });
  if (target.is_initial_super_admin === 1 && userId !== req.user.id && !req.user.is_initial_super_admin) {
    return res.status(403).json({ error: 'Protected Super Admin password cannot be reset by another user.' });
  }

  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(hashPassword(newPassword), userId);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Password Reset',
    module: 'User Management',
    details: { target_username: target.username },
  });
  res.json({ ok: true });
});

router.delete('/:id', requireAuth, requirePerm('users.delete'), (req, res) => {
  const userId = req.params.id;
  if (userId === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });

  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!target) return res.status(404).json({ error: 'User not found.' });
  if (target.is_initial_super_admin === 1) {
    return res.status(400).json({ error: 'Initial Super Admin account cannot be deleted.' });
  }
  if (target.is_super_admin === 1 && !req.access.is_super_admin) {
    return res.status(403).json({ error: 'Only Super Admin can delete a Super Admin account.' });
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'User Deleted',
    module: 'User Management',
    details: { target_username: target.username },
  });
  res.json({ ok: true });
});

export default router;

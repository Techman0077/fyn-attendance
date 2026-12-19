import { Router } from 'express';
import { db } from '../db/connection.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { logActivity } from '../utils/audit.js';
import { uid } from '../utils/crypto.js';

const router = Router();

const mapRole = (r) => ({
  id: r.id,
  name: r.name,
  slug: r.slug,
  description: r.description || '',
  is_system: Boolean(r.is_system),
  is_super_admin: Boolean(r.is_super_admin),
});

router.get(
  '/',
  requireAuth,
  requireAnyPerm(['roles.view', 'users.view', 'settings.access', 'superadmin.access']),
  (req, res) => {
    const roles = db.prepare('SELECT * FROM roles ORDER BY is_super_admin DESC, name ASC').all().map(mapRole);
    const permissions = db.prepare('SELECT * FROM permissions ORDER BY sort_order ASC').all();
    const rolePermissions = db.prepare('SELECT role_id, permission_id FROM role_permissions').all();
    res.json({ roles, permissions, rolePermissions });
  }
);

router.post('/', requireAuth, requirePerm('roles.manage'), (req, res) => {
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();
  if (!name) return res.status(400).json({ error: 'Role name is required.' });

  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!slug) return res.status(400).json({ error: 'Invalid role name.' });

  const dup = db.prepare('SELECT id FROM roles WHERE slug = ? OR lower(name) = lower(?)').get(slug, name);
  if (dup) return res.status(409).json({ error: 'A role with this name already exists.' });

  const id = uid();
  db.prepare(`
    INSERT INTO roles (id, name, slug, description, is_system, is_super_admin)
    VALUES (?, ?, ?, ?, 0, 0)
  `).run(id, name, slug, description);

  const created = db.prepare('SELECT * FROM roles WHERE id = ?').get(id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Role Created',
    module: 'Roles & Permissions',
    details: { role: name },
  });
  res.status(201).json({ role: mapRole(created) });
});

router.put('/:id', requireAuth, requirePerm('roles.manage'), (req, res) => {
  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(req.params.id);
  if (!role) return res.status(404).json({ error: 'Role not found.' });
  if (role.is_super_admin === 1) return res.status(403).json({ error: 'Super Admin role cannot be modified.' });

  const name = String(req.body?.name || role.name).trim();
  const description = String(req.body?.description ?? role.description).trim();
  if (!name) return res.status(400).json({ error: 'Role name is required.' });

  db.prepare(`UPDATE roles SET name = ?, description = ?, updated_at = datetime('now') WHERE id = ?`).run(name, description, role.id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Role Updated',
    module: 'Roles & Permissions',
    details: { roleId: role.id, name },
  });
  res.json({ ok: true });
});

router.delete('/:id', requireAuth, requirePerm('roles.manage'), (req, res) => {
  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(req.params.id);
  if (!role) return res.status(404).json({ error: 'Role not found.' });
  if (role.is_system === 1 || role.is_super_admin === 1) {
    return res.status(403).json({ error: 'Default system and Super Admin roles cannot be deleted.' });
  }

  const assigned = db.prepare('SELECT COUNT(*) AS c FROM user_roles WHERE role_id = ?').get(role.id).c;
  if (assigned > 0) {
    return res.status(400).json({ error: 'Cannot delete a role while users are still assigned to it.' });
  }

  db.prepare('DELETE FROM roles WHERE id = ?').run(role.id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Role Deleted',
    module: 'Roles & Permissions',
    details: { role: role.name },
  });
  res.json({ ok: true });
});

router.put('/:id/permissions', requireAuth, requirePerm('roles.manage'), (req, res) => {
  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(req.params.id);
  if (!role) return res.status(404).json({ error: 'Role not found.' });
  if (role.is_super_admin === 1) {
    return res.status(403).json({ error: 'Super Admin permissions cannot be removed or modified.' });
  }

  const callerRoleId = req.access.role?.id;
  if (callerRoleId && callerRoleId === role.id && !req.access.is_super_admin) {
    return res.status(403).json({ error: 'You cannot modify permissions of your own assigned role.' });
  }

  const permissionIds = Array.isArray(req.body?.permissionIds) ? req.body.permissionIds : [];

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(role.id);
    const ins = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
    for (const pid of permissionIds) ins.run(role.id, pid);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(400).json({ error: err.message });
  }

  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'Permissions Updated',
    module: 'Roles & Permissions',
    details: { role: role.name, permission_count: permissionIds.length },
  });

  res.json({ ok: true });
});

export default router;

import { Router } from 'express';
import { col, escapeRegex, nowSqlDateTime } from '../db/connection.js';
import { requireAnyPerm, requireAuth, requirePerm, requireSuperAdmin, invalidateRbacCache } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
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
  asyncHandler(async (req, res) => {
    const isSa = Boolean(req.access?.is_super_admin);
    const [roleDocs, permissions, rolePermissions] = await Promise.all([
      col('roles').find({}, { projection: { _id: 0 } }).sort({ is_super_admin: -1, name: 1 }).toArray(),
      col('permissions').find({}, { projection: { _id: 0 } }).sort({ sort_order: 1 }).toArray(),
      col('role_permissions').find({}, { projection: { _id: 0, role_id: 1, permission_id: 1 } }).toArray(),
    ]);
    // Non-Super-Admin users (Admins) must never see Super Admin or Admin roles
    const visibleRoles = isSa
      ? roleDocs
      : roleDocs.filter((r) => !r.is_super_admin && r.slug !== 'super_admin' && r.slug !== 'admin');
    res.json({
      roles: visibleRoles.map(mapRole),
      permissions: isSa ? permissions : [],
      rolePermissions: isSa ? rolePermissions : [],
    });
  })
);

router.post(
  '/',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim();
    if (!name) return res.status(400).json({ error: 'Role name is required.' });

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!slug) return res.status(400).json({ error: 'Invalid role name.' });

    const dup = await col('roles').findOne(
      { $or: [{ slug }, { name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' } }] },
      { projection: { _id: 0, id: 1 } }
    );
    if (dup) return res.status(409).json({ error: 'A role with this name already exists.' });

    const id = uid();
    const now = nowSqlDateTime();
    const doc = {
      id,
      name,
      slug,
      description,
      is_system: 0,
      is_super_admin: 0,
      created_at: now,
      updated_at: now,
    };
    await col('roles').insertOne(doc);
    invalidateRbacCache();

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Role Created',
      module: 'Roles & Permissions',
      details: { role: name },
    });
    res.status(201).json({ role: mapRole(doc) });
  })
);

router.put(
  '/:id',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const role = await col('roles').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    if (!role) return res.status(404).json({ error: 'Role not found.' });
    if (role.is_super_admin === 1 || role.is_super_admin === true) {
      return res.status(403).json({ error: 'Super Admin role cannot be modified.' });
    }

    const name = String(req.body?.name || role.name).trim();
    const description = String(req.body?.description ?? role.description).trim();
    if (!name) return res.status(400).json({ error: 'Role name is required.' });

    await col('roles').updateOne(
      { id: role.id },
      { $set: { name, description, updated_at: nowSqlDateTime() } }
    );
    invalidateRbacCache();
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Role Updated',
      module: 'Roles & Permissions',
      details: { roleId: role.id, name },
    });
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const role = await col('roles').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    if (!role) return res.status(404).json({ error: 'Role not found.' });
    if (role.is_system === 1 || role.is_system === true || role.is_super_admin === 1 || role.is_super_admin === true) {
      return res.status(403).json({ error: 'Default system and Super Admin roles cannot be deleted.' });
    }

    const assigned = await col('user_roles').countDocuments({ role_id: role.id });
    if (assigned > 0) {
      return res.status(400).json({ error: 'Cannot delete a role while users are still assigned to it.' });
    }

    await col('roles').deleteOne({ id: role.id });
    await col('role_permissions').deleteMany({ role_id: role.id });
    invalidateRbacCache();
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Role Deleted',
      module: 'Roles & Permissions',
      details: { role: role.name },
    });
    res.json({ ok: true });
  })
);

router.put(
  '/:id/permissions',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const role = await col('roles').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    if (!role) return res.status(404).json({ error: 'Role not found.' });
    if (role.is_super_admin === 1 || role.is_super_admin === true) {
      return res.status(403).json({ error: 'Super Admin permissions cannot be removed or modified.' });
    }

    const callerRoleId = req.access.role?.id;
    if (callerRoleId && callerRoleId === role.id && !req.access.is_super_admin) {
      return res.status(403).json({ error: 'You cannot modify permissions of your own assigned role.' });
    }

    const permissionIds = Array.isArray(req.body?.permissionIds) ? [...new Set(req.body.permissionIds)] : [];

    await col('role_permissions').deleteMany({ role_id: role.id });
    if (permissionIds.length) {
      await col('role_permissions').insertMany(
        permissionIds.map((pid) => ({ role_id: role.id, permission_id: pid }))
      );
    }
    invalidateRbacCache();

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Permissions Updated',
      module: 'Roles & Permissions',
      details: { role: role.name, permission_count: permissionIds.length },
    });

    res.json({ ok: true });
  })
);

export default router;

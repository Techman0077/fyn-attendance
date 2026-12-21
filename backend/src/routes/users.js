import { Router } from 'express';
import { col, escapeRegex, nowSqlDateTime } from '../db/connection.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { hashPassword, uid } from '../utils/crypto.js';

const router = Router();

async function listUsersWithRoles() {
  const [users, userRoles, roles, allocations, empCount] = await Promise.all([
    col('users').find({}, { projection: { _id: 0, password_hash: 0 } }).sort({ created_at: -1 }).toArray(),
    col('user_roles').find({}, { projection: { _id: 0 } }).toArray(),
    col('roles').find({}, { projection: { _id: 0 } }).toArray(),
    col('user_employee_allocations').find({}, { projection: { _id: 0, user_id: 1 } }).toArray(),
    col('employees').countDocuments(),
  ]);

  const roleById = new Map(roles.map((r) => [r.id, r]));
  const roleByUserId = new Map();
  for (const ur of userRoles) {
    if (!roleByUserId.has(ur.user_id)) {
      const r = roleById.get(ur.role_id);
      if (r) roleByUserId.set(ur.user_id, r);
    }
  }

  const allocCountByUser = new Map();
  for (const a of allocations) {
    allocCountByUser.set(a.user_id, (allocCountByUser.get(a.user_id) || 0) + 1);
  }

  return users.map((u) => {
    const role = roleByUserId.get(u.id);
    const isSa = Boolean(u.is_super_admin || role?.is_super_admin);
    return {
      id: u.id,
      username: u.username,
      full_name: u.full_name,
      email: u.email || '',
      phone: u.phone || '',
      assigned_site: u.assigned_site || '',
      allocated_count: isSa ? empCount : (allocCountByUser.get(u.id) || 0),
      status: u.status,
      is_super_admin: Boolean(u.is_super_admin),
      is_initial_super_admin: Boolean(u.is_initial_super_admin),
      created_at: u.created_at,
      user_roles: role
        ? [
            {
              role_id: role.id,
              roles: {
                id: role.id,
                name: role.name,
                slug: role.slug,
                is_super_admin: Boolean(role.is_super_admin),
              },
            },
          ]
        : [],
    };
  });
}

async function allocateEmployeesBySite({ userId, site, actorId, replaceExisting = true }) {
  const cleanSite = String(site || '').trim();
  if (!cleanSite) return 0;

  const matchedEmps = await col('employees')
    .find(
      { site: { $regex: `^${escapeRegex(cleanSite)}$`, $options: 'i' } },
      { projection: { _id: 0, id: 1 } }
    )
    .toArray();
  const matchedIds = matchedEmps.map((e) => e.id);
  const allocCol = col('user_employee_allocations');

  if (replaceExisting) {
    await allocCol.deleteMany({ user_id: userId });
  }
  if (!matchedIds.length) return 0;

  const now = nowSqlDateTime();
  await allocCol.bulkWrite(
    matchedIds.map((empId) => ({
      updateOne: {
        filter: { user_id: userId, employee_id: empId },
        update: {
          $setOnInsert: {
            id: uid(),
            user_id: userId,
            employee_id: empId,
            allocated_by: actorId,
            created_at: now,
          },
        },
        upsert: true,
      },
    }))
  );

  return allocCol.countDocuments({ user_id: userId });
}

router.get(
  '/',
  requireAuth,
  requirePerm('users.view'),
  asyncHandler(async (req, res) => {
    res.json({ users: await listUsersWithRoles() });
  })
);

router.post(
  '/',
  requireAuth,
  requirePerm('users.create'),
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    const username = String(b.username || '').trim().toLowerCase();
    const fullName = String(b.full_name || '').trim();
    const password = String(b.password || '');
    const email = String(b.email || '').trim();
    const phone = String(b.phone || '').trim();
    const assignedSite = String(b.assigned_site || '').trim();
    const roleId = String(b.role_id || '').trim();
    const autoAllocateSite = Boolean(b.auto_allocate_site) && Boolean(assignedSite);
    const status = b.status === 'inactive' ? 'inactive' : 'active';

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return res.status(400).json({ error: 'Username must be 3-32 characters (a-z, 0-9, ., _, -).' });
    }
    if (!fullName) return res.status(400).json({ error: 'Full name is required.' });
    if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    if (!roleId) return res.status(400).json({ error: 'Role is required.' });

    const role = await col('roles').findOne({ id: roleId }, { projection: { _id: 0 } });
    if (!role) return res.status(400).json({ error: 'Selected role not found.' });

    if ((role.is_super_admin === 1 || role.is_super_admin === true) && !req.access.is_super_admin) {
      return res.status(403).json({ error: 'Normal Admin users cannot create another Super Admin.' });
    }

    const dup = await col('users').findOne(
      { username: { $regex: `^${escapeRegex(username)}$`, $options: 'i' } },
      { projection: { _id: 0, id: 1 } }
    );
    if (dup) return res.status(409).json({ error: 'Username already exists.' });

    const id = uid();
    const now = nowSqlDateTime();
    const pwHash = hashPassword(password);

    await col('users').insertOne({
      id,
      username,
      password_hash: pwHash,
      full_name: fullName,
      email,
      phone,
      assigned_site: assignedSite,
      status,
      is_super_admin: role.is_super_admin ? 1 : 0,
      is_initial_super_admin: 0,
      created_by: req.user.id,
      created_at: now,
      updated_at: now,
    });
    await col('user_roles').insertOne({
      user_id: id,
      role_id: roleId,
      assigned_at: now,
      assigned_by: req.user.id,
    });

    let allocatedCount = 0;
    if (autoAllocateSite) {
      allocatedCount = await allocateEmployeesBySite({
        userId: id,
        site: assignedSite,
        actorId: req.user.id,
        replaceExisting: true,
      });
    }

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'User Created',
      module: 'User Management',
      details: { target_username: username, role: role.name, status, assigned_site: assignedSite, allocated_count: allocatedCount },
    });

    res.status(201).json({ ok: true, user_id: id, allocated_count: allocatedCount });
  })
);

router.put(
  '/:id',
  requireAuth,
  requirePerm('users.edit'),
  asyncHandler(async (req, res) => {
    const userId = req.params.id;
    const target = await col('users').findOne({ id: userId }, { projection: { _id: 0 } });
    if (!target) return res.status(404).json({ error: 'User not found.' });

    if (
      (target.is_initial_super_admin === 1 || target.is_initial_super_admin === true) &&
      !req.user.is_initial_super_admin &&
      userId !== req.user.id
    ) {
      return res.status(403).json({ error: 'Only the initial Super Admin can modify this account.' });
    }

    const b = req.body || {};
    const fullName = String(b.full_name || '').trim();
    const email = String(b.email || '').trim();
    const phone = String(b.phone || '').trim();
    const assignedSite = b.assigned_site !== undefined ? String(b.assigned_site || '').trim() : (target.assigned_site || '');
    const siteChanged = assignedSite.toLowerCase() !== String(target.assigned_site || '').trim().toLowerCase();
    const autoAllocateSite = Boolean(assignedSite) && (b.auto_allocate_site === true || (siteChanged && b.auto_allocate_site !== false));
    const status = b.status === 'inactive' ? 'inactive' : 'active';
    const roleId = String(b.role_id || '').trim();

    if (!fullName) return res.status(400).json({ error: 'Full name is required.' });
    if ((target.is_initial_super_admin === 1 || target.is_initial_super_admin === true) && status === 'inactive') {
      return res.status(400).json({ error: 'Initial Super Admin cannot be deactivated.' });
    }
    if (userId === req.user.id && status === 'inactive') {
      return res.status(400).json({ error: 'You cannot deactivate your own account.' });
    }

    const now = nowSqlDateTime();
    let nextIsSa = target.is_super_admin ? 1 : 0;
    if (roleId) {
      const role = await col('roles').findOne({ id: roleId }, { projection: { _id: 0 } });
      if (!role) return res.status(400).json({ error: 'Selected role not found.' });
      const roleIsSa = role.is_super_admin === 1 || role.is_super_admin === true;
      if ((target.is_initial_super_admin === 1 || target.is_initial_super_admin === true) && !roleIsSa) {
        return res.status(400).json({ error: 'Initial Super Admin role cannot be changed.' });
      }
      if (roleIsSa && !req.access.is_super_admin) {
        return res.status(403).json({ error: 'Only Super Admin can assign the Super Admin role.' });
      }
      if (userId === req.user.id && !req.access.is_super_admin) {
        return res.status(403).json({ error: 'Users cannot change their own role.' });
      }
      nextIsSa = roleIsSa ? 1 : 0;

      await col('user_roles').deleteMany({ user_id: userId });
      await col('user_roles').insertOne({
        user_id: userId,
        role_id: roleId,
        assigned_at: now,
        assigned_by: req.user.id,
      });
    }

    await col('users').updateOne(
      { id: userId },
      {
        $set: {
          full_name: fullName,
          email,
          phone,
          assigned_site: assignedSite,
          status,
          is_super_admin: nextIsSa,
          updated_at: now,
        },
      }
    );

    let allocatedCount;
    if (autoAllocateSite) {
      allocatedCount = await allocateEmployeesBySite({
        userId,
        site: assignedSite,
        actorId: req.user.id,
        replaceExisting: true,
      });
    } else {
      allocatedCount = await col('user_employee_allocations').countDocuments({ user_id: userId });
    }

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'User Updated',
      module: 'User Management',
      details: { target_username: target.username, status, assigned_site: assignedSite, allocated_count: allocatedCount },
    });

    res.json({ ok: true, allocated_count: allocatedCount });
  })
);

router.patch(
  '/:id/status',
  requireAuth,
  requirePerm('users.edit'),
  asyncHandler(async (req, res) => {
    const userId = req.params.id;
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
    const target = await col('users').findOne({ id: userId }, { projection: { _id: 0 } });
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if ((target.is_initial_super_admin === 1 || target.is_initial_super_admin === true) && status === 'inactive') {
      return res.status(400).json({ error: 'Initial Super Admin cannot be deactivated.' });
    }
    if (userId === req.user.id && status === 'inactive') {
      return res.status(400).json({ error: 'You cannot deactivate your own account.' });
    }

    await col('users').updateOne(
      { id: userId },
      { $set: { status, updated_at: nowSqlDateTime() } }
    );
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: status === 'active' ? 'User Activated' : 'User Deactivated',
      module: 'User Management',
      details: { target_username: target.username },
    });
    res.json({ ok: true });
  })
);

router.post(
  '/:id/reset-password',
  requireAuth,
  requirePerm('users.edit'),
  asyncHandler(async (req, res) => {
    const userId = req.params.id;
    const newPassword = String(req.body?.password || '');
    if (newPassword.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

    const target = await col('users').findOne({ id: userId }, { projection: { _id: 0 } });
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (
      (target.is_initial_super_admin === 1 || target.is_initial_super_admin === true) &&
      userId !== req.user.id &&
      !req.user.is_initial_super_admin
    ) {
      return res.status(403).json({ error: 'Protected Super Admin password cannot be reset by another user.' });
    }

    await col('users').updateOne(
      { id: userId },
      { $set: { password_hash: hashPassword(newPassword), updated_at: nowSqlDateTime() } }
    );
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Password Reset',
      module: 'User Management',
      details: { target_username: target.username },
    });
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireAuth,
  requirePerm('users.delete'),
  asyncHandler(async (req, res) => {
    const userId = req.params.id;
    if (userId === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });

    const target = await col('users').findOne({ id: userId }, { projection: { _id: 0 } });
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.is_initial_super_admin === 1 || target.is_initial_super_admin === true) {
      return res.status(400).json({ error: 'Initial Super Admin account cannot be deleted.' });
    }
    if ((target.is_super_admin === 1 || target.is_super_admin === true) && !req.access.is_super_admin) {
      return res.status(403).json({ error: 'Only Super Admin can delete a Super Admin account.' });
    }

    await col('users').deleteOne({ id: userId });
    await col('user_roles').deleteMany({ user_id: userId });
    await col('user_employee_allocations').deleteMany({ user_id: userId });
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'User Deleted',
      module: 'User Management',
      details: { target_username: target.username },
    });
    res.json({ ok: true });
  })
);

export default router;

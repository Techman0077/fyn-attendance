import { Router } from 'express';
import { col, escapeRegex, nowSqlDateTime } from '../db/connection.js';
import {
  getAllocatedEmployeeIds,
  requireAnyPerm,
  requireAuth,
  requirePerm,
  requireSuperAdmin,
} from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { hashPasswordAsync, uid } from '../utils/crypto.js';

const router = Router();

const isRoleSuperAdmin = (role) => Boolean(role && (role.is_super_admin === 1 || role.is_super_admin === true || role.slug === 'super_admin'));
const isRoleAdmin = (role) => Boolean(role && !isRoleSuperAdmin(role) && role.slug === 'admin');
const isUserSuperAdminDoc = (u, role) => Boolean(u?.is_super_admin === 1 || u?.is_super_admin === true || isRoleSuperAdmin(role));
const isUserOwnedByAdmin = (target, adminId) =>
  target.owner_admin_id === adminId || (!target.owner_admin_id && target.created_by === adminId);

async function getUserRoleMap() {
  const [userRoles, roles] = await Promise.all([
    col('user_roles').find({}, { projection: { _id: 0 } }).toArray(),
    col('roles').find({}, { projection: { _id: 0 } }).toArray(),
  ]);
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const roleByUserId = new Map();
  for (const ur of userRoles) {
    if (!roleByUserId.has(ur.user_id)) {
      const r = roleById.get(ur.role_id);
      if (r) roleByUserId.set(ur.user_id, r);
    }
  }
  return { roleById, roleByUserId, roles };
}

async function listUsersWithRoles({ callerIsSuperAdmin, callerId }) {
  const [users, { roleByUserId }, allocations, employees] = await Promise.all([
    col('users').find({}, { projection: { _id: 0, password_hash: 0 } }).sort({ created_at: -1 }).toArray(),
    getUserRoleMap(),
    col('user_employee_allocations').find({}, { projection: { _id: 0, user_id: 1, employee_id: 1 } }).toArray(),
    col('employees').find({ employment_status: { $ne: 'resigned' } }, { projection: { _id: 0, id: 1, code: 1, owner_admin_id: 1 } }).toArray(),
  ]);

  const userById = new Map(users.map((u) => [u.id, u]));
  const empById = new Map(employees.map((e) => [e.id, e]));

  const allocSetByUser = new Map();
  for (const a of allocations) {
    if (!allocSetByUser.has(a.user_id)) allocSetByUser.set(a.user_id, new Set());
    allocSetByUser.get(a.user_id).add(a.employee_id);
  }
  for (const e of employees) {
    if (e.owner_admin_id) {
      if (!allocSetByUser.has(e.owner_admin_id)) allocSetByUser.set(e.owner_admin_id, new Set());
      allocSetByUser.get(e.owner_admin_id).add(e.id);
    }
  }

  const activeEmpCount = employees.length;

  return users
    .filter((u) => {
      if (callerIsSuperAdmin) return true;
      const role = roleByUserId.get(u.id);
      // STRICT VISIBILITY RULE: Admins NEVER see Super Admin or other Admins, only their own assigned Users
      if (isUserSuperAdminDoc(u, role)) return false;
      if (isRoleAdmin(role)) return false;
      return isUserOwnedByAdmin(u, callerId);
    })
    .map((u) => {
      const role = roleByUserId.get(u.id);
      const isSa = isUserSuperAdminDoc(u, role);
      const isAdmin = isRoleAdmin(role);
      const ownerDoc = u.owner_admin_id ? userById.get(u.owner_admin_id) : null;
      const ownerRole = ownerDoc ? roleByUserId.get(ownerDoc.id) : null;
      const safeOwnerName = ownerDoc && !isUserSuperAdminDoc(ownerDoc, ownerRole) ? ownerDoc.full_name : '';
      const linkedEmp = u.employee_id ? empById.get(u.employee_id) : null;
      const allocCount = isSa ? activeEmpCount : (allocSetByUser.get(u.id)?.size || 0);

      return {
        id: u.id,
        username: u.username,
        full_name: u.full_name,
        email: u.email || '',
        phone: u.phone || '',
        assigned_site: u.assigned_site || '',
        employee_id: u.employee_id || '',
        employee_code: u.employee_code || linkedEmp?.code || '',
        owner_admin_id: u.owner_admin_id || '',
        owner_admin_name: safeOwnerName,
        allocated_count: allocCount,
        status: u.status,
        is_super_admin: isSa,
        is_admin: isAdmin,
        hierarchy_level: isSa ? 'super_admin' : (isAdmin ? 'admin' : 'user'),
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
      { site: { $regex: `^${escapeRegex(cleanSite)}$`, $options: 'i' }, employment_status: { $ne: 'resigned' } },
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

async function assertCanManageTarget(req, target) {
  const { roleByUserId } = await getUserRoleMap();
  const targetRole = roleByUserId.get(target.id) || null;
  if (req.access.is_super_admin) {
    return { ok: true, targetRole };
  }
  // Normal Admin check
  if (!req.access.is_admin) {
    return { ok: false, status: 403, error: 'Permission denied: only Super Admin or Admin can manage user accounts.' };
  }
  if (isUserSuperAdminDoc(target, targetRole)) {
    return { ok: false, status: 403, error: 'Access denied: cannot access or modify Super Admin account.' };
  }
  if (isRoleAdmin(targetRole)) {
    return { ok: false, status: 403, error: 'Access denied: Admins cannot manage other Admin accounts.' };
  }
  if (!isUserOwnedByAdmin(target, req.user.id)) {
    return { ok: false, status: 403, error: 'Access denied: you can only manage users assigned to your account.' };
  }
  return { ok: true, targetRole };
}

// Role-scoped hierarchy summary counts for Dashboard
router.get(
  '/summary',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isSa = Boolean(req.access?.is_super_admin);
    const isAdmin = Boolean(req.access?.is_admin);

    if (isSa) {
      const [users, { roleByUserId }, totalEmployees] = await Promise.all([
        col('users').find({}, { projection: { _id: 0, id: 1, status: 1, is_super_admin: 1 } }).toArray(),
        getUserRoleMap(),
        col('employees').countDocuments({ employment_status: { $ne: 'resigned' } }),
      ]);
      let totalAdmins = 0;
      let totalUsers = 0;
      for (const u of users) {
        const r = roleByUserId.get(u.id);
        if (isUserSuperAdminDoc(u, r)) continue;
        if (isRoleAdmin(r)) totalAdmins += 1;
        else totalUsers += 1;
      }
      return res.json({
        hierarchy_level: 'super_admin',
        total_admins: totalAdmins,
        total_users: totalUsers,
        total_employees: totalEmployees,
      });
    }

    if (isAdmin) {
      const [users, { roleByUserId }, empIds] = await Promise.all([
        col('users').find({}, { projection: { _id: 0, id: 1, owner_admin_id: 1, created_by: 1, is_super_admin: 1 } }).toArray(),
        getUserRoleMap(),
        getAllocatedEmployeeIds(req.user.id, req.user),
      ]);
      const assignedUsers = users.filter((u) => {
        const r = roleByUserId.get(u.id);
        if (isUserSuperAdminDoc(u, r) || isRoleAdmin(r)) return false;
        return isUserOwnedByAdmin(u, req.user.id);
      }).length;
      return res.json({
        hierarchy_level: 'admin',
        total_assigned_employees: empIds.size,
        total_assigned_users: assignedUsers,
      });
    }

    res.json({
      hierarchy_level: 'user',
      owner_admin_name: req.user.owner_admin_name || '',
      employee_code: req.user.employee_code || '',
    });
  })
);

// Super Admin ONLY: list active Admins (for assigning employees & users)
router.get(
  '/admins',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const [users, { roleByUserId }] = await Promise.all([
      col('users').find({}, { projection: { _id: 0, password_hash: 0 } }).sort({ full_name: 1 }).toArray(),
      getUserRoleMap(),
    ]);
    const admins = users
      .filter((u) => {
        const r = roleByUserId.get(u.id);
        return isRoleAdmin(r) && !isUserSuperAdminDoc(u, r);
      })
      .map((u) => ({
        id: u.id,
        username: u.username,
        full_name: u.full_name,
        assigned_site: u.assigned_site || '',
        status: u.status,
      }));
    res.json({ admins });
  })
);

// List users scoped by hierarchy:
// Super Admin -> all Admins & Users; Admin -> ONLY their assigned Users (never Super Admin!)
router.get(
  '/',
  requireAuth,
  requirePerm('users.view'),
  asyncHandler(async (req, res) => {
    if (!req.access.is_super_admin && !req.access.is_admin) {
      return res.status(403).json({ error: 'Access denied: only Super Admin or Admin can view user accounts.' });
    }
    const users = await listUsersWithRoles({
      callerIsSuperAdmin: Boolean(req.access.is_super_admin),
      callerId: req.user.id,
    });
    res.json({ users });
  })
);

router.post(
  '/',
  requireAuth,
  requirePerm('users.create'),
  asyncHandler(async (req, res) => {
    const callerIsSa = Boolean(req.access.is_super_admin);
    const callerIsAdmin = Boolean(req.access.is_admin);
    if (!callerIsSa && !callerIsAdmin) {
      return res.status(403).json({ error: 'Access denied: only Super Admin or Admin can create accounts.' });
    }

    const b = req.body || {};
    const username = String(b.username || '').trim().toLowerCase();
    const fullName = String(b.full_name || '').trim();
    const password = String(b.password || '');
    const email = String(b.email || '').trim();
    const phone = String(b.phone || '').trim();
    const assignedSite = String(b.assigned_site || '').trim();
    const roleId = String(b.role_id || '').trim();
    const requestedEmployeeId = String(b.employee_id || '').trim();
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

    // Strict privilege escalation prevention
    if (isRoleSuperAdmin(role) && !callerIsSa) {
      return res.status(403).json({ error: 'Access denied: Admins cannot create a Super Admin account.' });
    }
    if (isRoleAdmin(role) && !callerIsSa) {
      return res.status(403).json({ error: 'Access denied: only Super Admin can create Admin accounts.' });
    }

    const dup = await col('users').findOne(
      { username: { $regex: `^${escapeRegex(username)}$`, $options: 'i' } },
      { projection: { _id: 0, id: 1 } }
    );
    if (dup) return res.status(409).json({ error: 'Username already exists.' });

    // Determine Admin ownership
    let ownerAdminId = '';
    if (callerIsAdmin) {
      ownerAdminId = req.user.id;
    } else if (!isRoleSuperAdmin(role) && !isRoleAdmin(role)) {
      const requestedOwner = String(b.owner_admin_id || '').trim();
      if (requestedOwner) {
        const ownerUser = await col('users').findOne({ id: requestedOwner }, { projection: { _id: 0, id: 1, is_super_admin: 1 } });
        if (!ownerUser || ownerUser.is_super_admin) {
          return res.status(400).json({ error: 'Selected Assigned Admin is invalid.' });
        }
        ownerAdminId = ownerUser.id;
      }
    }

    // Optional employee link (prevents duplicate login accounts per employee)
    let linkedEmployee = null;
    if (requestedEmployeeId) {
      linkedEmployee = await col('employees').findOne(
        { id: requestedEmployeeId, employment_status: { $ne: 'resigned' } },
        { projection: { _id: 0, id: 1, code: 1, name: 1, site: 1, owner_admin_id: 1 } }
      );
      if (!linkedEmployee) {
        return res.status(400).json({ error: 'Selected employee not found.' });
      }
      if (callerIsAdmin) {
        const adminEmps = await getAllocatedEmployeeIds(req.user.id, req.user);
        if (!adminEmps.has(linkedEmployee.id)) {
          return res.status(403).json({ error: 'Access denied: you can only create login accounts for your assigned employees.' });
        }
      }
      const existingLogin = await col('users').findOne(
        { employee_id: linkedEmployee.id },
        { projection: { _id: 0, id: 1, username: 1 } }
      );
      if (existingLogin) {
        return res.status(409).json({
          error: `This employee (${linkedEmployee.code}) already has a login account (${existingLogin.username}).`,
        });
      }
      if (!ownerAdminId && linkedEmployee.owner_admin_id) {
        ownerAdminId = linkedEmployee.owner_admin_id;
      }
    }

    const id = uid();
    const now = nowSqlDateTime();
    const pwHash = await hashPasswordAsync(password);
    const effectiveSite = assignedSite || linkedEmployee?.site || '';

    await col('users').insertOne({
      id,
      username,
      password_hash: pwHash,
      full_name: fullName,
      email,
      phone,
      assigned_site: effectiveSite,
      employee_id: linkedEmployee?.id || '',
      employee_code: linkedEmployee?.code || '',
      owner_admin_id: ownerAdminId,
      status,
      is_super_admin: isRoleSuperAdmin(role) ? 1 : 0,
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
    if (linkedEmployee) {
      await col('user_employee_allocations').updateOne(
        { user_id: id, employee_id: linkedEmployee.id },
        {
          $setOnInsert: {
            id: uid(),
            user_id: id,
            employee_id: linkedEmployee.id,
            allocated_by: req.user.id,
            created_at: now,
          },
        },
        { upsert: true }
      );
      allocatedCount = 1;
    } else if (autoAllocateSite && (callerIsSa || isRoleAdmin(role))) {
      allocatedCount = await allocateEmployeesBySite({
        userId: id,
        site: effectiveSite,
        actorId: req.user.id,
        replaceExisting: true,
      });
    }

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: isRoleAdmin(role) ? 'Admin Account Created' : 'User Created',
      module: 'User Management',
      details: {
        target_username: username,
        role: role.name,
        owner_admin_id: ownerAdminId || null,
        employee_code: linkedEmployee?.code || null,
        status,
      },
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

    const check = await assertCanManageTarget(req, target);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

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
    const autoAllocateSite =
      req.access.is_super_admin &&
      Boolean(assignedSite) &&
      (b.auto_allocate_site === true || (siteChanged && b.auto_allocate_site !== false));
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
    // Admins can edit only permitted profile fields (never change role or escalate privileges)
    if (roleId && req.access.is_super_admin) {
      const role = await col('roles').findOne({ id: roleId }, { projection: { _id: 0 } });
      if (!role) return res.status(400).json({ error: 'Selected role not found.' });
      const roleIsSa = isRoleSuperAdmin(role);
      if ((target.is_initial_super_admin === 1 || target.is_initial_super_admin === true) && !roleIsSa) {
        return res.status(400).json({ error: 'Initial Super Admin role cannot be changed.' });
      }
      nextIsSa = roleIsSa ? 1 : 0;

      await col('user_roles').deleteMany({ user_id: userId });
      await col('user_roles').insertOne({
        user_id: userId,
        role_id: roleId,
        assigned_at: now,
        assigned_by: req.user.id,
      });
    } else if (roleId && !req.access.is_super_admin) {
      const curRole = check.targetRole;
      if (curRole && curRole.id !== roleId) {
        return res.status(403).json({ error: 'Access denied: Admins cannot change user roles.' });
      }
    }

    const updateFields = {
      full_name: fullName,
      email,
      phone,
      assigned_site: assignedSite,
      status,
      is_super_admin: nextIsSa,
      updated_at: now,
    };

    if (req.access.is_super_admin && b.owner_admin_id !== undefined) {
      const nextOwner = String(b.owner_admin_id || '').trim();
      updateFields.owner_admin_id = nextOwner;
    }

    await col('users').updateOne({ id: userId }, { $set: updateFields });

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
      details: { target_username: target.username, status, assigned_site: assignedSite },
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

    const check = await assertCanManageTarget(req, target);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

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

// Super Admin: reset any Admin/User password; Admin: reset ONLY their assigned Users' passwords
router.post(
  '/:id/reset-password',
  requireAuth,
  requireAnyPerm(['users.edit']),
  asyncHandler(async (req, res) => {
    const userId = req.params.id;
    const newPassword = String(req.body?.password || '');
    if (newPassword.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

    const target = await col('users').findOne({ id: userId }, { projection: { _id: 0 } });
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const check = await assertCanManageTarget(req, target);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    if (
      (target.is_initial_super_admin === 1 || target.is_initial_super_admin === true) &&
      userId !== req.user.id &&
      !req.user.is_initial_super_admin
    ) {
      return res.status(403).json({ error: 'Protected Super Admin password cannot be reset by another user.' });
    }

    await col('users').updateOne(
      { id: userId },
      { $set: { password_hash: await hashPasswordAsync(newPassword), updated_at: nowSqlDateTime() } }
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
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const userId = req.params.id;
    if (userId === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });

    const target = await col('users').findOne({ id: userId }, { projection: { _id: 0 } });
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const check = await assertCanManageTarget(req, target);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    if (target.is_initial_super_admin === 1 || target.is_initial_super_admin === true) {
      return res.status(400).json({ error: 'Initial Super Admin account cannot be deleted.' });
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

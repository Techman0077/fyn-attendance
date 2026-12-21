import { Router } from 'express';
import { col, nowSqlDateTime } from '../db/connection.js';
import { requireAuth, requireSuperAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { uid } from '../utils/crypto.js';

const router = Router();

// Lightweight endpoint for any logged-in user to inspect their own scope (never exposes other employees)
router.get(
  '/my',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({
      is_super_admin: Boolean(req.access?.is_super_admin),
      assigned_site: req.user.assigned_site || '',
      allocated_count: req.access.is_super_admin
        ? await col('employees').countDocuments()
        : req.allocatedEmployeeIds.size,
    });
  })
);

// Super Admin: Get full allocation matrix (all employees, all users, all allocations, all sites)
router.get(
  '/',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const [allocations, users, userRoles, roles, employees] = await Promise.all([
      col('user_employee_allocations').find({}, { projection: { _id: 0 } }).toArray(),
      col('users').find({}, { projection: { _id: 0, password_hash: 0 } }).sort({ full_name: 1 }).toArray(),
      col('user_roles').find({}, { projection: { _id: 0 } }).toArray(),
      col('roles').find({}, { projection: { _id: 0 } }).toArray(),
      col('employees').find({}, { projection: { _id: 0, photo: 0 } }).sort({ code: 1, name: 1 }).toArray(),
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

    const sitesSet = new Set();
    for (const e of employees) {
      if (e.site && String(e.site).trim()) sitesSet.add(String(e.site).trim());
    }
    for (const u of users) {
      if (u.assigned_site && String(u.assigned_site).trim()) sitesSet.add(String(u.assigned_site).trim());
    }

    res.json({
      allocations,
      sites: [...sitesSet].sort((a, b) => a.localeCompare(b)),
      users: users.map((u) => {
        const role = roleByUserId.get(u.id);
        return {
          id: u.id,
          username: u.username,
          full_name: u.full_name,
          assigned_site: u.assigned_site || '',
          status: u.status,
          is_super_admin: Boolean(u.is_super_admin || role?.is_super_admin),
          role_name: role?.name || 'Unassigned',
          role_slug: role?.slug || '',
          allocated_count: allocCountByUser.get(u.id) || 0,
        };
      }),
      employees: employees.map((e) => ({
        id: e.id,
        code: e.code,
        name: e.name,
        designation: e.designation || '',
        site: e.site || '',
      })),
    });
  })
);

// Super Admin: Replace exact allocated employee list for a specific user
router.put(
  '/user/:userId',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const { userId } = req.params;
    const targetUser = await col('users').findOne(
      { id: userId },
      { projection: { _id: 0, id: 1, username: 1, full_name: 1 } }
    );
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    const requestedIds = Array.isArray(req.body?.employeeIds)
      ? [...new Set(req.body.employeeIds.map((id) => String(id || '').trim()).filter(Boolean))]
      : [];

    // Validate employee IDs exist
    const validEmps = requestedIds.length
      ? await col('employees')
          .find({ id: { $in: requestedIds } }, { projection: { _id: 0, id: 1 } })
          .toArray()
      : [];
    const validIds = validEmps.map((e) => e.id);

    const allocCol = col('user_employee_allocations');
    await allocCol.deleteMany({ user_id: userId });

    const now = nowSqlDateTime();
    if (validIds.length) {
      await allocCol.insertMany(
        validIds.map((empId) => ({
          id: uid(),
          user_id: userId,
          employee_id: empId,
          allocated_by: req.user.id,
          created_at: now,
        }))
      );
    }

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Employee Allocation Updated',
      module: 'Employee Allocation',
      details: { target_username: targetUser.username, allocated_count: validIds.length },
    });

    res.json({ ok: true, user_id: userId, allocated_count: validIds.length, employeeIds: validIds });
  })
);

// Super Admin: Assign or transfer selected employees to a user (optionally updating employee site)
router.post(
  '/assign',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const userId = String(req.body?.userId || '').trim();
    const transfer = Boolean(req.body?.transfer);
    const updateSite = Boolean(req.body?.updateSite);
    const newSite = String(req.body?.site || '').trim();
    const requestedIds = Array.isArray(req.body?.employeeIds)
      ? [...new Set(req.body.employeeIds.map((id) => String(id || '').trim()).filter(Boolean))]
      : [];

    if (!userId) return res.status(400).json({ error: 'Target user is required.' });
    if (!requestedIds.length) return res.status(400).json({ error: 'Select at least one employee.' });

    const targetUser = await col('users').findOne(
      { id: userId },
      { projection: { _id: 0, id: 1, username: 1, assigned_site: 1 } }
    );
    if (!targetUser) return res.status(404).json({ error: 'Target user not found.' });

    const validEmps = await col('employees')
      .find({ id: { $in: requestedIds } }, { projection: { _id: 0, id: 1 } })
      .toArray();
    const validIds = validEmps.map((e) => e.id);
    if (!validIds.length) return res.status(400).json({ error: 'No valid employees found.' });

    const allocCol = col('user_employee_allocations');
    if (transfer) {
      // Remove previous allocations to other users so transferred employees are strictly isolated
      await allocCol.deleteMany({
        employee_id: { $in: validIds },
        user_id: { $ne: userId },
      });
    }

    const now = nowSqlDateTime();
    await allocCol.bulkWrite(
      validIds.map((empId) => ({
        updateOne: {
          filter: { user_id: userId, employee_id: empId },
          update: {
            $setOnInsert: {
              id: uid(),
              user_id: userId,
              employee_id: empId,
              allocated_by: req.user.id,
              created_at: now,
            },
          },
          upsert: true,
        },
      }))
    );

    const effectiveSite = newSite || targetUser.assigned_site || '';
    if (updateSite && effectiveSite) {
      await col('employees').updateMany(
        { id: { $in: validIds } },
        { $set: { site: effectiveSite, updated_at: now } }
      );
    }

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: transfer ? 'Employees Transferred' : 'Employees Allocated',
      module: 'Employee Allocation',
      details: {
        target_username: targetUser.username,
        count: validIds.length,
        updated_site: updateSite && effectiveSite ? effectiveSite : null,
      },
    });

    const totalForUser = await allocCol.countDocuments({ user_id: userId });
    res.json({ ok: true, assigned_count: validIds.length, allocated_count: totalForUser });
  })
);

// Super Admin: Remove a single allocation
router.delete(
  '/',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const userId = String(req.query.userId || req.body?.userId || '').trim();
    const employeeId = String(req.query.employeeId || req.body?.employeeId || '').trim();
    if (!userId || !employeeId) {
      return res.status(400).json({ error: 'userId and employeeId are required.' });
    }

    await col('user_employee_allocations').deleteOne({ user_id: userId, employee_id: employeeId });
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Employee Unallocated',
      module: 'Employee Allocation',
      details: { user_id: userId, employee_id: employeeId },
    });
    res.json({ ok: true });
  })
);

export default router;

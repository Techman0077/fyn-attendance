import { col } from '../db/connection.js';
import { verifyToken } from '../utils/crypto.js';

export async function getAllocatedEmployeeIds(userId, userDoc = null) {
  const [allocRows, ownedEmps] = await Promise.all([
    col('user_employee_allocations')
      .find({ user_id: userId }, { projection: { _id: 0, employee_id: 1 } })
      .toArray(),
    col('employees')
      .find({ owner_admin_id: userId, employment_status: { $ne: 'resigned' } }, { projection: { _id: 0, id: 1 } })
      .toArray(),
  ]);
  const ids = new Set();
  for (const r of allocRows) if (r.employee_id) ids.add(r.employee_id);
  for (const e of ownedEmps) if (e.id) ids.add(e.id);
  if (userDoc?.employee_id) ids.add(userDoc.employee_id);
  return ids;
}

export async function getAccessibleSitesForUser(user) {
  const sites = new Set();
  const assigned = String(user?.assigned_site || '').trim().toLowerCase();
  if (assigned) sites.add(assigned);

  const allocIds = await getAllocatedEmployeeIds(user.id);
  if (allocIds.size > 0) {
    const emps = await col('employees')
      .find({ id: { $in: [...allocIds] } }, { projection: { _id: 0, site: 1 } })
      .toArray();
    for (const e of emps) {
      const s = String(e.site || '').trim().toLowerCase();
      if (s) sites.add(s);
    }
  }
  return sites;
}

export function isEmployeeAccessible(req, employeeId) {
  if (req.access?.is_super_admin) return true;
  if (!employeeId) return false;
  return Boolean(req.allocatedEmployeeIds?.has(employeeId));
}

export async function buildUserAccess(userId) {
  const user = await col('users').findOne(
    { id: userId },
    { projection: { _id: 0, password_hash: 0 } }
  );

  if (!user) return null;

  const userRole = await col('user_roles').findOne({ user_id: userId }, { projection: { _id: 0 } });
  const role = userRole
    ? await col('roles').findOne({ id: userRole.role_id }, { projection: { _id: 0 } })
    : null;

  const isSuperAdmin =
    user.is_super_admin === 1 ||
    user.is_super_admin === true ||
    role?.is_super_admin === 1 ||
    role?.is_super_admin === true;

  let permissions = [];
  if (isSuperAdmin) {
    const perms = await col('permissions').find({}, { projection: { _id: 0, key: 1 } }).toArray();
    permissions = perms.map((p) => p.key);
  } else if (role) {
    const rpRows = await col('role_permissions')
      .find({ role_id: role.id }, { projection: { _id: 0, permission_id: 1 } })
      .toArray();
    const permIds = rpRows.map((r) => r.permission_id);
    if (permIds.length) {
      const perms = await col('permissions')
        .find({ id: { $in: permIds } }, { projection: { _id: 0, key: 1 } })
        .toArray();
      permissions = perms.map((p) => p.key);
    }
  }

  const isAdmin = Boolean(!isSuperAdmin && role?.slug === 'admin');
  const hierarchyLevel = isSuperAdmin ? 'super_admin' : (isAdmin ? 'admin' : 'user');

  let ownerAdminName = '';
  if (!isSuperAdmin && !isAdmin && user.owner_admin_id) {
    const owner = await col('users').findOne(
      { id: user.owner_admin_id, is_super_admin: { $nin: [1, true] } },
      { projection: { _id: 0, full_name: 1 } }
    );
    ownerAdminName = owner?.full_name || '';
  }

  let employeeCode = user.employee_code || '';
  if (!employeeCode && user.employee_id) {
    const linkedEmp = await col('employees').findOne(
      { id: user.employee_id },
      { projection: { _id: 0, code: 1 } }
    );
    employeeCode = linkedEmp?.code || '';
  }

  const allocatedCount = isSuperAdmin
    ? await col('employees').countDocuments({ employment_status: { $ne: 'resigned' } })
    : (await getAllocatedEmployeeIds(userId, user)).size;

  const assignedUsersCount = isAdmin
    ? await col('users').countDocuments({
        is_super_admin: { $nin: [1, true] },
        $or: [
          { owner_admin_id: userId },
          { owner_admin_id: { $in: [null, ''] }, created_by: userId },
        ],
      })
    : 0;

  return {
    profile: {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      email: user.email || '',
      phone: user.phone || '',
      assigned_site: user.assigned_site || '',
      employee_id: user.employee_id || '',
      employee_code: employeeCode,
      owner_admin_id: user.owner_admin_id || '',
      owner_admin_name: ownerAdminName,
      allocated_count: allocatedCount,
      assigned_users_count: assignedUsersCount,
      status: user.status,
      is_super_admin: Boolean(isSuperAdmin),
      is_admin: isAdmin,
      hierarchy_level: hierarchyLevel,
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
    is_admin: isAdmin,
    hierarchy_level: hierarchyLevel,
    permissions,
  };
}

export async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const token = authHeader.slice(7).trim();
  let decoded;
  try {
    decoded = verifyToken(token);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }

  try {
    const access = await buildUserAccess(decoded.sub);
    if (!access || access.profile.status !== 'active') {
      return res.status(403).json({ error: 'Account is inactive or no longer exists.' });
    }
    req.access = access;
    req.user = access.profile;
    req.permSet = new Set(access.permissions);
    req.allocatedEmployeeIds = access.is_super_admin
      ? null
      : await getAllocatedEmployeeIds(access.profile.id, access.profile);
    next();
  } catch (err) {
    next(err);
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

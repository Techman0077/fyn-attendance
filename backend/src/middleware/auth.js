import { col } from '../db/connection.js';
import { verifyToken } from '../utils/crypto.js';

// In-memory cache for static RBAC metadata (invalidated immediately on any role/permission mutation)
let rbacCache = null;
let rbacCacheAt = 0;
const RBAC_CACHE_TTL_MS = 60_000;

export function invalidateRbacCache() {
  rbacCache = null;
  rbacCacheAt = 0;
}

async function getRbacMetadata() {
  const now = Date.now();
  if (rbacCache && now - rbacCacheAt < RBAC_CACHE_TTL_MS) {
    return rbacCache;
  }
  const [roles, permissions, rolePermissions] = await Promise.all([
    col('roles').find({}, { projection: { _id: 0 } }).toArray(),
    col('permissions').find({}, { projection: { _id: 0, id: 1, key: 1 } }).toArray(),
    col('role_permissions').find({}, { projection: { _id: 0, role_id: 1, permission_id: 1 } }).toArray(),
  ]);
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const permKeyById = new Map(permissions.map((p) => [p.id, p.key]));
  const allPermKeys = permissions.map((p) => p.key);
  const rolePermKeys = new Map();
  for (const rp of rolePermissions) {
    const key = permKeyById.get(rp.permission_id);
    if (!key) continue;
    let list = rolePermKeys.get(rp.role_id);
    if (!list) {
      list = [];
      rolePermKeys.set(rp.role_id, list);
    }
    list.push(key);
  }
  rbacCache = { roleById, allPermKeys, rolePermKeys };
  rbacCacheAt = now;
  return rbacCache;
}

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

export async function buildUserAccess(userId, { includeCounts = true, returnAllocatedIds = false } = {}) {
  // Fetch user, role mapping, and RBAC metadata in parallel (1 round-trip instead of 5-7)
  const [user, userRole, rbac] = await Promise.all([
    col('users').findOne(
      { id: userId },
      { projection: { _id: 0, password_hash: 0 } }
    ),
    col('user_roles').findOne({ user_id: userId }, { projection: { _id: 0, role_id: 1 } }),
    getRbacMetadata(),
  ]);

  if (!user) return null;

  const role = userRole ? rbac.roleById.get(userRole.role_id) || null : null;

  const isSuperAdmin =
    user.is_super_admin === 1 ||
    user.is_super_admin === true ||
    role?.is_super_admin === 1 ||
    role?.is_super_admin === true;

  const permissions = isSuperAdmin
    ? rbac.allPermKeys
    : (role ? rbac.rolePermKeys.get(role.id) || [] : []);

  const isAdmin = Boolean(!isSuperAdmin && role?.slug === 'admin');
  const hierarchyLevel = isSuperAdmin ? 'super_admin' : (isAdmin ? 'admin' : 'user');

  // Run remaining secondary lookups in parallel (skip heavy countDocuments on hot data endpoints)
  const [owner, linkedEmp, allocatedIds, superAdminEmpCount, assignedUsersCount] = await Promise.all([
    !isSuperAdmin && !isAdmin && user.owner_admin_id && includeCounts
      ? col('users').findOne(
          { id: user.owner_admin_id, is_super_admin: { $nin: [1, true] } },
          { projection: { _id: 0, full_name: 1 } }
        )
      : Promise.resolve(null),
    !user.employee_code && user.employee_id && includeCounts
      ? col('employees').findOne(
          { id: user.employee_id },
          { projection: { _id: 0, code: 1 } }
        )
      : Promise.resolve(null),
    !isSuperAdmin && (includeCounts || returnAllocatedIds)
      ? getAllocatedEmployeeIds(userId, user)
      : Promise.resolve(null),
    isSuperAdmin && includeCounts
      ? col('employees').countDocuments({ employment_status: { $ne: 'resigned' } })
      : Promise.resolve(0),
    isAdmin && includeCounts
      ? col('users').countDocuments({
          is_super_admin: { $nin: [1, true] },
          $or: [
            { owner_admin_id: userId },
            { owner_admin_id: { $in: [null, ''] }, created_by: userId },
          ],
        })
      : Promise.resolve(0),
  ]);

  const ownerAdminName = owner?.full_name || '';
  const employeeCode = user.employee_code || linkedEmp?.code || '';
  const allocatedCount = isSuperAdmin
    ? superAdminEmpCount
    : (allocatedIds ? allocatedIds.size : 0);

  const access = {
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

  if (returnAllocatedIds) {
    return { access, allocatedEmployeeIds: isSuperAdmin ? null : allocatedIds };
  }
  return access;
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
    const isMeRoute = req.originalUrl?.startsWith('/api/auth/me');
    const result = await buildUserAccess(decoded.sub, {
      includeCounts: isMeRoute,
      returnAllocatedIds: true,
    });
    if (!result || result.access.profile.status !== 'active') {
      return res.status(403).json({ error: 'Account is inactive or no longer exists.' });
    }
    req.access = result.access;
    req.user = result.access.profile;
    req.permSet = new Set(result.access.permissions);
    req.allocatedEmployeeIds = result.allocatedEmployeeIds;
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

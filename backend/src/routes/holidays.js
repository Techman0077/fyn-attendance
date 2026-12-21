import { Router } from 'express';
import { col, escapeRegex, nowSqlDateTime } from '../db/connection.js';
import { getAccessibleSitesForUser, requireAuth, requirePerm } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logActivity } from '../utils/audit.js';
import { uid } from '../utils/crypto.js';

const router = Router();

function normalizeSiteKey(site) {
  const s = String(site || '').trim();
  if (!s || s.toUpperCase() === 'ALL' || s.toLowerCase() === 'all sites') return 'all';
  return s.toLowerCase();
}

function normalizeSiteLabel(site) {
  const key = normalizeSiteKey(site);
  return key === 'all' ? 'ALL' : String(site).trim();
}

function mapHoliday(h) {
  return {
    id: h.id,
    date: h.date,
    name: h.name,
    site: h.site || 'ALL',
    status: h.status || 'Government Holiday',
    created_at: h.created_at,
    updated_at: h.updated_at,
  };
}

function isValidDateStr(d) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
}

// Get Government Holidays visible to caller
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const month = String(req.query.month || '').trim();
    const siteQuery = String(req.query.site || '').trim();

    const filter = {};
    if (/^\d{4}-\d{2}$/.test(month)) {
      filter.date = { $regex: `^${escapeRegex(month)}-` };
    }

    let docs = await col('government_holidays')
      .find(filter, { projection: { _id: 0 } })
      .sort({ date: -1, site: 1 })
      .toArray();

    if (!req.access.is_super_admin) {
      const allowedSites = await getAccessibleSitesForUser(req.user);
      docs = docs.filter((h) => {
        const key = h.site_key || normalizeSiteKey(h.site);
        return key === 'all' || allowedSites.has(key);
      });
    }

    if (siteQuery) {
      const qKey = normalizeSiteKey(siteQuery);
      docs = docs.filter((h) => {
        const key = h.site_key || normalizeSiteKey(h.site);
        return qKey === 'all' ? true : key === 'all' || key === qKey;
      });
    }

    res.json({ holidays: docs.map(mapHoliday) });
  })
);

// Create Government Holiday (Super Admin or Admin with holidays.manage)
router.post(
  '/',
  requireAuth,
  requirePerm('holidays.manage'),
  asyncHandler(async (req, res) => {
    const date = String(req.body?.date || '').trim();
    const name = String(req.body?.name || '').trim();
    const siteLabel = normalizeSiteLabel(req.body?.site || 'ALL');
    const siteKey = normalizeSiteKey(siteLabel);

    if (!isValidDateStr(date)) {
      return res.status(400).json({ error: 'A valid date (YYYY-MM-DD) is required.' });
    }
    if (!name) {
      return res.status(400).json({ error: 'Holiday name is required.' });
    }

    // Non-Super-Admin with an assigned site can only declare holidays for their own site
    if (!req.access.is_super_admin && req.user.assigned_site) {
      const userSiteKey = normalizeSiteKey(req.user.assigned_site);
      if (siteKey !== userSiteKey) {
        return res.status(403).json({
          error: `You can only manage Government Holidays for your assigned site (${req.user.assigned_site}).`,
        });
      }
    } else if (!req.access.is_super_admin && siteKey === 'all') {
      return res.status(403).json({
        error: 'Only Super Admin can declare a Government Holiday for all sites.',
      });
    }

    const dup = await col('government_holidays').findOne({ date, site_key: siteKey });
    if (dup) {
      const label = siteLabel === 'ALL' ? 'All Sites' : siteLabel;
      return res.status(409).json({
        error: `A Government Holiday already exists on ${date} for ${label}.`,
      });
    }

    const now = nowSqlDateTime();
    const doc = {
      id: uid(),
      date,
      name,
      site: siteLabel,
      site_key: siteKey,
      status: 'Government Holiday',
      created_by: req.user.id,
      created_at: now,
      updated_at: now,
    };
    await col('government_holidays').insertOne(doc);

    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Government Holiday Added',
      module: 'Attendance',
      details: { date, name, site: siteLabel },
    });

    res.status(201).json({ holiday: mapHoliday(doc) });
  })
);

// Update Government Holiday
router.put(
  '/:id',
  requireAuth,
  requirePerm('holidays.manage'),
  asyncHandler(async (req, res) => {
    const existing = await col('government_holidays').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    if (!existing) return res.status(404).json({ error: 'Government Holiday not found.' });

    const date = String(req.body?.date ?? existing.date).trim();
    const name = String(req.body?.name ?? existing.name).trim();
    const siteLabel = normalizeSiteLabel(req.body?.site ?? existing.site);
    const siteKey = normalizeSiteKey(siteLabel);

    if (!isValidDateStr(date)) {
      return res.status(400).json({ error: 'A valid date (YYYY-MM-DD) is required.' });
    }
    if (!name) {
      return res.status(400).json({ error: 'Holiday name is required.' });
    }

    if (!req.access.is_super_admin) {
      const existingKey = existing.site_key || normalizeSiteKey(existing.site);
      if (existingKey === 'all') {
        return res.status(403).json({ error: 'Only Super Admin can modify All-Sites holidays.' });
      }
      if (req.user.assigned_site) {
        const userSiteKey = normalizeSiteKey(req.user.assigned_site);
        if (existingKey !== userSiteKey || siteKey !== userSiteKey) {
          return res.status(403).json({
            error: `You can only edit Government Holidays for your assigned site (${req.user.assigned_site}).`,
          });
        }
      } else if (siteKey === 'all') {
        return res.status(403).json({ error: 'Only Super Admin can set a holiday for all sites.' });
      }
    }

    const dup = await col('government_holidays').findOne({
      date,
      site_key: siteKey,
      id: { $ne: req.params.id },
    });
    if (dup) {
      const label = siteLabel === 'ALL' ? 'All Sites' : siteLabel;
      return res.status(409).json({
        error: `Another Government Holiday already exists on ${date} for ${label}.`,
      });
    }

    await col('government_holidays').updateOne(
      { id: req.params.id },
      {
        $set: {
          date,
          name,
          site: siteLabel,
          site_key: siteKey,
          status: 'Government Holiday',
          updated_at: nowSqlDateTime(),
        },
      }
    );

    const updated = await col('government_holidays').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Government Holiday Updated',
      module: 'Attendance',
      details: { date, name, site: siteLabel },
    });

    res.json({ holiday: mapHoliday(updated) });
  })
);

// Delete Government Holiday
router.delete(
  '/:id',
  requireAuth,
  requirePerm('holidays.manage'),
  asyncHandler(async (req, res) => {
    const existing = await col('government_holidays').findOne({ id: req.params.id }, { projection: { _id: 0 } });
    if (!existing) return res.status(404).json({ error: 'Government Holiday not found.' });

    if (!req.access.is_super_admin) {
      const existingKey = existing.site_key || normalizeSiteKey(existing.site);
      if (existingKey === 'all') {
        return res.status(403).json({ error: 'Only Super Admin can delete All-Sites holidays.' });
      }
      if (req.user.assigned_site && existingKey !== normalizeSiteKey(req.user.assigned_site)) {
        return res.status(403).json({
          error: `You can only delete Government Holidays for your assigned site (${req.user.assigned_site}).`,
        });
      }
    }

    await col('government_holidays').deleteOne({ id: req.params.id });
    await logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'Government Holiday Deleted',
      module: 'Attendance',
      details: { date: existing.date, name: existing.name, site: existing.site },
    });

    res.json({ ok: true });
  })
);

export default router;

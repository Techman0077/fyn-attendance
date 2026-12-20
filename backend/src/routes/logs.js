import { Router } from 'express';
import { col, escapeRegex, parseJsonField } from '../db/connection.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

// Immutable audit logs (read-only API; no edit/delete endpoints exist)
router.get(
  '/',
  requireAuth,
  requirePerm('superadmin.access'),
  asyncHandler(async (req, res) => {
    const limit = Math.min(500, Math.max(10, Number(req.query.limit || 250)));
    const mod = String(req.query.module || '').trim();
    const username = String(req.query.username || '').trim();

    const filter = {};
    if (mod) {
      filter.module = mod;
    }
    if (username) {
      filter.username = { $regex: escapeRegex(username), $options: 'i' };
    }

    const docs = await col('activity_logs')
      .find(filter, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .limit(limit)
      .toArray();

    const rows = docs.map((r) => ({
      ...r,
      details: parseJsonField(r.details, {}),
    }));
    res.json({ logs: rows });
  })
);

export default router;

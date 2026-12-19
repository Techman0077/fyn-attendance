import { Router } from 'express';
import { db } from '../db/connection.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';

const router = Router();

// Immutable audit logs (read-only API; no edit/delete endpoints exist)
router.get('/', requireAuth, requirePerm('superadmin.access'), (req, res) => {
  const limit = Math.min(500, Math.max(10, Number(req.query.limit || 250)));
  const mod = String(req.query.module || '').trim();
  const username = String(req.query.username || '').trim();

  let sql = 'SELECT * FROM activity_logs WHERE 1=1';
  const params = [];
  if (mod) {
    sql += ' AND module = ?';
    params.push(mod);
  }
  if (username) {
    sql += ' AND lower(username) LIKE lower(?)';
    params.push(`%${username}%`);
  }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);

  const rows = db.prepare(sql).all(...params).map((r) => ({
    ...r,
    details: JSON.parse(r.details || '{}'),
  }));
  res.json({ logs: rows });
});

export default router;

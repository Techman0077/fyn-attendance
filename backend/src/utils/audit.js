import { db } from '../db/connection.js';
import { uid } from './crypto.js';

export function logActivity({ userId = null, username = 'system', action, module, details = {} }) {
  try {
    const stmt = db.prepare(`
      INSERT INTO activity_logs (id, user_id, username, action, module, details)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    stmt.run(uid(), userId, username || 'system', action, module, JSON.stringify(details || {}));
  } catch {
    // Never break main request on audit failure
  }
}

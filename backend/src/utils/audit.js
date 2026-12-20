import { col, nowSqlDateTime } from '../db/connection.js';
import { uid } from './crypto.js';

export async function logActivity({ userId = null, username = 'system', action, module, details = {} }) {
  try {
    await col('activity_logs').insertOne({
      id: uid(),
      user_id: userId,
      username: username || 'system',
      action,
      module,
      details: details || {},
      created_at: nowSqlDateTime(),
    });
  } catch {
    // Never break main request on audit failure
  }
}

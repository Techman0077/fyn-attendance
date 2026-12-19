/**
 * Secure Initial Super Admin Seed Script (Node.js Backend + SQLite)
 *
 * Reads SUPER_ADMIN_USERNAME & SUPER_ADMIN_PASSWORD from backend/.env
 * and stores only a salted scrypt password hash in SQLite.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { initDatabase, db } from '../src/db/connection.js';
import { hashPassword, uid } from '../src/utils/crypto.js';
import { logActivity } from '../src/utils/audit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const USERNAME = (process.env.SUPER_ADMIN_USERNAME || 'admin').trim().toLowerCase();
const PASSWORD = process.env.SUPER_ADMIN_PASSWORD;
const FULL_NAME = process.env.SUPER_ADMIN_FULL_NAME || 'Super Administrator';
const EMAIL = process.env.SUPER_ADMIN_EMAIL || '';

if (!PASSWORD || PASSWORD.length < 6) {
  console.error('Missing or invalid SUPER_ADMIN_PASSWORD in backend/.env (min 6 characters).');
  process.exit(1);
}

initDatabase();

const saRole = db.prepare(`SELECT id, name FROM roles WHERE slug = 'super_admin'`).get();
if (!saRole) {
  console.error('Super Admin role not found in database.');
  process.exit(1);
}

const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(USERNAME);
const pwHash = hashPassword(PASSWORD);
let userId = existing?.id;

if (!userId) {
  userId = uid();
  db.prepare(`
    INSERT INTO users (id, username, password_hash, full_name, email, phone, status, is_super_admin, is_initial_super_admin)
    VALUES (?, ?, ?, ?, ?, '', 'active', 1, 1)
  `).run(userId, USERNAME, pwHash, FULL_NAME, EMAIL);
  console.log(`Created initial Super Admin user '${USERNAME}'.`);
} else {
  db.prepare(`
    UPDATE users
    SET password_hash = ?, full_name = ?, email = ?, status = 'active', is_super_admin = 1, is_initial_super_admin = 1, updated_at = datetime('now')
    WHERE id = ?
  `).run(pwHash, FULL_NAME, EMAIL, userId);
  console.log(`Updated existing Super Admin user '${USERNAME}'.`);
}

db.prepare('DELETE FROM user_roles WHERE user_id = ?').run(userId);
db.prepare('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)').run(userId, saRole.id);

logActivity({
  userId,
  username: USERNAME,
  action: 'Super Admin Initialized',
  module: 'System',
  details: { role: saRole.name },
});

console.log(`Super Admin '${USERNAME}' is ready with role '${saRole.name}'.`);

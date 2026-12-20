/**
 * Secure Initial Super Admin Seed Script (Node.js Backend + MongoDB)
 *
 * Reads SUPER_ADMIN_USERNAME & SUPER_ADMIN_PASSWORD from backend/.env
 * and stores only a salted scrypt password hash in MongoDB.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { initDatabase, closeDatabase, col, escapeRegex, nowSqlDateTime } from '../src/db/connection.js';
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

try {
  await initDatabase();

  const saRole = await col('roles').findOne({ slug: 'super_admin' }, { projection: { _id: 0 } });
  if (!saRole) {
    console.error('Super Admin role not found in database.');
    process.exit(1);
  }

  const existing = await col('users').findOne(
    { username: { $regex: `^${escapeRegex(USERNAME)}$`, $options: 'i' } },
    { projection: { _id: 0 } }
  );
  const pwHash = hashPassword(PASSWORD);
  const now = nowSqlDateTime();
  let userId = existing?.id;

  if (!userId) {
    userId = uid();
    await col('users').insertOne({
      id: userId,
      username: USERNAME,
      password_hash: pwHash,
      full_name: FULL_NAME,
      email: EMAIL,
      phone: '',
      status: 'active',
      is_super_admin: 1,
      is_initial_super_admin: 1,
      created_by: null,
      created_at: now,
      updated_at: now,
    });
    console.log(`Created initial Super Admin user '${USERNAME}'.`);
  } else {
    await col('users').updateOne(
      { id: userId },
      {
        $set: {
          password_hash: pwHash,
          full_name: FULL_NAME,
          email: EMAIL,
          status: 'active',
          is_super_admin: 1,
          is_initial_super_admin: 1,
          updated_at: now,
        },
      }
    );
    console.log(`Updated existing Super Admin user '${USERNAME}'.`);
  }

  await col('user_roles').deleteMany({ user_id: userId });
  await col('user_roles').insertOne({
    user_id: userId,
    role_id: saRole.id,
    assigned_at: now,
    assigned_by: null,
  });

  await logActivity({
    userId,
    username: USERNAME,
    action: 'Super Admin Initialized',
    module: 'System',
    details: { role: saRole.name },
  });

  console.log(`Super Admin '${USERNAME}' is ready with role '${saRole.name}'.`);
} finally {
  await closeDatabase();
}

import { MongoClient } from 'mongodb';
import { CONFIG } from '../config.js';
import { seedDefaults } from './seedDefaults.js';

let client = null;
let database = null;

export function nowSqlDateTime() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

export function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseJsonField(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function getDb() {
  if (!database) {
    throw new Error('MongoDB is not initialized yet. Call initDatabase() first.');
  }
  return database;
}

export function isDatabaseConnected() {
  return Boolean(client && database);
}

export function col(name) {
  return getDb().collection(name);
}

async function ensureIndexes(db) {
  await Promise.all([
    db.collection('users').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { username: 1 }, unique: true },
      { key: { status: 1 } },
    ]),
    db.collection('roles').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { slug: 1 }, unique: true },
      { key: { name: 1 }, unique: true },
    ]),
    db.collection('permissions').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { key: 1 }, unique: true },
      { key: { module: 1, sort_order: 1 } },
    ]),
    db.collection('role_permissions').createIndexes([
      { key: { role_id: 1, permission_id: 1 }, unique: true },
    ]),
    db.collection('user_roles').createIndexes([
      { key: { user_id: 1, role_id: 1 }, unique: true },
      { key: { role_id: 1 } },
    ]),
    db.collection('themes').createIndexes([
      { key: { id: 1 }, unique: true },
    ]),
    db.collection('app_settings').createIndexes([
      { key: { id: 1 }, unique: true },
    ]),
    db.collection('activity_logs').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { created_at: -1 } },
      { key: { module: 1 } },
      { key: { username: 1 } },
    ]),
    db.collection('employees').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { code: 1 }, unique: true },
      { key: { created_at: 1 } },
    ]),
    db.collection('attendance').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { emp_id: 1, date: 1 }, unique: true },
      { key: { date: -1 } },
    ]),
    db.collection('user_employee_allocations').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { user_id: 1, employee_id: 1 }, unique: true },
      { key: { user_id: 1 } },
      { key: { employee_id: 1 } },
    ]),
    db.collection('government_holidays').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { date: 1, site_key: 1 }, unique: true },
      { key: { date: -1 } },
    ]),
    db.collection('media_assets').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { created_at: -1 } },
    ]),
    db.collection('retired_employee_codes').createIndexes([
      { key: { code_lower: 1 }, unique: true },
      { key: { retired_at: -1 } },
    ]),
  ]);
}

export async function initDatabase() {
  if (database) return database;
  if (!CONFIG.mongoUri) {
    throw new Error(
      'Missing MongoDB connection URI. Set MONGODB_URI (or DB_PATH with a mongodb:// or mongodb+srv:// URI) in environment variables.'
    );
  }

  const nextClient = new MongoClient(CONFIG.mongoUri, {
    serverSelectionTimeoutMS: 15000,
    connectTimeoutMS: 15000,
  });

  nextClient.on('error', (err) => {
    console.error('[DB] MongoDB client error:', err?.message || err);
  });
  nextClient.on('close', () => {
    console.warn('[DB] MongoDB connection closed.');
  });

  try {
    await nextClient.connect();
    const nextDb = nextClient.db(CONFIG.mongoDbName);
    await nextDb.command({ ping: 1 });
    client = nextClient;
    database = nextDb;
    console.log(`[DB] Connected to MongoDB database: ${CONFIG.mongoDbName}`);

    await ensureIndexes(database);
    await seedDefaults(database);
    return database;
  } catch (err) {
    await nextClient.close().catch(() => {});
    client = null;
    database = null;
    throw err;
  }
}

export async function closeDatabase() {
  if (client) {
    await client.close();
    client = null;
    database = null;
  }
}

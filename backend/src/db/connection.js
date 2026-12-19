import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { CONFIG } from '../config.js';
import { seedDefaults } from './seedDefaults.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

export const db = new DatabaseSync(CONFIG.dbPath);

export function initDatabase() {
  db.exec(schemaSql);
  seedDefaults(db);
}

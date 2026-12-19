import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

export const CONFIG = {
  port: Number(process.env.PORT || 5000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || 'ams-dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  dbPath: path.resolve(BACKEND_ROOT, process.env.DB_PATH || './data/attendance.db'),
  uploadsDir: path.join(BACKEND_ROOT, 'data', 'uploads'),
};

fs.mkdirSync(path.dirname(CONFIG.dbPath), { recursive: true });
fs.mkdirSync(CONFIG.uploadsDir, { recursive: true });

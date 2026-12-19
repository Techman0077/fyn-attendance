import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

export const DEFAULT_ALLOWED_ORIGINS = [
  'https://fyn-attendance.vercel.app',
  'http://localhost:5173',
];

export function normalizeOrigin(origin) {
  return String(origin || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/\/+$/, '');
}

const envOrigins = String(process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const allowedOrigins = Array.from(
  new Set([...DEFAULT_ALLOWED_ORIGINS.map(normalizeOrigin), ...envOrigins])
);

export const CONFIG = {
  port: Number(process.env.PORT || 5000),
  clientOrigin: allowedOrigins.join(','),
  allowedOrigins,
  jwtSecret: process.env.JWT_SECRET || 'ams-dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  dbPath: path.resolve(BACKEND_ROOT, process.env.DB_PATH || './data/attendance.db'),
  uploadsDir: path.join(BACKEND_ROOT, 'data', 'uploads'),
};

fs.mkdirSync(path.dirname(CONFIG.dbPath), { recursive: true });
fs.mkdirSync(CONFIG.uploadsDir, { recursive: true });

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
  'http://localhost:4173',
  'http://localhost:4000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4000',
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

const allowedOriginsSet = new Set(allowedOrigins);
const VERCEL_PREVIEW_RE = /^https:\/\/fyn-attendance(-[a-z0-9-]+)?\.vercel\.app$/i;

export function isAllowedOrigin(origin) {
  if (!origin) return true;
  const clean = normalizeOrigin(origin);
  return allowedOriginsSet.has(clean) || VERCEL_PREVIEW_RE.test(clean);
}

const rawDbTarget = String(process.env.MONGODB_URI || process.env.DB_PATH || '').trim();
const isMongoUri = /^mongodb(\+srv)?:\/\//i.test(rawDbTarget);

export const CONFIG = {
  port: Number(process.env.PORT || 4000),
  clientOrigin: allowedOrigins.join(','),
  allowedOrigins,
  jwtSecret: process.env.JWT_SECRET || 'ams-dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  mongoUri: isMongoUri ? rawDbTarget : '',
  mongoDbName: String(process.env.MONGODB_DB_NAME || 'fyn-attendance').trim() || 'fyn-attendance',
  uploadsDir: path.join(BACKEND_ROOT, 'data', 'uploads'),
};

fs.mkdirSync(CONFIG.uploadsDir, { recursive: true });

import express from 'express';
import cors from 'cors';
import { CONFIG, normalizeOrigin } from './config.js';
import { closeDatabase, getDb, initDatabase } from './db/connection.js';
import authRoutes, { initSuperAdminFromEnv } from './routes/auth.js';
import employeesRoutes from './routes/employees.js';
import attendanceRoutes from './routes/attendance.js';
import settingsRoutes from './routes/settings.js';
import rolesRoutes from './routes/roles.js';
import usersRoutes from './routes/users.js';
import logsRoutes from './routes/logs.js';
import allocationsRoutes from './routes/allocations.js';
import holidaysRoutes from './routes/holidays.js';
import qrRoutes from './routes/qr.js';
import mediaRoutes from './routes/media.js';
import { getMediaStorageMode } from './utils/mediaStorage.js';

const app = express();

const allowedOriginsSet = new Set(CONFIG.allowedOrigins);

const corsOptions = {
  origin(origin, callback) {
    // Allow non-browser / same-origin requests with no Origin header (e.g., health checks, curl)
    if (!origin) return callback(null, true);
    if (allowedOriginsSet.has(normalizeOrigin(origin))) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'Origin'],
  maxAge: 86400,
  optionsSuccessStatus: 204,
};

function ensureCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin && allowedOriginsSet.has(normalizeOrigin(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
}

// Mount CORS and explicit preflight handling BEFORE all body parsers, static handlers, and API routes
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '15mb' }));
app.use('/uploads', express.static(CONFIG.uploadsDir));

app.get('/api/health', async (req, res) => {
  let dbConnected = false;
  try {
    await getDb().command({ ping: 1 });
    dbConnected = true;
  } catch {
    dbConnected = false;
  }
  res.status(dbConnected ? 200 : 503).json({
    ok: dbConnected,
    service: 'attendance-system-backend',
    database: CONFIG.mongoDbName,
    db_connected: dbConnected,
    storage: getMediaStorageMode(),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/employees', employeesRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/roles', rolesRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/logs', logsRoutes);
app.use('/api/allocations', allocationsRoutes);
app.use('/api/holidays', holidaysRoutes);
app.use('/api/qr', qrRoutes);
app.use('/api/media', mediaRoutes);

app.use((req, res) => {
  ensureCorsHeaders(req, res);
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  ensureCorsHeaders(req, res);
  console.error(err);
  res.status(err?.status || 500).json({ error: err?.message || 'Internal server error' });
});

async function initDatabaseWithRetry(maxAttempts = 3, delayMs = 2000) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await initDatabase();
      return;
    } catch (err) {
      lastErr = err;
      console.error(`[DB] Connection attempt ${attempt}/${maxAttempts} failed:`, err.message);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

async function start() {
  await initDatabaseWithRetry();
  await initSuperAdminFromEnv();

  const server = app.listen(CONFIG.port, '0.0.0.0', () => {
    console.log(`Attendance Backend running on http://0.0.0.0:${CONFIG.port}`);
    console.log(`[CORS] Allowed origins: ${CONFIG.allowedOrigins.join(', ')}`);
    console.log(`[Storage] Persistent media storage: ${getMediaStorageMode()}`);
  });

  const shutdown = async () => {
    server.close();
    await closeDatabase();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[Startup Failed]', err.message);
  process.exit(1);
});

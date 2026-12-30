import express from 'express';
import cors from 'cors';
import { CONFIG, isAllowedOrigin } from './config.js';
import { closeDatabase, ensureDbConnection, initDatabase, isDatabaseConnected, pingDatabase, resetDatabaseConnection } from './db/connection.js';
import authRoutes, { initSuperAdminFromEnv } from './routes/auth.js';
import employeesRoutes from './routes/employees.js';
import attendanceRoutes from './routes/attendance.js';
import settingsRoutes, { migrateInlineSettingsImages } from './routes/settings.js';
import rolesRoutes from './routes/roles.js';
import usersRoutes from './routes/users.js';
import logsRoutes from './routes/logs.js';
import allocationsRoutes from './routes/allocations.js';
import holidaysRoutes from './routes/holidays.js';
import qrRoutes from './routes/qr.js';
import mediaRoutes from './routes/media.js';
import { getMediaStorageMode } from './utils/mediaStorage.js';

const app = express();

const corsOptions = {
  origin(origin, callback) {
    // Allow non-browser / same-origin requests with no Origin header (e.g., health checks, curl)
    if (isAllowedOrigin(origin)) {
      return callback(null, true);
    }
    console.warn(`[CORS] Blocked disallowed origin: ${origin}`);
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
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
}

// Mount CORS and explicit preflight handling BEFORE all body parsers, static handlers, and API routes
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use((req, res, next) => {
  ensureCorsHeaders(req, res);
  next();
});
app.use(express.json({ limit: '15mb' }));
app.use('/uploads', express.static(CONFIG.uploadsDir));
app.get('/favicon.ico', (req, res) => res.status(204).end());

// Ultra-lightweight liveness probe (never touches MongoDB)
app.get('/api/health/live', (req, res) => {
  res.json({
    ok: true,
    server: 'running',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/health', async (req, res) => {
  let dbConnected = false;
  if (isDatabaseConnected()) {
    dbConnected = await pingDatabase();
  }
  if (!dbConnected) {
    // Trigger reconnect without hanging health probe beyond 3s
    const reconnectTask = ensureDbConnection()
      .then(() => pingDatabase())
      .catch((err) => {
        console.error('[Health] MongoDB reconnect failed:', err?.message || err);
        return false;
      });
    dbConnected = await Promise.race([
      reconnectTask,
      new Promise((resolve) => setTimeout(() => resolve(false), 3000)),
    ]);
  }
  res.status(dbConnected ? 200 : 503).json({
    success: dbConnected,
    ok: dbConnected,
    server: 'running',
    status: dbConnected ? 'healthy' : 'reconnecting',
    database: dbConnected ? 'connected' : 'reconnecting',
    db_connected: dbConnected,
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    service: 'attendance-system-backend',
  });
});

// Ensure MongoDB connection is available before serving API routes (handles brief Atlas hiccups gracefully)
app.use('/api', async (req, res, next) => {
  if (req.method === 'OPTIONS' || req.path === '/health') return next();
  if (isDatabaseConnected()) return next();
  try {
    await ensureDbConnection();
    next();
  } catch (err) {
    console.error('[DB] Unavailable during API request:', err?.message || err);
    res.status(503).json({
      error: 'Database is temporarily reconnecting. Please try again in a few seconds.',
      code: 'DB_RECONNECTING',
    });
  }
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
  const msg = String(err?.message || 'Internal server error');
  const isMongoTransient = /MongoNetwork|MongoServerSelection|MongoNotConnected|MongoPoolCleared|ReplicaSetNoPrimary|topology was destroyed|ECONNRESET|ETIMEDOUT|socket hang up|HandshakeError|SSL routines/i.test(
    `${err?.name || ''} ${msg}`
  );
  console.error('[API Error]', msg);
  if (isMongoTransient) {
    resetDatabaseConnection(err?.name || 'transient MongoDB error');
    return res.status(503).json({
      error: 'Database is temporarily reconnecting. Please try again in a few seconds.',
      code: 'DB_RECONNECTING',
    });
  }
  res.status(err?.status || 500).json({ error: msg });
});

async function initDatabaseWithRetry(maxAttempts = 4, delayMs = 2500) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await initDatabase();
      return;
    } catch (err) {
      lastErr = err;
      console.error(`[DB] Connection attempt ${attempt}/${maxAttempts} failed:`, err.message);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, delayMs * attempt));
      }
    }
  }
  throw lastErr;
}

process.on('unhandledRejection', (reason) => {
  console.error('[Process] Unhandled Promise Rejection:', reason?.message || reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Process] Uncaught Exception:', err?.message || err);
});

async function start() {
  console.log(`[Startup] Starting FYNSEA Attendance Backend (${new Date().toISOString()})`);
  console.log(`[Startup] Node ${process.version}, PORT=${CONFIG.port}, DB=${CONFIG.mongoDbName}`);

  await initDatabaseWithRetry();
  await initSuperAdminFromEnv();
  await migrateInlineSettingsImages();

  const server = app.listen(CONFIG.port, '0.0.0.0', () => {
    console.log(`[Server] Listening on http://0.0.0.0:${CONFIG.port}`);
    console.log(`[CORS] Allowed origins: ${CONFIG.allowedOrigins.join(', ')} (+ fyn-attendance-*.vercel.app previews)`);
    console.log(`[Storage] Persistent media storage: ${getMediaStorageMode()}`);
    console.log('[Health] Ready at GET /api/health');
  });

  // Prevent Node's default 5s keepAliveTimeout from dropping sockets while Render/Cloudflare proxy reuses them
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 125000;
  server.requestTimeout = 60000;

  const shutdown = async (signal) => {
    console.log(`[Shutdown] Received ${signal}, closing server and MongoDB...`);
    server.close();
    await closeDatabase().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  console.error('[Startup Failed]', err.message);
  process.exit(1);
});

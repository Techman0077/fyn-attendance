import express from 'express';
import cors from 'cors';
import { CONFIG, normalizeOrigin } from './config.js';
import { closeDatabase, initDatabase } from './db/connection.js';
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
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '15mb' }));
app.use('/uploads', express.static(CONFIG.uploadsDir));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'attendance-system-backend', database: CONFIG.mongoDbName });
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

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err?.message || 'Internal server error' });
});

async function start() {
  await initDatabase();
  await initSuperAdminFromEnv();

  const server = app.listen(CONFIG.port, () => {
    console.log(`Attendance Backend running on http://localhost:${CONFIG.port}`);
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

import express from 'express';
import cors from 'cors';
import { CONFIG } from './config.js';
import { initDatabase } from './db/connection.js';
import authRoutes from './routes/auth.js';
import employeesRoutes from './routes/employees.js';
import attendanceRoutes from './routes/attendance.js';
import settingsRoutes from './routes/settings.js';
import rolesRoutes from './routes/roles.js';
import usersRoutes from './routes/users.js';
import logsRoutes from './routes/logs.js';

initDatabase();

const app = express();

app.use(
  cors({
    origin: CONFIG.clientOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: '15mb' }));
app.use('/uploads', express.static(CONFIG.uploadsDir));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'attendance-system-backend' });
});

app.use('/api/auth', authRoutes);
app.use('/api/employees', employeesRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/roles', rolesRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/logs', logsRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err?.message || 'Internal server error' });
});

app.listen(CONFIG.port, () => {
  console.log(`Attendance Backend running on http://localhost:${CONFIG.port}`);
});

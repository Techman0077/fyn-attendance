-- ============================================================================
-- Migration 001: Employee Allocation, Site-wise User Access & Gov. Holidays
-- Non-destructive SQL reference migration (safe to run on existing databases).
-- Note: MongoDB runtime automatically creates equivalent collections & indexes
-- in backend/src/db/connection.js during server startup.
-- ============================================================================

-- 1. Add assigned_site column to users table (ignore error if column already exists)
ALTER TABLE users ADD COLUMN assigned_site TEXT NOT NULL DEFAULT '';

-- 2. Employee Allocation table (maps each user to their allowed employees)
CREATE TABLE IF NOT EXISTS user_employee_allocations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  allocated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, employee_id)
);

CREATE INDEX IF NOT EXISTS idx_alloc_user ON user_employee_allocations(user_id);
CREATE INDEX IF NOT EXISTS idx_alloc_emp ON user_employee_allocations(employee_id);

-- 3. Government Holidays table (supports site-specific and ALL-sites holidays)
CREATE TABLE IF NOT EXISTS government_holidays (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  site TEXT NOT NULL DEFAULT 'ALL',
  site_key TEXT NOT NULL DEFAULT 'all',
  status TEXT NOT NULL DEFAULT 'Government Holiday',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (date, site_key)
);

CREATE INDEX IF NOT EXISTS idx_holidays_date ON government_holidays(date DESC);

-- 4. New holiday permissions (non-destructive)
INSERT OR IGNORE INTO permissions (id, key, module, action, label, sort_order)
VALUES
  ('perm_hol_view', 'holidays.view', 'Attendance', 'View Holidays', 'View Government Holidays', 35),
  ('perm_hol_mng', 'holidays.manage', 'Attendance', 'Manage Holidays', 'Add, edit & delete Government Holidays', 36);

-- Grant holidays.manage to Super Admin and Admin roles
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT id, 'perm_hol_mng' FROM roles WHERE slug IN ('super_admin', 'admin');

-- Grant holidays.view to all default roles
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT id, 'perm_hol_view' FROM roles WHERE slug IN ('super_admin', 'admin', 'hr_manager', 'attendance_manager', 'report_viewer', 'employee');

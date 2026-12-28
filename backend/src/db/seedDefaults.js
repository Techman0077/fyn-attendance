const PERMISSIONS = [
  ['perm_dash_view', 'dashboard.view', 'Dashboard', 'View', 'View Dashboard & analytics', 10],
  ['perm_emp_view', 'employees.view', 'Employees', 'View', 'View employees & employee details', 20],
  ['perm_emp_add', 'employees.add', 'Employees', 'Add', 'Add new employees', 21],
  ['perm_emp_edit', 'employees.edit', 'Employees', 'Edit', 'Edit employee records', 22],
  ['perm_emp_del', 'employees.delete', 'Employees', 'Delete', 'Delete employee records', 23],
  ['perm_att_view', 'attendance.view', 'Attendance', 'View', 'View attendance records', 30],
  ['perm_att_add', 'attendance.add', 'Attendance', 'Add', 'Mark new attendance', 31],
  ['perm_att_edit', 'attendance.edit', 'Attendance', 'Edit', 'Edit saved attendance', 32],
  ['perm_att_del', 'attendance.delete', 'Attendance', 'Delete', 'Delete attendance records', 33],
  ['perm_att_prev', 'attendance.previous_date', 'Attendance', 'Previous Date', 'Enter & edit previous date attendance', 34],
  ['perm_hol_view', 'holidays.view', 'Attendance', 'View Holidays', 'View Government Holidays', 35],
  ['perm_hol_mng', 'holidays.manage', 'Attendance', 'Manage Holidays', 'Add, edit & delete Government Holidays', 36],
  ['perm_cal_view', 'calendar.view', 'Calendar', 'View', 'View attendance calendar', 40],
  ['perm_rep_view', 'reports.view', 'Reports', 'View', 'View reports & overall attendance summary', 50],
  ['perm_rep_pdf', 'reports.pdf', 'Reports', 'Download PDF', 'Download PDF reports', 51],
  ['perm_rep_xls', 'reports.excel', 'Reports', 'Download Excel', 'Download Excel reports', 52],
  ['perm_id_view', 'idcards.view', 'ID Cards', 'View', 'View employee ID cards', 60],
  ['perm_id_dl', 'idcards.download', 'ID Cards', 'Download', 'Download employee ID card PDFs', 61],
  ['perm_id_prt', 'idcards.print', 'ID Cards', 'Print', 'Print employee ID cards', 62],
  ['perm_co_view', 'company.view', 'Customer Details', 'View', 'View customer / company details', 70],
  ['perm_co_edit', 'company.edit', 'Customer Details', 'Edit', 'Edit customer / company details', 71],
  ['perm_sa_acc', 'superadmin.access', 'Super Admin Panel', 'Access', 'Access Super Admin Panel & Activity Logs', 80],
  ['perm_usr_view', 'users.view', 'User Management', 'View', 'View users', 90],
  ['perm_usr_crt', 'users.create', 'User Management', 'Create', 'Create user accounts', 91],
  ['perm_usr_edt', 'users.edit', 'User Management', 'Edit', 'Edit user accounts & reset passwords', 92],
  ['perm_usr_del', 'users.delete', 'User Management', 'Delete', 'Delete user accounts', 93],
  ['perm_rol_view', 'roles.view', 'Roles & Permissions', 'View', 'View roles and permission matrix', 100],
  ['perm_rol_mng', 'roles.manage', 'Roles & Permissions', 'Manage', 'Create/edit roles and assign permissions', 101],
  ['perm_cust_acc', 'customization.access', 'Website Customization', 'Access', 'Customize branding, colors & login page', 110],
  ['perm_thm_acc', 'themes.access', 'Theme Management', 'Access', 'Manage & apply themes', 120],
  ['perm_set_acc', 'settings.access', 'System Settings', 'Access', 'Manage menu & system settings', 130],
];

const ROLES = [
  {
    id: 'role_super_admin',
    name: 'Super Admin',
    slug: 'super_admin',
    description: 'Full unrestricted system control across all modules and security settings.',
    is_system: 1,
    is_super_admin: 1,
    perms: PERMISSIONS.map((p) => p[1]),
  },
  {
    id: 'role_admin',
    name: 'Admin',
    slug: 'admin',
    description: 'Administrative access to operations, employees, attendance, reports, and ID cards.',
    is_system: 1,
    is_super_admin: 0,
    perms: [
      'dashboard.view',
      'employees.view', 'employees.add', 'employees.edit', 'employees.delete',
      'attendance.view', 'attendance.add', 'attendance.edit', 'attendance.delete',
      'holidays.view', 'holidays.manage',
      'calendar.view',
      'reports.view', 'reports.pdf', 'reports.excel',
      'idcards.view', 'idcards.download', 'idcards.print',
      'company.view', 'company.edit',
      'users.view', 'users.create', 'users.edit', 'users.delete',
    ],
  },
  {
    id: 'role_hr_manager',
    name: 'HR Manager',
    slug: 'hr_manager',
    description: 'Manage employees, attendance, calendar, ID cards, and reports.',
    is_system: 1,
    is_super_admin: 0,
    perms: [
      'dashboard.view',
      'employees.view', 'employees.add', 'employees.edit',
      'attendance.view', 'attendance.add', 'attendance.edit',
      'holidays.view',
      'calendar.view',
      'reports.view', 'reports.pdf', 'reports.excel',
      'idcards.view', 'idcards.download', 'idcards.print',
      'company.view',
    ],
  },
  {
    id: 'role_attendance_manager',
    name: 'Attendance Manager',
    slug: 'attendance_manager',
    description: 'Mark and manage daily & previous-date attendance and view calendar.',
    is_system: 1,
    is_super_admin: 0,
    perms: [
      'dashboard.view',
      'employees.view',
      'attendance.view', 'attendance.add', 'attendance.edit',
      'holidays.view',
      'calendar.view',
      'reports.view',
    ],
  },
  {
    id: 'role_report_viewer',
    name: 'Report Viewer',
    slug: 'report_viewer',
    description: 'Read-only access to dashboard, calendar, and PDF/Excel attendance reports.',
    is_system: 1,
    is_super_admin: 0,
    perms: ['dashboard.view', 'calendar.view', 'holidays.view', 'reports.view', 'reports.pdf', 'reports.excel'],
  },
  {
    id: 'role_employee',
    name: 'Employee',
    slug: 'employee',
    description: 'Basic self-service view access to dashboard and calendar.',
    is_system: 1,
    is_super_admin: 0,
    perms: ['dashboard.view', 'calendar.view', 'holidays.view'],
  },
];

const PRESET_THEMES = [
  {
    id: 'theme_corporate',
    name: 'Professional Corporate',
    style_type: 'corporate',
    config: {
      fontFamily: '"Segoe UI", system-ui, -apple-system, sans-serif',
      fontSize: 14, borderRadius: 12,
      cardShadow: '0 2px 8px rgba(15, 27, 45, 0.06)',
      buttonShape: 'rounded', sidebarStyle: 'solid', headerStyle: 'solid', tableDesign: 'clean',
      colors: {
        primary: '#1d4ed8', secondary: '#475569', background: '#f3f5f9',
        sidebar: '#0f1b2d', header: '#ffffff', button: '#1d4ed8',
        text: '#16202f', accent: '#0f766e', cardBackground: '#ffffff', border: '#e3e7ee',
      },
      glass: { transparency: 0.72, blur: 14, borderTransparency: 0.35, shadowIntensity: 0.14, cardBg: 'rgba(255,255,255,0.72)' },
      neu: { lightShadow: '#ffffff', darkShadow: '#cfd8e3', distance: 6, blur: 14, mode: 'raised' },
      skeu: { texture: 'subtle-linen', gradientDepth: 18, borderStyle: 'bevel', highlightIntensity: 0.65 },
    },
  },
  {
    id: 'theme_glassmorphism',
    name: 'Glassmorphism',
    style_type: 'glassmorphism',
    config: {
      fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
      fontSize: 14, borderRadius: 16,
      cardShadow: '0 10px 32px rgba(31, 38, 135, 0.14)',
      buttonShape: 'pill', sidebarStyle: 'glass', headerStyle: 'glass', tableDesign: 'clean',
      colors: {
        primary: '#4f46e5', secondary: '#0ea5e9',
        background: 'linear-gradient(135deg, #e0e7ff 0%, #f0f9ff 50%, #fae8ff 100%)',
        sidebar: '#1e1b4b', header: 'rgba(255,255,255,0.68)', button: '#4f46e5',
        text: '#1e293b', accent: '#ec4899', cardBackground: 'rgba(255,255,255,0.72)', border: 'rgba(255,255,255,0.55)',
      },
      glass: { transparency: 0.72, blur: 16, borderTransparency: 0.55, shadowIntensity: 0.16, cardBg: 'rgba(255,255,255,0.72)' },
      neu: { lightShadow: '#ffffff', darkShadow: '#cbd5e1', distance: 6, blur: 14, mode: 'raised' },
      skeu: { texture: 'none', gradientDepth: 10, borderStyle: 'solid', highlightIntensity: 0.4 },
    },
  },
  {
    id: 'theme_neumorphism',
    name: 'Neumorphism',
    style_type: 'neumorphism',
    config: {
      fontFamily: '"Segoe UI", system-ui, sans-serif',
      fontSize: 14, borderRadius: 18,
      cardShadow: '6px 6px 14px #cdd5e0, -6px -6px 14px #ffffff',
      buttonShape: 'rounded', sidebarStyle: 'bordered', headerStyle: 'minimal', tableDesign: 'clean',
      colors: {
        primary: '#2563eb', secondary: '#64748b', background: '#e8edf3',
        sidebar: '#1e293b', header: '#e8edf3', button: '#2563eb',
        text: '#1e293b', accent: '#0d9488', cardBackground: '#e8edf3', border: '#d6dee8',
      },
      glass: { transparency: 0.9, blur: 0, borderTransparency: 0.2, shadowIntensity: 0.1, cardBg: '#e8edf3' },
      neu: { lightShadow: '#ffffff', darkShadow: '#c8d0dc', distance: 7, blur: 15, mode: 'raised' },
      skeu: { texture: 'none', gradientDepth: 12, borderStyle: 'soft', highlightIntensity: 0.5 },
    },
  },
  {
    id: 'theme_soft_ui',
    name: 'Soft UI',
    style_type: 'soft_ui',
    config: {
      fontFamily: '"Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif',
      fontSize: 14, borderRadius: 16,
      cardShadow: '0 8px 24px rgba(149, 157, 165, 0.14)',
      buttonShape: 'pill', sidebarStyle: 'solid', headerStyle: 'elevated', tableDesign: 'striped',
      colors: {
        primary: '#7c3aed', secondary: '#a855f7', background: '#f8f7ff',
        sidebar: '#2e1065', header: '#ffffff', button: '#7c3aed',
        text: '#1f1635', accent: '#ec4899', cardBackground: '#ffffff', border: '#ede9fe',
      },
      glass: { transparency: 0.92, blur: 8, borderTransparency: 0.3, shadowIntensity: 0.12, cardBg: '#ffffff' },
      neu: { lightShadow: '#ffffff', darkShadow: '#e4dff5', distance: 5, blur: 12, mode: 'raised' },
      skeu: { texture: 'none', gradientDepth: 8, borderStyle: 'soft', highlightIntensity: 0.3 },
    },
  },
  {
    id: 'theme_skeuomorphism',
    name: 'Skeuomorphism',
    style_type: 'skeuomorphism',
    config: {
      fontFamily: '"Segoe UI", Tahoma, Geneva, sans-serif',
      fontSize: 14, borderRadius: 10,
      cardShadow: '0 4px 10px rgba(0,0,0,0.14), inset 0 1px 0 rgba(255,255,255,0.85)',
      buttonShape: 'rounded', sidebarStyle: 'gradient', headerStyle: 'elevated', tableDesign: 'bordered',
      colors: {
        primary: '#1d4ed8', secondary: '#475569', background: '#e5e9f0',
        sidebar: '#1f2937', header: '#f3f4f6', button: '#1d4ed8',
        text: '#111827', accent: '#b45309', cardBackground: '#f9fafb', border: '#cbd5e1',
      },
      glass: { transparency: 1, blur: 0, borderTransparency: 0.4, shadowIntensity: 0.2, cardBg: '#f9fafb' },
      neu: { lightShadow: '#ffffff', darkShadow: '#b8c2cf', distance: 4, blur: 8, mode: 'raised' },
      skeu: { texture: 'brushed-metal', gradientDepth: 22, borderStyle: 'bevel', highlightIntensity: 0.75 },
    },
  },
  {
    id: 'theme_minimal',
    name: 'Minimal Modern',
    style_type: 'minimal_modern',
    config: {
      fontFamily: '"Inter", system-ui, sans-serif',
      fontSize: 14, borderRadius: 8, cardShadow: 'none',
      buttonShape: 'rounded', sidebarStyle: 'bordered', headerStyle: 'minimal', tableDesign: 'clean',
      colors: {
        primary: '#18181b', secondary: '#71717a', background: '#fafafa',
        sidebar: '#18181b', header: '#ffffff', button: '#18181b',
        text: '#09090b', accent: '#2563eb', cardBackground: '#ffffff', border: '#e4e4e7',
      },
      glass: { transparency: 1, blur: 0, borderTransparency: 0.2, shadowIntensity: 0, cardBg: '#ffffff' },
      neu: { lightShadow: '#ffffff', darkShadow: '#e4e4e7', distance: 2, blur: 4, mode: 'raised' },
      skeu: { texture: 'none', gradientDepth: 0, borderStyle: 'flat', highlightIntensity: 0 },
    },
  },
  {
    id: 'theme_material',
    name: 'Material Design',
    style_type: 'material_design',
    config: {
      fontFamily: '"Roboto", "Segoe UI", sans-serif',
      fontSize: 14, borderRadius: 10,
      cardShadow: '0 3px 6px rgba(0,0,0,0.10), 0 3px 6px rgba(0,0,0,0.14)',
      buttonShape: 'rounded', sidebarStyle: 'solid', headerStyle: 'elevated', tableDesign: 'clean',
      colors: {
        primary: '#1976d2', secondary: '#00897b', background: '#f5f7fa',
        sidebar: '#263238', header: '#ffffff', button: '#1976d2',
        text: '#212121', accent: '#ff6f00', cardBackground: '#ffffff', border: '#e0e0e0',
      },
      glass: { transparency: 1, blur: 0, borderTransparency: 0.2, shadowIntensity: 0.16, cardBg: '#ffffff' },
      neu: { lightShadow: '#ffffff', darkShadow: '#cfd8dc', distance: 4, blur: 8, mode: 'raised' },
      skeu: { texture: 'none', gradientDepth: 4, borderStyle: 'flat', highlightIntensity: 0.2 },
    },
  },
  {
    id: 'theme_dark',
    name: 'Dark Mode',
    style_type: 'dark_mode',
    config: {
      fontFamily: '"Segoe UI", system-ui, sans-serif',
      fontSize: 14, borderRadius: 12,
      cardShadow: '0 6px 20px rgba(0, 0, 0, 0.35)',
      buttonShape: 'rounded', sidebarStyle: 'solid', headerStyle: 'solid', tableDesign: 'clean',
      colors: {
        primary: '#3b82f6', secondary: '#64748b', background: '#0b1120',
        sidebar: '#060a14', header: '#111827', button: '#3b82f6',
        text: '#f1f5f9', accent: '#10b981', cardBackground: '#111827', border: '#1f2937',
      },
      glass: { transparency: 0.85, blur: 12, borderTransparency: 0.25, shadowIntensity: 0.35, cardBg: 'rgba(17,24,39,0.85)' },
      neu: { lightShadow: '#1e293b', darkShadow: '#030712', distance: 5, blur: 12, mode: 'raised' },
      skeu: { texture: 'none', gradientDepth: 10, borderStyle: 'solid', highlightIntensity: 0.2 },
    },
  },
  {
    id: 'theme_light',
    name: 'Light Mode',
    style_type: 'light_mode',
    config: {
      fontFamily: '"Segoe UI", system-ui, sans-serif',
      fontSize: 14, borderRadius: 12,
      cardShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
      buttonShape: 'rounded', sidebarStyle: 'bordered', headerStyle: 'solid', tableDesign: 'striped',
      colors: {
        primary: '#0284c7', secondary: '#64748b', background: '#f8fafc',
        sidebar: '#0f172a', header: '#ffffff', button: '#0284c7',
        text: '#0f172a', accent: '#059669', cardBackground: '#ffffff', border: '#e2e8f0',
      },
      glass: { transparency: 1, blur: 0, borderTransparency: 0.2, shadowIntensity: 0.05, cardBg: '#ffffff' },
      neu: { lightShadow: '#ffffff', darkShadow: '#e2e8f0', distance: 4, blur: 8, mode: 'raised' },
      skeu: { texture: 'none', gradientDepth: 0, borderStyle: 'flat', highlightIntensity: 0.1 },
    },
  },
  {
    id: 'theme_gradient',
    name: 'Gradient Theme',
    style_type: 'gradient',
    config: {
      fontFamily: '"Segoe UI", system-ui, sans-serif',
      fontSize: 14, borderRadius: 14,
      cardShadow: '0 8px 24px rgba(15, 23, 42, 0.10)',
      buttonShape: 'pill', sidebarStyle: 'gradient', headerStyle: 'glass', tableDesign: 'clean',
      colors: {
        primary: '#6366f1', secondary: '#06b6d4',
        background: 'linear-gradient(135deg, #eef2ff 0%, #ecfeff 100%)',
        sidebar: 'linear-gradient(180deg, #1e1b4b 0%, #0f172a 100%)',
        header: 'rgba(255,255,255,0.86)', button: '#6366f1',
        text: '#1e293b', accent: '#14b8a6', cardBackground: '#ffffff', border: '#dbeafe',
      },
      glass: { transparency: 0.88, blur: 10, borderTransparency: 0.4, shadowIntensity: 0.12, cardBg: 'rgba(255,255,255,0.88)' },
      neu: { lightShadow: '#ffffff', darkShadow: '#cbd5e1', distance: 5, blur: 10, mode: 'raised' },
      skeu: { texture: 'none', gradientDepth: 16, borderStyle: 'soft', highlightIntensity: 0.4 },
    },
  },
];

const DEFAULT_BRANDING = {
  appName: 'Attendance Management System',
  companyName: '',
  companyLogo: '',
  loginLogo: '',
  favicon: '',
  companyAddress: '',
  headerText: 'Enterprise Workforce & Attendance Portal',
  footerText: '© Attendance Management System. All rights reserved.',
  welcomeText: "Welcome back! Here is today's workforce attendance overview.",
  idCardColor: '#1d4ed8',
};

const DEFAULT_COLORS = {
  primary: '#1d4ed8',
  secondary: '#475569',
  background: '#f3f5f9',
  sidebar: '#0f1b2d',
  header: '#ffffff',
  button: '#1d4ed8',
  text: '#16202f',
  accent: '#0f766e',
  cardBackground: '#ffffff',
  border: '#e3e7ee',
};

const DEFAULT_LOGIN_CONFIG = {
  background: 'linear-gradient(160deg, #0f1b2d, #1d4ed8)',
  backgroundImage: '',
  cardDesign: 'elevated',
  logo: '',
  appName: 'Attendance Management',
  welcomeHeading: 'Sign in',
  description: 'Track employees, attendance, leave, reports and ID cards in one place.',
  buttonColor: '#1d4ed8',
  inputStyle: 'outlined',
  styleMode: 'light',
};

const DEFAULT_MENU_CONFIG = [
  { key: 'dashboard', label: 'Dashboard', icon: 'dashboard', order: 1, enabled: true, perm: 'dashboard.view', roles: ['super_admin', 'admin', 'hr_manager', 'attendance_manager', 'report_viewer', 'employee'] },
  { key: 'employees', label: 'Employees', icon: 'employees', order: 2, enabled: true, perm: 'employees.view', roles: ['super_admin', 'admin', 'hr_manager', 'attendance_manager'] },
  { key: 'attendance', label: 'Attendance', icon: 'attendance', order: 3, enabled: true, perm: 'attendance.view', roles: ['super_admin', 'admin', 'hr_manager', 'attendance_manager'] },
  { key: 'calendar', label: 'Calendar', icon: 'calendar', order: 4, enabled: true, perm: 'calendar.view', roles: ['super_admin', 'admin', 'hr_manager', 'attendance_manager', 'report_viewer', 'employee'] },
  { key: 'reports', label: 'Reports', icon: 'reports', order: 5, enabled: true, perm: 'reports.view', roles: ['super_admin', 'admin', 'hr_manager', 'attendance_manager', 'report_viewer'] },
  { key: 'company', label: 'Company details', icon: 'company', order: 6, enabled: true, perm: 'company.view', roles: ['super_admin', 'admin', 'hr_manager'] },
  { key: 'idcards', label: 'ID cards', icon: 'idcards', order: 7, enabled: true, perm: 'idcards.view', roles: ['super_admin', 'admin', 'hr_manager'] },
  { key: 'superadmin', label: 'Super Admin Panel', icon: 'shield', order: 8, enabled: true, perm: 'superadmin.access', roles: ['super_admin'] },
];

const DEFAULT_SYSTEM_CONFIG = {
  defaultInTime: '09:00',
  defaultOutTime: '18:00',
  dateFormat: 'YYYY-MM-DD',
  enableActivityLogs: true,
};

export async function seedDefaults(db) {
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const permCol = db.collection('permissions');
  if (PERMISSIONS.length) {
    await permCol.bulkWrite(
      PERMISSIONS.map(([id, key, moduleName, action, label, sort_order]) => ({
        updateOne: {
          filter: { key },
          update: {
            $set: { module: moduleName, action, label, sort_order },
            $setOnInsert: { id, key },
          },
          upsert: true,
        },
      }))
    );
  }

  const allPerms = await permCol.find({}, { projection: { _id: 0, id: 1, key: 1 } }).toArray();
  const permIdByKey = new Map(allPerms.map((r) => [r.key, r.id]));

  const rolesCol = db.collection('roles');
  if (ROLES.length) {
    await rolesCol.bulkWrite(
      ROLES.map((r) => ({
        updateOne: {
          filter: { slug: r.slug },
          update: {
            $setOnInsert: {
              id: r.id,
              name: r.name,
              slug: r.slug,
              description: r.description,
              is_system: r.is_system,
              is_super_admin: r.is_super_admin,
              created_at: nowStr,
              updated_at: nowStr,
            },
          },
          upsert: true,
        },
      }))
    );
  }

  const rpCol = db.collection('role_permissions');
  const existingRoles = await rolesCol.find({}, { projection: { _id: 0, id: 1, slug: 1, is_super_admin: 1 } }).toArray();
  const roleBySlug = new Map(existingRoles.map((r) => [r.slug, r]));
  const rpOps = [];

  for (const r of ROLES) {
    const dbRole = roleBySlug.get(r.slug);
    if (!dbRole) continue;
    const rpCount = await rpCol.countDocuments({ role_id: dbRole.id });
    if (rpCount === 0 || dbRole.is_super_admin === 1 || dbRole.is_super_admin === true) {
      for (const k of r.perms) {
        const pid = permIdByKey.get(k);
        if (pid) {
          rpOps.push({
            updateOne: {
              filter: { role_id: dbRole.id, permission_id: pid },
              update: { $setOnInsert: { role_id: dbRole.id, permission_id: pid } },
              upsert: true,
            },
          });
        }
      }
    } else {
      // Non-destructively ensure new permissions are added to existing default roles
      const newPermKeys = dbRole.slug === 'admin'
        ? ['holidays.view', 'holidays.manage', 'users.view', 'users.create', 'users.edit', 'users.delete']
        : ['holidays.view'];
      for (const k of newPermKeys) {
        if (!r.perms.includes(k)) continue;
        const pid = permIdByKey.get(k);
        if (pid) {
          rpOps.push({
            updateOne: {
              filter: { role_id: dbRole.id, permission_id: pid },
              update: { $setOnInsert: { role_id: dbRole.id, permission_id: pid } },
              upsert: true,
            },
          });
        }
      }
    }
  }
  if (rpOps.length) {
    await rpCol.bulkWrite(rpOps);
  }

  const themesCol = db.collection('themes');
  if (PRESET_THEMES.length) {
    await themesCol.bulkWrite(
      PRESET_THEMES.map((t) => ({
        updateOne: {
          filter: { id: t.id },
          update: {
            $setOnInsert: {
              id: t.id,
              name: t.name,
              style_type: t.style_type,
              is_preset: 1,
              config: t.config,
              created_by: null,
              created_at: nowStr,
              updated_at: nowStr,
            },
          },
          upsert: true,
        },
      }))
    );
  }

  await db.collection('app_settings').updateOne(
    { id: 'global' },
    {
      $setOnInsert: {
        id: 'global',
        branding: DEFAULT_BRANDING,
        colors: DEFAULT_COLORS,
        login_config: DEFAULT_LOGIN_CONFIG,
        menu_config: DEFAULT_MENU_CONFIG,
        system_config: DEFAULT_SYSTEM_CONFIG,
        active_theme_id: 'theme_corporate',
        updated_at: nowStr,
        updated_by: null,
      },
    },
    { upsert: true }
  );

  // Non-destructive backfill: map existing employees & unassigned Users to their assigned Admin
  const adminRole = roleBySlug.get('admin');
  if (adminRole) {
    const adminUserRoleDocs = await db.collection('user_roles').find({ role_id: adminRole.id }, { projection: { _id: 0, user_id: 1 } }).toArray();
    const adminIds = adminUserRoleDocs.map((r) => r.user_id);
    if (adminIds.length) {
      const admins = await db.collection('users')
        .find({ id: { $in: adminIds }, status: 'active', is_super_admin: { $nin: [1, true] } }, { projection: { _id: 0, id: 1, assigned_site: 1 } })
        .toArray();
      const adminIdSet = new Set(admins.map((a) => a.id));
      const adminBySite = new Map();
      for (const a of admins) {
        const key = String(a.assigned_site || '').trim().toLowerCase();
        if (key && !adminBySite.has(key)) adminBySite.set(key, a.id);
      }
      const singleActiveAdminId = admins.length === 1 ? admins[0].id : '';

      // 1. Backfill unassigned employees -> owner_admin_id
      const unmappedEmps = await db.collection('employees')
        .find(
          { $or: [{ owner_admin_id: { $exists: false } }, { owner_admin_id: null }, { owner_admin_id: '' }] },
          { projection: { _id: 0, id: 1, site: 1 } }
        )
        .toArray();

      const allocRows = await db.collection('user_employee_allocations')
        .find({ user_id: { $in: adminIds } }, { projection: { _id: 0, user_id: 1, employee_id: 1 } })
        .toArray();
      const adminByEmpId = new Map();
      for (const al of allocRows) {
        if (adminIdSet.has(al.user_id) && !adminByEmpId.has(al.employee_id)) {
          adminByEmpId.set(al.employee_id, al.user_id);
        }
      }

      if (unmappedEmps.length) {
        const empOps = [];
        for (const emp of unmappedEmps) {
          const matchedAdminId =
            adminByEmpId.get(emp.id) ||
            adminBySite.get(String(emp.site || '').trim().toLowerCase()) ||
            singleActiveAdminId ||
            '';
          if (matchedAdminId) {
            empOps.push({
              updateOne: {
                filter: { id: emp.id },
                update: { $set: { owner_admin_id: matchedAdminId } },
              },
            });
          }
        }
        if (empOps.length) {
          await db.collection('employees').bulkWrite(empOps);
        }
      }

      // 2. Backfill existing unassigned non-Admin, non-Super-Admin Users -> owner_admin_id
      const saRole = roleBySlug.get('super_admin');
      const saRoleUsers = saRole
        ? await db.collection('user_roles').find({ role_id: saRole.id }, { projection: { _id: 0, user_id: 1 } }).toArray()
        : [];
      const excludeUserIds = new Set([...adminIds, ...saRoleUsers.map((r) => r.user_id)]);

      const unmappedUsers = await db.collection('users')
        .find(
          {
            is_super_admin: { $nin: [1, true] },
            id: { $nin: [...excludeUserIds] },
            $or: [{ owner_admin_id: { $exists: false } }, { owner_admin_id: null }, { owner_admin_id: '' }],
          },
          { projection: { _id: 0, id: 1, assigned_site: 1, employee_id: 1 } }
        )
        .toArray();

      if (unmappedUsers.length) {
        const allUserAllocs = await db.collection('user_employee_allocations')
          .find({ user_id: { $in: unmappedUsers.map((u) => u.id) } }, { projection: { _id: 0, user_id: 1, employee_id: 1 } })
          .toArray();
        const empIdsByUser = new Map();
        for (const al of allUserAllocs) {
          if (!empIdsByUser.has(al.user_id)) empIdsByUser.set(al.user_id, []);
          empIdsByUser.get(al.user_id).push(al.employee_id);
        }

        const userOps = [];
        for (const u of unmappedUsers) {
          let ownerId = adminBySite.get(String(u.assigned_site || '').trim().toLowerCase()) || '';
          if (!ownerId && u.employee_id && adminByEmpId.has(u.employee_id)) {
            ownerId = adminByEmpId.get(u.employee_id);
          }
          if (!ownerId) {
            const uEmps = empIdsByUser.get(u.id) || [];
            const hit = uEmps.find((eid) => adminByEmpId.has(eid));
            if (hit) ownerId = adminByEmpId.get(hit);
          }
          if (!ownerId && singleActiveAdminId) {
            ownerId = singleActiveAdminId;
          }
          if (ownerId) {
            userOps.push({
              updateOne: {
                filter: { id: u.id },
                update: { $set: { owner_admin_id: ownerId } },
              },
            });
          }
        }
        if (userOps.length) {
          await db.collection('users').bulkWrite(userOps);
          console.log(`[Migration] Mapped ${userOps.length} existing user(s) to their assigned Admin.`);
        }
      }
    }
  }
}

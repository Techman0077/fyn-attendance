export const DEFAULT_BRANDING = {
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

export const DEFAULT_COLORS = {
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

export const DEFAULT_LOGIN_CONFIG = {
  background: 'linear-gradient(160deg, #0f1b2d, #1d4ed8)',
  backgroundImage: '',
  cardDesign: 'elevated', // elevated | glass | flat | neumorphic
  logo: '',
  appName: 'Attendance Management',
  welcomeHeading: 'Sign in',
  description: 'Track employees, attendance, leave, reports and ID cards in one place.',
  buttonColor: '#1d4ed8',
  inputStyle: 'outlined', // outlined | filled | underlined
  styleMode: 'light', // light | dark
};

export const DEFAULT_MENU_CONFIG = [
  { key: 'dashboard', label: 'Dashboard', icon: 'dashboard', order: 1, enabled: true, perm: 'dashboard.view', roles: ['super_admin', 'admin', 'hr_manager', 'attendance_manager', 'report_viewer', 'employee'] },
  { key: 'employees', label: 'Employees', icon: 'employees', order: 2, enabled: true, perm: 'employees.view', roles: ['super_admin', 'admin', 'hr_manager', 'attendance_manager'] },
  { key: 'attendance', label: 'Attendance', icon: 'attendance', order: 3, enabled: true, perm: 'attendance.view', roles: ['super_admin', 'admin', 'hr_manager', 'attendance_manager'] },
  { key: 'calendar', label: 'Calendar', icon: 'calendar', order: 4, enabled: true, perm: 'calendar.view', roles: ['super_admin', 'admin', 'hr_manager', 'attendance_manager', 'report_viewer', 'employee'] },
  { key: 'reports', label: 'Reports', icon: 'reports', order: 5, enabled: true, perm: 'reports.view', roles: ['super_admin', 'admin', 'hr_manager', 'attendance_manager', 'report_viewer'] },
  { key: 'company', label: 'Company details', icon: 'company', order: 6, enabled: true, perm: 'company.view', roles: ['super_admin', 'admin', 'hr_manager'] },
  { key: 'idcards', label: 'ID cards', icon: 'idcards', order: 7, enabled: true, perm: 'idcards.view', roles: ['super_admin', 'admin', 'hr_manager'] },
  { key: 'users', label: 'Manage My Users', icon: 'employees', order: 8, enabled: true, perm: 'users.view', roles: ['admin'] },
  { key: 'superadmin', label: 'Super Admin Panel', icon: 'shield', order: 9, enabled: true, perm: 'superadmin.access', roles: ['super_admin'] },
];

export const DEFAULT_SYSTEM_CONFIG = {
  defaultInTime: '09:00',
  defaultOutTime: '18:00',
  dateFormat: 'YYYY-MM-DD',
  enableActivityLogs: true,
};

export const FONT_OPTIONS = [
  '"Segoe UI", system-ui, -apple-system, sans-serif',
  '"Inter", "Segoe UI", system-ui, sans-serif',
  '"Roboto", "Segoe UI", sans-serif',
  '"Plus Jakarta Sans", "Segoe UI", sans-serif',
  '"Georgia", serif',
  '"Consolas", monospace',
];

export const THEME_STYLE_OPTIONS = [
  { value: 'corporate', label: 'Professional Corporate Theme' },
  { value: 'glassmorphism', label: 'Glassmorphism' },
  { value: 'neumorphism', label: 'Neumorphism' },
  { value: 'soft_ui', label: 'Soft UI' },
  { value: 'skeuomorphism', label: 'Skeuomorphism' },
  { value: 'minimal_modern', label: 'Minimal Modern' },
  { value: 'material_design', label: 'Material Design' },
  { value: 'dark_mode', label: 'Dark Mode' },
  { value: 'light_mode', label: 'Light Mode' },
  { value: 'gradient', label: 'Gradient Theme' },
];

export const DEFAULT_THEME_CONFIG = {
  fontFamily: '"Segoe UI", system-ui, -apple-system, sans-serif',
  fontSize: 14,
  borderRadius: 12,
  cardShadow: '0 2px 8px rgba(15, 27, 45, 0.06)',
  buttonShape: 'rounded', // rounded | pill | square
  sidebarStyle: 'solid', // solid | glass | gradient | bordered
  headerStyle: 'solid', // solid | glass | elevated | minimal
  tableDesign: 'clean', // clean | striped | bordered | compact
  colors: { ...DEFAULT_COLORS },
  glass: {
    transparency: 0.72,
    blur: 14,
    borderTransparency: 0.4,
    shadowIntensity: 0.14,
    cardBg: 'rgba(255,255,255,0.72)',
  },
  neu: {
    lightShadow: '#ffffff',
    darkShadow: '#cfd8e3',
    distance: 6,
    blur: 14,
    mode: 'raised', // raised | inset
  },
  skeu: {
    texture: 'subtle-linen', // none | subtle-linen | brushed-metal
    gradientDepth: 18,
    borderStyle: 'bevel', // flat | solid | soft | bevel
    highlightIntensity: 0.65,
  },
};

export function hexToRgba(hex, alpha = 1) {
  if (!hex || typeof hex !== 'string') return `rgba(255,255,255,${alpha})`;
  if (hex.startsWith('rgb') || hex.startsWith('linear-gradient')) return hex;
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return `rgba(255,255,255,${alpha})`;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function isColorDark(colorStr) {
  if (!colorStr || typeof colorStr !== 'string') return false;
  const s = colorStr.trim();
  const hexMatch = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/.exec(s);
  let r; let g; let b;
  if (hexMatch) {
    let h = hexMatch[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
  } else {
    const rgbMatch = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
    if (!rgbMatch) return false;
    r = Number(rgbMatch[1]);
    g = Number(rgbMatch[2]);
    b = Number(rgbMatch[3]);
  }
  // Perceived luminance formula
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.48;
}

export function applyThemeAndSettings(branding = {}, colors = {}, theme = null) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const cfg = theme?.config ? { ...DEFAULT_THEME_CONFIG, ...theme.config } : DEFAULT_THEME_CONFIG;
  const styleType = theme?.style_type || 'corporate';
  const mergedColors = { ...DEFAULT_COLORS, ...(cfg.colors || {}), ...(colors || {}) };

  root.style.setProperty('--pri', mergedColors.primary || '#1d4ed8');
  root.style.setProperty('--sec', mergedColors.secondary || '#475569');
  root.style.setProperty('--bg', mergedColors.background || '#f3f5f9');
  root.style.setProperty('--side', mergedColors.sidebar || '#0f1b2d');
  root.style.setProperty('--header-bg', mergedColors.header || '#ffffff');
  root.style.setProperty('--btn-bg', mergedColors.button || mergedColors.primary || '#1d4ed8');
  root.style.setProperty('--ink', mergedColors.text || '#16202f');
  root.style.setProperty('--accent', mergedColors.accent || '#0f766e');
  root.style.setProperty('--card', mergedColors.cardBackground || '#ffffff');
  root.style.setProperty('--line', mergedColors.border || '#e3e7ee');

  // Detect dark theme reliably via style_type or actual background/card luminance
  const isDark =
    styleType === 'dark_mode' ||
    isColorDark(mergedColors.background) ||
    isColorDark(mergedColors.cardBackground);

  root.style.setProperty('color-scheme', isDark ? 'dark' : 'light');
  root.style.setProperty('--mute', isDark ? '#94a3b8' : '#667085');
  root.style.setProperty('--surface-alt', isDark ? '#1e293b' : '#f7f9fc');
  root.style.setProperty('--input-bg', isDark ? '#0f172a' : (mergedColors.cardBackground || '#ffffff'));
  root.style.setProperty('--ph-bg', isDark ? '#1e293b' : '#e6e9f0');
  root.style.setProperty('--future-bg', isDark ? '#1e293b' : '#eef1f6');
  root.style.setProperty('--future-fg', isDark ? '#cbd5e1' : '#475467');
  root.style.setProperty('--badge-soft-bg', isDark ? 'rgba(59, 130, 246, 0.18)' : '#eff6ff');
  root.style.setProperty('--badge-soft-fg', isDark ? '#93c5fd' : (mergedColors.primary || '#1d4ed8'));
  root.style.setProperty('--badge-soft-bd', isDark ? 'rgba(59, 130, 246, 0.4)' : '#bfdbfe');
  root.style.setProperty('--alert-bg', isDark ? 'rgba(220, 38, 38, 0.16)' : '#fef3f2');
  root.style.setProperty('--alert-fg', isDark ? '#fca5a5' : '#b42318');
  root.style.setProperty('--alert-bd', isDark ? 'rgba(248, 113, 113, 0.4)' : '#fecdca');
  root.style.setProperty('--info-bg', isDark ? 'rgba(59, 130, 246, 0.16)' : '#eff6ff');
  root.style.setProperty('--info-fg', isDark ? '#93c5fd' : '#1e40af');
  root.style.setProperty('--info-bd', isDark ? 'rgba(96, 165, 250, 0.4)' : '#bfdbfe');
  root.style.setProperty('--ok-bg', isDark ? 'rgba(22, 163, 74, 0.16)' : '#ecfdf3');
  root.style.setProperty('--ok-fg', isDark ? '#86efac' : '#067647');
  root.style.setProperty('--ok-bd', isDark ? 'rgba(74, 222, 128, 0.4)' : '#abefc6');
  root.style.setProperty('--pending-bg', isDark ? 'rgba(217, 119, 6, 0.18)' : '#fffbeb');
  root.style.setProperty('--pending-fg', isDark ? '#fcd34d' : '#92400e');
  root.style.setProperty('--pending-bd', isDark ? 'rgba(251, 191, 36, 0.4)' : '#fcd34d');
  root.setAttribute('data-color-mode', isDark ? 'dark' : 'light');

  root.style.setProperty('--font-main', cfg.fontFamily || DEFAULT_THEME_CONFIG.fontFamily);
  root.style.setProperty('--font-size', `${Number(cfg.fontSize || 14)}px`);
  root.style.setProperty('--radius', `${Number(cfg.borderRadius ?? 12)}px`);

  const glass = { ...DEFAULT_THEME_CONFIG.glass, ...(cfg.glass || {}) };
  const neu = { ...DEFAULT_THEME_CONFIG.neu, ...(cfg.neu || {}) };
  const skeu = { ...DEFAULT_THEME_CONFIG.skeu, ...(cfg.skeu || {}) };

  let effectiveShadow = cfg.cardShadow || '0 2px 8px rgba(15, 27, 45, 0.06)';
  let effectiveCardBg = mergedColors.cardBackground || '#ffffff';
  let effectiveBorder = `1px solid ${mergedColors.border || '#e3e7ee'}`;

  if (styleType === 'glassmorphism') {
    effectiveCardBg = glass.cardBg || (isDark ? `rgba(17,24,39,${glass.transparency})` : `rgba(255,255,255,${glass.transparency})`);
    effectiveShadow = `0 10px 32px rgba(15, 23, 42, ${glass.shadowIntensity})`;
    effectiveBorder = `1px solid rgba(255, 255, 255, ${glass.borderTransparency})`;
    root.style.setProperty('--glass-blur', `${Number(glass.blur ?? 14)}px`);
  } else if (styleType === 'neumorphism') {
    const d = Number(neu.distance ?? 6);
    const b = Number(neu.blur ?? 14);
    const inset = neu.mode === 'inset' ? 'inset ' : '';
    effectiveShadow = `${inset}${d}px ${d}px ${b}px ${neu.darkShadow}, ${inset}-${d}px -${d}px ${b}px ${neu.lightShadow}`;
    effectiveBorder = '1px solid transparent';
    root.style.setProperty('--glass-blur', '0px');
  } else if (styleType === 'skeuomorphism') {
    const hi = Number(skeu.highlightIntensity ?? 0.65);
    const depth = Number(skeu.gradientDepth ?? 18);
    effectiveShadow = `0 4px ${Math.max(6, depth / 2)}px rgba(0,0,0,0.16), inset 0 1px 0 rgba(255,255,255,${hi})`;
    effectiveBorder = skeu.borderStyle === 'bevel' ? `2px solid ${mergedColors.border || '#cbd5e1'}` : effectiveBorder;
    root.style.setProperty('--glass-blur', '0px');
  } else {
    root.style.setProperty('--glass-blur', '0px');
  }

  root.style.setProperty('--card-bg-eff', effectiveCardBg);
  root.style.setProperty('--card-shadow-eff', effectiveShadow);
  root.style.setProperty('--card-border-eff', effectiveBorder);

  root.setAttribute('data-theme-style', styleType);
  root.setAttribute('data-btn-shape', cfg.buttonShape || 'rounded');
  root.setAttribute('data-sidebar-style', cfg.sidebarStyle || 'solid');
  root.setAttribute('data-header-style', cfg.headerStyle || 'solid');
  root.setAttribute('data-table-design', cfg.tableDesign || 'clean');

  // Branding: Page Title and Favicon
  if (branding?.appName) {
    document.title = branding.appName;
  }
  if (branding?.favicon) {
    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = branding.favicon;
  }
}

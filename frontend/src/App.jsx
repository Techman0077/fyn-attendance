import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  getAuthToken,
  setAuthToken,
  checkBackendHealth,
  fetchPublicBootstrap,
  fetchMyAccess,
  fetchAppSettingsAndThemes,
  fetchEmployees,
  fetchAttendance,
  fetchHolidays,
  updateAppSettings,
  uploadImageAsset,
  resolveAssetUrl,
  signOutUser,
  subscribeConnectionStatus,
} from './lib/api.js';
import { HEALTH_RETRY_DELAYS_MS } from './lib/apiConfig.js';
import { hasPerm } from './lib/permissions.js';
import {
  DEFAULT_BRANDING,
  DEFAULT_COLORS,
  DEFAULT_LOGIN_CONFIG,
  DEFAULT_MENU_CONFIG,
  DEFAULT_SYSTEM_CONFIG,
  applyThemeAndSettings,
} from './lib/themes.js';
import Login from './components/Login.jsx';
import Dashboard from './components/Dashboard.jsx';
import Employees from './components/Employees.jsx';
import Attendance from './components/Attendance.jsx';
import CalendarView from './components/CalendarView.jsx';
import Reports from './components/Reports.jsx';
import Company from './components/Company.jsx';
import IdCards from './components/IdCards.jsx';
import SuperAdminPanel from './components/SuperAdminPanel.jsx';
import AdminUsersPage from './components/AdminUsersPage.jsx';
import ChangePasswordModal from './components/ChangePasswordModal.jsx';
import PublicQrView from './components/PublicQrView.jsx';
import { KeyIcon, MenuIcon, CloseIcon, HamburgerIcon } from './components/Icons.jsx';

function readQrTokenParam() {
  if (typeof window === 'undefined') return '';
  try {
    return new URLSearchParams(window.location.search).get('qr') || '';
  } catch {
    return '';
  }
}

function readHashRoute() {
  if (typeof window === 'undefined') return 'dashboard';
  const h = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  return h || 'dashboard';
}

export default function App() {
  const qrToken = useMemo(readQrTokenParam, []);
  const [booting, setBooting] = useState(() => Boolean(getAuthToken()));
  const [access, setAccess] = useState(null);
  const [authError, setAuthError] = useState('');

  const [employees, setEmployees] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [themes, setThemes] = useState([]);
  const [previewTheme, setPreviewTheme] = useState(null);

  const [settings, setSettings] = useState({
    branding: DEFAULT_BRANDING,
    colors: DEFAULT_COLORS,
    login_config: DEFAULT_LOGIN_CONFIG,
    menu_config: DEFAULT_MENU_CONFIG,
    system_config: DEFAULT_SYSTEM_CONFIG,
    active_theme_id: null,
  });
  const [publicBootstrap, setPublicBootstrap] = useState({
    ok: true,
    error: '',
    branding: DEFAULT_BRANDING,
    colors: DEFAULT_COLORS,
    login_config: DEFAULT_LOGIN_CONFIG,
    active_theme: null,
  });

  const [page, setPage] = useState(readHashRoute);
  const [open, setOpen] = useState(false);
  const [showPwModal, setShowPwModal] = useState(false);
  const [connStatus, setConnStatus] = useState('checking'); // 'checking' | 'ok' | 'waking' | 'offline' | 'network_offline'
  const wakeActiveRef = useRef(false);
  const wakeAbortRef = useRef(null);
  const lastHealthOkAtRef = useRef(0);
  const workspaceLoadRef = useRef(null);
  const mountedRef = useRef(true);
  const accessRef = useRef(null);

  useEffect(() => {
    accessRef.current = access;
  }, [access]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      wakeAbortRef.current?.abort();
    };
  }, []);

  const loadAuthenticatedWorkspace = useCallback(async (knownAccess = null) => {
    // Deduplicate concurrent workspace loads triggered by login + health recovery
    if (workspaceLoadRef.current) return workspaceLoadRef.current;

    const promise = (async () => {
      try {
        const myAccess = knownAccess || (await fetchMyAccess());
        if (!myAccess?.profile || myAccess.profile.status !== 'active') {
          setAuthToken('');
          setAccess(null);
          setAuthError('Your account is inactive or no longer exists. Contact the Super Admin.');
          return { ok: false, kind: 'auth' };
        }
        setAccess(myAccess);
        setAuthError('');
        setConnStatus('ok');

        // Progressive non-blocking load: update each dashboard section as soon as its API resolves
        const settingsTask = fetchAppSettingsAndThemes()
          .then(({ settings: loadedSettings, themes: loadedThemes }) => {
            if (!mountedRef.current) return;
            setSettings(loadedSettings);
            setThemes(loadedThemes);
            const nextTheme = loadedSettings.active_theme_id
              ? loadedThemes.find((t) => t.id === loadedSettings.active_theme_id) || null
              : null;
            setPublicBootstrap({
              ok: true,
              error: '',
              branding: loadedSettings.branding,
              colors: loadedSettings.colors,
              login_config: loadedSettings.login_config,
              active_theme_id: loadedSettings.active_theme_id,
              active_theme: nextTheme,
            });
          })
          .catch(() => {});

        const empTask = fetchEmployees()
          .then((emps) => { if (mountedRef.current) setEmployees(emps); })
          .catch(() => {});

        const attTask = fetchAttendance()
          .then((atts) => { if (mountedRef.current) setAttendance(atts); })
          .catch(() => {});

        const holTask = fetchHolidays()
          .then((hols) => { if (mountedRef.current) setHolidays(hols); })
          .catch(() => {});

        await Promise.allSettled([settingsTask, empTask, attTask, holTask]);
        return { ok: true };
      } catch (error) {
        if (error?.status === 401 || error?.status === 403) {
          // Real auth failure: clear session cleanly
          setAuthToken('');
          setAccess(null);
          setAuthError(error?.message || 'Session expired. Please sign in again.');
          return { ok: false, kind: 'auth' };
        }
        // Temporary connection/server issue: NEVER wipe the user's JWT token or force logout!
        if (error?.kind === 'offline') {
          setConnStatus('network_offline');
        } else {
          setConnStatus('offline');
        }
        setAuthError('');
        return { ok: false, kind: error?.kind || 'server_down' };
      } finally {
        workspaceLoadRef.current = null;
      }
    })();

    workspaceLoadRef.current = promise;
    return promise;
  }, []);

  const runHealthCheck = useCallback(async ({ manual = false } = {}) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      wakeAbortRef.current?.abort();
      setConnStatus('network_offline');
      return;
    }
    if (!manual && wakeActiveRef.current) return;
    // Prevent repeated health-check bursts right after a confirmed healthy response
    if (!manual && Date.now() - lastHealthOkAtRef.current < 10000) return;

    // Cancel any previous check so manual Retry always runs immediately
    wakeAbortRef.current?.abort();
    const controller = new AbortController();
    wakeAbortRef.current = controller;
    wakeActiveRef.current = true;
    setConnStatus(manual ? 'checking' : 'waking');

    const delays = manual ? [0] : [0, ...HEALTH_RETRY_DELAYS_MS];
    try {
      for (let i = 0; i < delays.length; i++) {
        if (!mountedRef.current || controller.signal.aborted) return;
        if (delays[i] > 0) {
          await new Promise((resolve) => {
            const t = setTimeout(resolve, delays[i]);
            controller.signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
          });
          if (!mountedRef.current || controller.signal.aborted) return;
        }

        const health = await checkBackendHealth({ signal: controller.signal });
        if (!mountedRef.current || controller.signal.aborted || health.aborted) return;

        if (health.ok) {
          lastHealthOkAtRef.current = Date.now();
          setConnStatus('ok');
          const token = getAuthToken();
          if (token && !accessRef.current) {
            await loadAuthenticatedWorkspace();
          } else if (!token) {
            const fresh = await fetchPublicBootstrap({ signal: controller.signal });
            if (mountedRef.current && fresh.ok) {
              setPublicBootstrap(fresh);
            }
          }
          return;
        }

        if (health.kind === 'offline') {
          setConnStatus('network_offline');
          return;
        }
      }
      if (mountedRef.current && !controller.signal.aborted) {
        setConnStatus('offline');
      }
    } catch {
      if (mountedRef.current && !controller.signal.aborted) {
        setConnStatus('offline');
      }
    } finally {
      if (wakeAbortRef.current === controller) {
        wakeActiveRef.current = false;
      }
    }
  }, [loadAuthenticatedWorkspace]);

  // Listen to global API connection events so normal-usage blips auto-recover without logging out or losing form state
  useEffect(() => {
    const unsubscribe = subscribeConnectionStatus((status) => {
      if (!mountedRef.current) return;
      if (status === 'ok') {
        lastHealthOkAtRef.current = Date.now();
        wakeAbortRef.current?.abort();
        wakeActiveRef.current = false;
        setConnStatus('ok');
      } else if (status === 'network_offline') {
        wakeAbortRef.current?.abort();
        setConnStatus('network_offline');
      } else if (status === 'reconnecting') {
        if (Date.now() - lastHealthOkAtRef.current >= 10000) {
          setConnStatus((prev) => (prev === 'network_offline' ? prev : 'waking'));
          runHealthCheck({ manual: false });
        }
      }
    });
    return unsubscribe;
  }, [runHealthCheck]);

  // Automatic recovery when internet returns or tab goes offline
  useEffect(() => {
    const onOffline = () => {
      wakeAbortRef.current?.abort();
      setConnStatus('network_offline');
    };
    const onOnline = () => {
      runHealthCheck({ manual: false });
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [runHealthCheck]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function init() {
      const token = getAuthToken();

      // If no saved session, show Login page immediately and run a 15s max health check without blocking user input
      if (!token) {
        if (active) setBooting(false);
        await runHealthCheck();
        return;
      }

      // With saved session, skip duplicate public bootstrap fetch and load workspace directly
      const ws = await loadAuthenticatedWorkspace();
      if (!active) return;
      if (!ws.ok) {
        if (ws.kind === 'auth') {
          const pub = await fetchPublicBootstrap({ signal: controller.signal });
          if (active && pub.ok) setPublicBootstrap(pub);
        } else if (ws.kind === 'offline') {
          setConnStatus('network_offline');
        } else {
          // Transient blip or Render redeploy: keep JWT intact and auto-recover in background
          setConnStatus('waking');
          runHealthCheck({ manual: false });
        }
      }
      setBooting(false);
    }

    init();
    return () => {
      active = false;
      controller.abort();
    };
  }, [loadAuthenticatedWorkspace, runHealthCheck]);

  const activeTheme = useMemo(() => {
    if (previewTheme) return previewTheme;
    if (settings.active_theme_id && themes.length) {
      return themes.find((t) => t.id === settings.active_theme_id) || null;
    }
    return publicBootstrap.active_theme || null;
  }, [previewTheme, settings.active_theme_id, themes, publicBootstrap.active_theme]);

  useEffect(() => {
    if (access) {
      const effectiveColors = previewTheme?.config?.colors || settings.colors;
      applyThemeAndSettings(settings.branding, effectiveColors, activeTheme);
    } else {
      applyThemeAndSettings(publicBootstrap.branding, publicBootstrap.colors, publicBootstrap.active_theme);
    }
  }, [access, settings, activeTheme, previewTheme, publicBootstrap]);

  const visibleMenu = useMemo(() => {
    if (!access) return [];
    const roleSlug = access.role?.slug || '';
    const isAdminUser = Boolean(!access.is_super_admin && (access.is_admin || roleSlug === 'admin'));
    const menuSrc = Array.isArray(settings.menu_config) && settings.menu_config.length
      ? settings.menu_config
      : DEFAULT_MENU_CONFIG;

    const list = [...menuSrc].sort((a, b) => (a.order || 0) - (b.order || 0));

    // Ensure Admin always sees dedicated Manage My Users menu (even with legacy saved menu_config)
    if (isAdminUser && !list.some((m) => m.key === 'users')) {
      list.push({
        key: 'users',
        label: 'Manage My Users',
        icon: 'employees',
        order: 8,
        enabled: true,
        perm: 'users.view',
        roles: ['admin'],
      });
    }

    return list.map((item) =>
      item.key === 'users' ? { ...item, label: 'Manage My Users' } : item
    ).filter((item) => {
      // STRICT VISIBILITY: Super Admin Panel is NEVER visible to Admin or normal Users
      if (item.key === 'superadmin') return Boolean(access.is_super_admin);
      if (item.key === 'users') return isAdminUser && hasPerm(access, 'users.view');
      if (!item.enabled) return false;
      if (!hasPerm(access, item.perm)) return false;
      if (access.is_super_admin) return true;
      if (Array.isArray(item.roles) && item.roles.length > 0 && roleSlug) {
        return item.roles.includes(roleSlug);
      }
      return true;
    });
  }, [access, settings.menu_config]);

  useEffect(() => {
    const onHashChange = () => setPage(readHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!access) return;
    const allowedKeys = new Set(visibleMenu.map((m) => m.key));
    if (!allowedKeys.has(page)) {
      const fallback = visibleMenu[0]?.key || 'dashboard';
      if (fallback !== page) {
        setPage(fallback);
        window.location.hash = `#${fallback}`;
      }
    }
  }, [access, page, visibleMenu]);

  const navigate = (key) => {
    setPage(key);
    window.location.hash = `#${key}`;
    setOpen(false);
  };

  const company = useMemo(
    () => ({
      name: settings.branding?.companyName || '',
      color: settings.branding?.idCardColor || '#1d4ed8',
      logo: resolveAssetUrl(settings.branding?.companyLogo || ''),
      address: settings.branding?.companyAddress || '',
    }),
    [settings.branding]
  );

  const handleSaveCompany = async (nextCompany) => {
    let logoVal = nextCompany.logo || '';
    if (logoVal && logoVal.startsWith('data:')) {
      const uploaded = await uploadImageAsset(logoVal, 'branding');
      logoVal = uploaded.rawUrl || uploaded.url;
    }
    const nextBranding = {
      ...settings.branding,
      companyName: nextCompany.name || '',
      idCardColor: nextCompany.color || '#1d4ed8',
      companyLogo: logoVal,
      companyAddress: nextCompany.address || '',
    };
    const res = await updateAppSettings({ branding: nextBranding }, 'Customer / Company Details Updated', 'Customer Details');
    const savedBranding = res?.settings?.branding || { ...nextBranding, companyLogo: resolveAssetUrl(logoVal) };
    setSettings((p) => ({ ...p, branding: savedBranding }));
    setPublicBootstrap((p) => ({ ...p, branding: savedBranding }));
  };

  const handleLogout = async () => {
    await signOutUser();
    setAccess(null);
    setEmployees([]);
    setAttendance([]);
    setHolidays([]);
    setPreviewTheme(null);
    const pub = await fetchPublicBootstrap();
    setPublicBootstrap(pub);
    applyThemeAndSettings(pub.branding, pub.colors, pub.active_theme);
  };

  if (qrToken) {
    return <PublicQrView token={qrToken} />;
  }

  if (booting) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="panel" style={{ padding: '24px 36px' }}>
          <strong>Loading Attendance Management System...</strong>
        </div>
      </div>
    );
  }

  if (!access) {
    return (
      <div>
        {authError && (
          <div className="alert" style={{ margin: 0, borderRadius: 0, textAlign: 'center' }}>
            {authError}
          </div>
        )}
        <Login
          branding={publicBootstrap.branding}
          loginConfig={publicBootstrap.login_config}
          activeTheme={publicBootstrap.active_theme}
          connStatus={connStatus}
          onRetryConnection={() => runHealthCheck({ manual: true })}
          onLoginSuccess={async (loginAccess) => {
            setConnStatus('ok');
            await loadAuthenticatedWorkspace(loginAccess);
          }}
        />
      </div>
    );
  }

  const renderPage = () => {
    if (page === 'superadmin') {
      // STRICT: Block direct URL access to Super Admin Panel for Admin & Users
      if (!access.is_super_admin) {
        return (
          <div className="panel">
            <div className="alert">Unauthorized: Only Super Admin can access this route.</div>
          </div>
        );
      }
      return (
        <SuperAdminPanel
          access={access}
          employees={employees}
          attendance={attendance}
          settings={settings}
          themes={themes}
          activeTheme={activeTheme}
          onPreviewTheme={setPreviewTheme}
          onRefreshApp={() => loadAuthenticatedWorkspace(access)}
        />
      );
    }

    const activeMenuEntry = visibleMenu.find((m) => m.key === page);
    if (!activeMenuEntry) {
      return (
        <div className="panel">
          <div className="alert">
            You do not have permission to access this module. Contact your Super Admin.
          </div>
        </div>
      );
    }

    const commonProps = { employees, attendance, holidays, company, access };
    switch (page) {
      case 'dashboard':
        return (
          <Dashboard
            {...commonProps}
            welcomeText={settings.branding?.welcomeText}
            onNavigate={navigate}
          />
        );
      case 'users':
        return (
          <AdminUsersPage
            access={access}
            employees={employees}
            onRefreshApp={() => loadAuthenticatedWorkspace(access)}
          />
        );
      case 'employees':
        return <Employees {...commonProps} setEmployees={setEmployees} setAttendance={setAttendance} />;
      case 'attendance':
        return (
          <Attendance
            {...commonProps}
            setAttendance={setAttendance}
            setHolidays={setHolidays}
            systemConfig={settings.system_config}
          />
        );
      case 'calendar':
        return <CalendarView {...commonProps} />;
      case 'reports':
        return <Reports {...commonProps} />;
      case 'company':
        return <Company company={company} setCompany={handleSaveCompany} access={access} />;
      case 'idcards':
        return <IdCards {...commonProps} />;
      default:
        return <Dashboard {...commonProps} welcomeText={settings.branding?.welcomeText} />;
    }
  };

  return (
    <div className="shell">
      {open && <div className="side-backdrop noprint" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside className={`side noprint ${open ? 'open' : ''}`}>
        <div className="brand">
          {settings.branding?.companyLogo ? (
            <img
              src={resolveAssetUrl(settings.branding.companyLogo)}
              alt={company.name || 'Company logo'}
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          ) : null}
          <span>{settings.branding?.appName || company.name || 'Attendance System'}</span>
          <button
            type="button"
            className="side-close"
            aria-label="Close navigation menu"
            onClick={() => setOpen(false)}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <nav>
          {visibleMenu.map((item) => (
            <button
              key={item.key}
              className={page === item.key ? 'active' : ''}
              onClick={() => navigate(item.key)}
            >
              <span className="nav-item-inner">
                <MenuIcon name={item.icon} size={16} />
                <span>{item.label}</span>
              </span>
            </button>
          ))}
        </nav>
      </aside>

      <div className="main">
        <header className="top noprint">
          <button type="button" className="menu btn-icon" aria-label="Open navigation menu" onClick={() => setOpen(!open)}>
            <HamburgerIcon size={18} />
          </button>
          {company.logo && (
            <img
              src={company.logo}
              alt=""
              className="header-brand-logo"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          )}
          <span className="header-subtext">{settings.branding?.headerText || 'Attendance Portal'}</span>
          {connStatus === 'network_offline' && (
            <span className="tag absent">Offline — waiting to reconnect</span>
          )}
          {connStatus === 'waking' && (
            <span className="tag leave">Reconnecting to server...</span>
          )}
          {connStatus === 'offline' && (
            <span className="tag absent" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              Server unreachable
              <button
                type="button"
                className="btn-sm"
                style={{ padding: '2px 8px', fontSize: 11 }}
                onClick={() => runHealthCheck({ manual: true })}
              >
                Retry
              </button>
            </span>
          )}
          {previewTheme && <span className="tag leave">Theme Preview Active</span>}
          <span className="user">
            <b className="user-name">{access.profile.full_name}</b>{' '}
            <span className="tag future-pill">{access.role?.name || (access.is_super_admin ? 'Super Admin' : 'User')}</span>
            {!access.is_super_admin && access.profile.assigned_site && (
              <span className="tag holiday">{access.profile.assigned_site}</span>
            )}
          </span>
          <div className="top-actions">
            <button type="button" className="btn-sm btn-icon" onClick={() => setShowPwModal(true)}>
              <KeyIcon size={14} /> Change Password
            </button>
            <span className="header-sep" aria-hidden="true">|</span>
            <button type="button" className="btn-sm" onClick={handleLogout}>Logout</button>
          </div>
        </header>

        <main className="content">{renderPage()}</main>

        {settings.branding?.footerText && (
          <footer className="app-footer noprint">
            {settings.branding.footerText}
          </footer>
        )}
      </div>

      {showPwModal && (
        <ChangePasswordModal
          username={access.profile.username}
          onClose={() => setShowPwModal(false)}
        />
      )}
    </div>
  );
}

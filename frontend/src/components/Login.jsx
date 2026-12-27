import { useState } from 'react';
import { checkBackendHealth, resolveAssetUrl, signInWithUsername } from '../lib/api.js';
import { DEFAULT_BRANDING, DEFAULT_LOGIN_CONFIG } from '../lib/themes.js';
import { LockIcon } from './Icons.jsx';

export default function Login({
  onLoginSuccess,
  branding = DEFAULT_BRANDING,
  loginConfig = DEFAULT_LOGIN_CONFIG,
  activeTheme = null,
  connStatus = 'ok',
  onRetryConnection,
  previewMode = false,
}) {
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [logoBroken, setLogoBroken] = useState(false);
  const [wakingMsg, setWakingMsg] = useState('');

  const cfg = { ...DEFAULT_LOGIN_CONFIG, ...loginConfig };
  const brand = { ...DEFAULT_BRANDING, ...branding };
  const logoSrc = resolveAssetUrl(cfg.logo || brand.loginLogo || brand.companyLogo);
  const bgImg = resolveAssetUrl(cfg.backgroundImage || '');
  const appTitle = cfg.appName || brand.appName || 'Attendance Management';
  const themeIsDark = activeTheme?.style_type === 'dark_mode';
  const isDark = cfg.styleMode === 'dark' || (themeIsDark && cfg.styleMode !== 'light');
  const effectiveBtnColor = cfg.buttonColor || activeTheme?.config?.colors?.button || activeTheme?.config?.colors?.primary || '#1d4ed8';

  const sideStyle = bgImg
    ? {
        backgroundImage: `linear-gradient(rgba(15, 27, 45, 0.72), rgba(15, 27, 45, 0.72)), url(${bgImg})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : { background: cfg.background || DEFAULT_LOGIN_CONFIG.background };

  const submit = async (e) => {
    e.preventDefault();
    if (previewMode) return;
    if (!u.trim() || !p) {
      setErr('Enter your username and password.');
      return;
    }
    setBusy(true);
    setErr('');
    setWakingMsg('');
    const slowTimer = setTimeout(() => {
      setWakingMsg('Waking up server, please wait...');
    }, 3500);
    try {
      const access = await signInWithUsername(u, p);
      clearTimeout(slowTimer);
      setWakingMsg('');
      onLoginSuccess?.(access);
    } catch (error) {
      clearTimeout(slowTimer);
      setWakingMsg('');
      if (error?.isNetworkError) {
        const health = await checkBackendHealth();
        if (health.ok) {
          setErr('Server just woke up and is ready. Please click Sign in again.');
        } else {
          setErr(error?.message || 'Unable to reach the backend server. Please try again in a few seconds.');
        }
      } else {
        setErr(error?.message || 'Sign-in failed. Please verify your username and password.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`login-wrap login-mode-${isDark ? 'dark' : 'light'} ${previewMode ? 'login-preview-box' : ''}`}
    >
      <div className="login-side" style={sideStyle}>
        {logoSrc && !logoBroken && (
          <div className="login-brand-logo">
            <img
              src={logoSrc}
              alt={appTitle}
              onError={() => setLogoBroken(true)}
            />
          </div>
        )}
        <h1>{appTitle}</h1>
        <p>{cfg.description}</p>
        {brand.companyName && (
          <div className="login-company-chip">{brand.companyName}</div>
        )}
      </div>

      <div className="login-right">
        <form
          className={`login-card login-card-${cfg.cardDesign || 'elevated'} login-inputs-${cfg.inputStyle || 'outlined'}`}
          onSubmit={submit}
        >
          <div className="login-card-badge">
            <LockIcon size={14} /> Secure Role-Based Access
          </div>
          <h2>{cfg.welcomeHeading || 'Sign in'}</h2>
          <p className="muted">Enter the credentials provided by your Super Admin.</p>

          <label>
            Username
            <input
              value={u}
              onChange={(e) => setU(e.target.value)}
              placeholder="Enter username"
              autoComplete="username"
              autoFocus={!previewMode}
              disabled={busy}
            />
          </label>

          <label>
            Password
            <div className="pw">
              <input
                type={show ? 'text' : 'password'}
                value={p}
                onChange={(e) => setP(e.target.value)}
                placeholder="Enter password"
                autoComplete="current-password"
                disabled={busy}
              />
              <button type="button" className="ghost" onClick={() => setShow(!show)}>
                {show ? 'Hide' : 'Show'}
              </button>
            </div>
          </label>

          {connStatus === 'waking' && !err && !wakingMsg && (
            <div className="info-banner" style={{ margin: 0 }}>
              Waking up server, please wait...
            </div>
          )}
          {connStatus === 'offline' && !err && !wakingMsg && (
            <div className="alert" style={{ margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span>Backend server is currently unavailable. Please try again.</span>
              {onRetryConnection && (
                <button type="button" className="btn-sm" onClick={onRetryConnection}>
                  Retry Connection
                </button>
              )}
            </div>
          )}
          {wakingMsg && <div className="info-banner" style={{ margin: 0 }}>{wakingMsg}</div>}
          {err && <div className="alert" style={{ margin: 0 }}>{err}</div>}

          <button
            className="primary"
            type="submit"
            disabled={busy}
            style={{ background: effectiveBtnColor, borderColor: effectiveBtnColor }}
          >
            {busy ? 'Signing in...' : 'Sign in'}
          </button>

          <small className="muted">
            Public registration is disabled. Contact your Super Admin for account access.
          </small>
        </form>
      </div>
    </div>
  );
}

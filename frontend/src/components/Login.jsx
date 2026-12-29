import { useState, useRef, useEffect } from 'react';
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
  const submitLockRef = useRef(false);
  const abortRef = useRef(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Automatically clear stale network errors once the server recovers
  useEffect(() => {
    if (connStatus === 'ok') {
      setErr((prev) => (/unavailable|reach|internet|taking longer/i.test(prev) ? '' : prev));
    }
  }, [connStatus]);

  const isConnecting = !previewMode && (connStatus === 'waking' || connStatus === 'checking');
  const isDisconnected = !previewMode && (connStatus === 'offline' || connStatus === 'network_offline');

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
    if (previewMode || submitLockRef.current || isConnecting) return;
    if (!u.trim() || !p) {
      setErr('Enter your username and password.');
      return;
    }
    submitLockRef.current = true;
    setBusy(true);
    setErr('');
    setWakingMsg('');
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const slowTimer = setTimeout(() => {
      setWakingMsg('Connecting to server... Please wait.');
    }, 2500);
    try {
      const access = await signInWithUsername(u, p, { signal: controller.signal });
      clearTimeout(slowTimer);
      setWakingMsg('');
      onLoginSuccess?.(access);
    } catch (error) {
      clearTimeout(slowTimer);
      setWakingMsg('');
      if (error?.abortedByCaller) return;
      if (error?.kind === 'auth') {
        setErr(error?.message || 'Invalid username or password.');
      } else if (error?.kind === 'offline') {
        setErr('No internet connection detected. Please check your network and try again.');
      } else if (error?.isNetworkError || error?.kind === 'server_down') {
        const health = await checkBackendHealth({ signal: controller.signal });
        if (health.aborted) return;
        if (health.ok) {
          setErr('Server is now ready. Please click Sign in again.');
        } else {
          setErr(error?.message || 'Server is temporarily unavailable. Please try again in a few seconds.');
          onRetryConnection?.();
        }
      } else {
        setErr(error?.message || 'Sign-in failed. Please verify your username and password.');
      }
    } finally {
      clearTimeout(slowTimer);
      submitLockRef.current = false;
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

          {isConnecting && !err && !wakingMsg && (
            <div className="info-banner" style={{ margin: 0 }}>
              Connecting to server... Please wait.
            </div>
          )}
          {connStatus === 'network_offline' && !err && !wakingMsg && (
            <div className="alert" style={{ margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span>No internet connection detected. Waiting to reconnect automatically...</span>
              {onRetryConnection && (
                <button type="button" className="btn-sm" onClick={onRetryConnection}>
                  Retry
                </button>
              )}
            </div>
          )}
          {connStatus === 'offline' && !err && !wakingMsg && (
            <div className="alert" style={{ margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span>Server is temporarily unavailable. Please try again shortly.</span>
              {onRetryConnection && (
                <button type="button" className="btn-sm" onClick={onRetryConnection}>
                  Retry Connection
                </button>
              )}
            </div>
          )}
          {wakingMsg && <div className="info-banner" style={{ margin: 0 }}>{wakingMsg}</div>}
          {err && (
            <div className="alert" style={{ margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span>{err}</span>
              {isDisconnected && onRetryConnection && (
                <button type="button" className="btn-sm" onClick={onRetryConnection}>
                  Retry
                </button>
              )}
            </div>
          )}

          <button
            className="primary"
            type="submit"
            disabled={busy || isConnecting}
            style={{ background: effectiveBtnColor, borderColor: effectiveBtnColor }}
          >
            {busy ? 'Signing in...' : isConnecting ? 'Connecting...' : 'Sign in'}
          </button>

          <small className="muted">
            Public registration is disabled. Contact your Super Admin for account access.
          </small>
        </form>
      </div>
    </div>
  );
}

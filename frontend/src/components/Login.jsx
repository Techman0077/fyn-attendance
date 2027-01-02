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
      setErr((prev) => (/unavailable|unable to connect|reach|internet|taking longer|too long|restarting|reconnecting|cors|timeout/i.test(prev) ? '' : prev));
    }
  }, [connStatus]);

  const isChecking = !previewMode && (connStatus === 'waking' || connStatus === 'checking');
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
    if (previewMode || submitLockRef.current) return;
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

    // Hard 26s cap matching AUTH_TIMEOUT_MS + single retry on transient proxy blip
    let requestTimedOut = false;
    const timeoutGuard = setTimeout(() => {
      requestTimedOut = true;
      if (!controller.signal.aborted) {
        controller.abort();
      }
    }, 26000);

    const slowTimer = setTimeout(() => {
      setWakingMsg('Connecting to server... Please wait.');
    }, 2500);
    try {
      const access = await signInWithUsername(u, p, { signal: controller.signal });
      clearTimeout(slowTimer);
      clearTimeout(timeoutGuard);
      setWakingMsg('');
      onLoginSuccess?.(access);
    } catch (error) {
      clearTimeout(slowTimer);
      clearTimeout(timeoutGuard);
      setWakingMsg('');
      if (error?.abortedByCaller) {
        if (requestTimedOut) {
          setErr('The server took too long to respond (timeout). Please wait a moment and try again.');
        }
        return;
      }
      if (error?.kind === 'auth') {
        setErr(error?.message || 'Invalid username or password.');
      } else if (error?.kind === 'offline') {
        setErr('No internet connection. Please check your Wi-Fi or mobile data.');
      } else if (error?.kind === 'timeout') {
        setErr('The server took too long to respond (timeout). Please wait a moment and try again.');
      } else if (error?.kind === 'db_reconnecting') {
        setErr('Database is briefly reconnecting. Please try again in a few seconds.');
      } else if (error?.kind === 'proxy_waking') {
        setErr('Server is temporarily unavailable. Please try again in a few seconds.');
      } else if (error?.kind === 'cors') {
        setErr('Request blocked by browser CORS policy. Please verify allowed origins on the backend.');
      } else if (error?.kind === 'server_error') {
        setErr(error?.message || 'Server encountered an unexpected error. Please try again shortly.');
      } else if (error?.isNetworkError || error?.kind === 'server_down') {
        const health = await checkBackendHealth({ signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined }).catch(() => ({ ok: false }));
        if (health?.ok) {
          setErr('Server is reachable, but the login request was blocked or interrupted. Please verify CORS settings or try again.');
        } else {
          setErr(health?.error || 'Unable to reach the server right now. Please check your connection and try again.');
        }
      } else {
        setErr(error?.message || 'Sign-in failed. Please verify your username and password.');
      }
    } finally {
      clearTimeout(slowTimer);
      clearTimeout(timeoutGuard);
      setWakingMsg('');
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

          {isChecking && !err && !wakingMsg && (
            <div className="info-banner" style={{ margin: 0 }}>
              {connStatus === 'waking' ? 'Reconnecting to server... Please wait.' : 'Checking server connection...'}
            </div>
          )}
          {connStatus === 'network_offline' && !err && !wakingMsg && (
            <div className="alert" style={{ margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span>No internet connection. Please check your Wi-Fi or mobile data.</span>
              {onRetryConnection && (
                <button type="button" className="btn-sm" onClick={onRetryConnection}>
                  Retry
                </button>
              )}
            </div>
          )}
          {connStatus === 'offline' && !err && !wakingMsg && (
            <div className="alert" style={{ margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span>Unable to reach the server — it may be waking up. Please wait a moment and click Retry.</span>
              {onRetryConnection && (
                <button type="button" className="btn-sm" onClick={onRetryConnection}>
                  Retry
                </button>
              )}
            </div>
          )}
          {wakingMsg && <div className="info-banner" style={{ margin: 0 }}>{wakingMsg}</div>}
          {err && (
            <div className="alert" style={{ margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span>{err}</span>
              {(isDisconnected || /unavailable|unable to connect|restarting|reconnecting|timeout|internet|cors/i.test(err)) && onRetryConnection && (
                <button type="button" className="btn-sm" onClick={onRetryConnection}>
                  Retry
                </button>
              )}
            </div>
          )}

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

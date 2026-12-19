import { useState } from 'react';
import { signInWithUsername } from '../lib/api.js';
import { DEFAULT_BRANDING, DEFAULT_LOGIN_CONFIG } from '../lib/themes.js';
import { LockIcon } from './Icons.jsx';

export default function Login({
  onLoginSuccess,
  branding = DEFAULT_BRANDING,
  loginConfig = DEFAULT_LOGIN_CONFIG,
  previewMode = false,
}) {
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const cfg = { ...DEFAULT_LOGIN_CONFIG, ...loginConfig };
  const brand = { ...DEFAULT_BRANDING, ...branding };
  const logoSrc = cfg.logo || brand.loginLogo || brand.companyLogo;
  const appTitle = cfg.appName || brand.appName || 'Attendance Management';
  const isDark = cfg.styleMode === 'dark';

  const sideStyle = cfg.backgroundImage
    ? {
        backgroundImage: `linear-gradient(rgba(15, 27, 45, 0.72), rgba(15, 27, 45, 0.72)), url(${cfg.backgroundImage})`,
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
    try {
      const access = await signInWithUsername(u, p);
      onLoginSuccess?.(access);
    } catch (error) {
      setErr(error?.message || 'Sign-in failed. Ensure the Node.js backend is running.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`login-wrap login-mode-${isDark ? 'dark' : 'light'} ${previewMode ? 'login-preview-box' : ''}`}
    >
      <div className="login-side" style={sideStyle}>
        {logoSrc && (
          <div className="login-brand-logo">
            <img src={logoSrc} alt={appTitle} />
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

          {err && <div className="alert">{err}</div>}

          <button
            className="primary"
            type="submit"
            disabled={busy}
            style={{ background: cfg.buttonColor || '#1d4ed8', borderColor: cfg.buttonColor || '#1d4ed8' }}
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

import { useState, useEffect } from 'react';
import { DEFAULT_SYSTEM_CONFIG } from '../../lib/themes.js';
import { updateAppSettings } from '../../lib/api.js';
import { CheckIcon, ShieldIcon } from '../Icons.jsx';

export default function SystemSettings({ settings, onReload }) {
  const [cfg, setCfg] = useState({ ...DEFAULT_SYSTEM_CONFIG, ...(settings?.system_config || {}) });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    setCfg({ ...DEFAULT_SYSTEM_CONFIG, ...(settings?.system_config || {}) });
  }, [settings]);

  const handleSave = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await updateAppSettings({ system_config: cfg }, 'System Settings Updated', 'System Settings');
      setMsg('System settings saved.');
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to save system settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <div className="bar">
        <div>
          <h3 style={{ margin: 0 }}>System Settings</h3>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Configure default attendance shift timings, audit behavior, and inspect security status.
          </p>
        </div>
      </div>

      <div className="form" style={{ marginTop: 12 }}>
        <label>
          Default Check-in Time
          <input
            type="time"
            value={cfg.defaultInTime}
            onChange={(e) => { setCfg((p) => ({ ...p, defaultInTime: e.target.value })); setMsg(''); }}
          />
        </label>
        <label>
          Default Check-out Time
          <input
            type="time"
            value={cfg.defaultOutTime}
            onChange={(e) => { setCfg((p) => ({ ...p, defaultOutTime: e.target.value })); setMsg(''); }}
          />
        </label>
        <label>
          Date Display Format
          <select
            value={cfg.dateFormat}
            onChange={(e) => { setCfg((p) => ({ ...p, dateFormat: e.target.value })); setMsg(''); }}
          >
            <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
            <option value="DD-MM-YYYY">DD-MM-YYYY</option>
            <option value="MM/DD/YYYY">MM/DD/YYYY</option>
          </select>
        </label>
        <label style={{ justifyContent: 'center' }}>
          <span>Activity Audit Logging</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 400 }}>
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={Boolean(cfg.enableActivityLogs)}
              onChange={(e) => { setCfg((p) => ({ ...p, enableActivityLogs: e.target.checked })); setMsg(''); }}
            />
            Record user &amp; admin events in immutable audit logs
          </span>
        </label>
      </div>

      <div className="info-banner" style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 18 }}>
        <ShieldIcon size={20} />
        <div>
          <strong>Security Policy Active:</strong> Public registration is disabled. Passwords are stored securely as salted hashes in MongoDB. JWT authentication and backend Role-Based Access Control (RBAC) enforce permissions and employee allocations on every API route, and audit logs are append-only.
        </div>
      </div>

      {err && <div className="alert">{err}</div>}
      {msg && <div className="ok-banner">{msg}</div>}

      <div className="row-end">
        <button type="button" className="primary btn-icon" onClick={handleSave} disabled={busy}>
          <CheckIcon /> {busy ? 'Saving...' : 'Save System Settings'}
        </button>
      </div>
    </div>
  );
}

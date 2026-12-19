import { useState, useEffect } from 'react';
import { DEFAULT_MENU_CONFIG } from '../../lib/themes.js';
import { updateAppSettings } from '../../lib/api.js';
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, MENU_ICON_OPTIONS, MenuIcon } from '../Icons.jsx';

export default function MenuManagement({ settings, roles, onReload }) {
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    const src = settings?.menu_config?.length ? settings.menu_config : DEFAULT_MENU_CONFIG;
    setItems([...src].sort((a, b) => (a.order || 0) - (b.order || 0)));
  }, [settings]);

  const updateItem = (idx, patch) => {
    setMsg('');
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const toggleRole = (idx, slug) => {
    setMsg('');
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        if (it.key === 'superadmin' && slug === 'super_admin') return it; // Super Admin panel stays locked for super_admin
        const cur = new Set(it.roles || []);
        if (cur.has(slug)) cur.delete(slug);
        else cur.add(slug);
        return { ...it, roles: Array.from(cur) };
      })
    );
  };

  const move = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    setMsg('');
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next.map((it, i) => ({ ...it, order: i + 1 }));
    });
  };

  const handleSave = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const normalized = items.map((it, i) => ({ ...it, order: i + 1 }));
      await updateAppSettings({ menu_config: normalized }, 'Menu Configuration Updated', 'Menu Management');
      setMsg('Sidebar menu labels, icons, order, and role visibility saved.');
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to save menu settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!confirm('Reset sidebar menu configuration to defaults?')) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await updateAppSettings({ menu_config: DEFAULT_MENU_CONFIG }, 'Menu Configuration Reset', 'Menu Management');
      setMsg('Menu configuration reset to defaults.');
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to reset menu.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <div className="bar">
        <div>
          <h3 style={{ margin: 0 }}>Menu &amp; Module Management</h3>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Customize sidebar labels, icons, order, visibility, and role assignments. Backend Supabase RLS security checks remain enforced regardless of menu visibility.
          </p>
        </div>
        <div className="action-group">
          <button type="button" onClick={handleReset} disabled={busy}>Reset Default</button>
          <button type="button" className="primary btn-icon" onClick={handleSave} disabled={busy}>
            <CheckIcon /> {busy ? 'Saving...' : 'Save Menu Config'}
          </button>
        </div>
      </div>

      {err && <div className="alert">{err}</div>}
      {msg && <div className="ok-banner">{msg}</div>}

      <div className="tablewrap" style={{ marginTop: 14 }}>
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Module</th>
              <th>Menu Label</th>
              <th>Icon</th>
              <th>Status</th>
              <th>Role Access</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, idx) => (
              <tr key={it.key}>
                <td className="actions">
                  <div className="action-group">
                    <button type="button" className="btn-xs" disabled={idx === 0} onClick={() => move(idx, -1)}>
                      <ArrowUpIcon size={12} />
                    </button>
                    <span>{idx + 1}</span>
                    <button type="button" className="btn-xs" disabled={idx === items.length - 1} onClick={() => move(idx, 1)}>
                      <ArrowDownIcon size={12} />
                    </button>
                  </div>
                </td>
                <td><code>{it.key}</code></td>
                <td style={{ minWidth: 165 }}>
                  <input value={it.label} onChange={(e) => updateItem(idx, { label: e.target.value })} />
                </td>
                <td style={{ minWidth: 170 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <MenuIcon name={it.icon} size={16} />
                    <select value={it.icon} onChange={(e) => updateItem(idx, { icon: e.target.value })}>
                      {MENU_ICON_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                  </div>
                </td>
                <td>
                  <label style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      style={{ width: 'auto' }}
                      checked={Boolean(it.enabled)}
                      disabled={it.key === 'superadmin'}
                      onChange={(e) => updateItem(idx, { enabled: e.target.checked })}
                    />
                    <span>{it.enabled ? 'Enabled' : 'Hidden'}</span>
                  </label>
                </td>
                <td>
                  <div className="menu-roles-wrap">
                    {roles.map((r) => (
                      <label key={r.id} className="menu-role-pill">
                        <input
                          type="checkbox"
                          style={{ width: 'auto' }}
                          checked={(it.roles || []).includes(r.slug)}
                          disabled={it.key === 'superadmin' && r.slug === 'super_admin'}
                          onChange={() => toggleRole(idx, r.slug)}
                        />
                        <span>{r.name}</span>
                      </label>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

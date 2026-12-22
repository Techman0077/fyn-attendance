import { useState, useEffect, useCallback, useMemo } from 'react';
import QRCode from 'qrcode';
import { fetchQrConfig, saveQrConfig, regenerateQrToken } from '../../lib/api.js';
import { CheckIcon, CopyIcon, DownloadIcon, PrintIcon, TrashIcon } from '../Icons.jsx';

const FIELD_OPTIONS = [
  { key: 'photo', label: 'Employee Photo' },
  { key: 'code', label: 'Employee ID' },
  { key: 'name', label: 'Employee Name' },
  { key: 'designation', label: 'Designation' },
  { key: 'site', label: 'Client Site / Warehouse' },
  { key: 'contact', label: 'Contact Number' },
  { key: 'emergency', label: 'Emergency Contact Number' },
  { key: 'blood', label: 'Blood Group' },
  { key: 'address', label: 'Full Address' },
  { key: 'ctc', label: 'CTC (Sensitive — off by default)' },
];

export default function QrCodeManager() {
  const [cfg, setCfg] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [newField, setNewField] = useState({ label: '', value: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const data = await fetchQrConfig();
      setCfg(data);
    } catch (error) {
      setErr(error?.message || 'Could not load permanent QR code settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const scanUrl = useMemo(() => {
    if (!cfg?.token || typeof window === 'undefined') return '';
    return `${window.location.origin}/?qr=${encodeURIComponent(cfg.token)}`;
  }, [cfg?.token]);

  useEffect(() => {
    if (!scanUrl) return;
    let active = true;
    QRCode.toDataURL(scanUrl, {
      width: 600,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0f1b2d', light: '#ffffff' },
    })
      .then((url) => { if (active) setQrDataUrl(url); })
      .catch(() => { if (active) setQrDataUrl(''); });
    return () => { active = false; };
  }, [scanUrl]);

  const toggleField = (key) => {
    setMsg('');
    setCfg((p) => ({
      ...p,
      visible_fields: { ...(p.visible_fields || {}), [key]: !p.visible_fields?.[key] },
    }));
  };

  const addCustomField = () => {
    if (!newField.label.trim() && !newField.value.trim()) return;
    const item = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: newField.label.trim() || 'Info',
      value: newField.value.trim(),
      enabled: true,
    };
    setCfg((p) => ({ ...p, custom_fields: [...(p.custom_fields || []), item] }));
    setNewField({ label: '', value: '' });
    setMsg('');
  };

  const updateCustomField = (id, patch) => {
    setCfg((p) => ({
      ...p,
      custom_fields: (p.custom_fields || []).map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }));
    setMsg('');
  };

  const removeCustomField = (id) => {
    setCfg((p) => ({
      ...p,
      custom_fields: (p.custom_fields || []).filter((f) => f.id !== id),
    }));
    setMsg('');
  };

  const handleSave = async () => {
    if (!cfg) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const updated = await saveQrConfig({
        enabled: cfg.enabled,
        title: cfg.title,
        subtitle: cfg.subtitle,
        visible_fields: cfg.visible_fields,
        custom_fields: cfg.custom_fields,
      });
      setCfg(updated);
      setMsg('Saved! Your permanent QR code did NOT change — scanned details update immediately.');
    } catch (error) {
      setErr(error?.message || 'Failed to save QR settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(scanUrl);
      setMsg('Permanent QR link copied to clipboard.');
    } catch {
      alert(scanUrl);
    }
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = 'fynsea-permanent-employee-qr.png';
    a.click();
  };

  const handlePrintPoster = () => {
    if (!qrDataUrl) return;
    const w = window.open('', '_blank', 'width=640,height=780');
    if (!w) return alert('Allow pop-ups to print the QR poster.');
    const safeTitle = String(cfg?.title || 'Employee Details Portal').replace(/</g, '&lt;');
    const safeSub = String(cfg?.subtitle || 'Scan to view verified employee details').replace(/</g, '&lt;');
    w.document.write(`<!doctype html><html><head><title>${safeTitle}</title>
      <style>
        body{font-family:"Segoe UI",Arial,sans-serif;text-align:center;padding:40px 24px;color:#0f1b2d;}
        .box{border:3px solid #1d4ed8;border-radius:18px;padding:32px;max-width:460px;margin:0 auto;}
        img{width:320px;height:320px;display:block;margin:18px auto;}
        h1{margin:0 0 8px;font-size:24px;}
        p{color:#475569;margin:6px 0;}
        .url{font-size:11px;color:#64748b;word-break:break-all;margin-top:16px;}
      </style></head><body>
      <div class="box">
        <h1>${safeTitle}</h1>
        <p>${safeSub}</p>
        <img src="${qrDataUrl}" alt="Permanent QR Code" />
        <p><strong>Scan with your phone camera</strong></p>
        <p class="url">${scanUrl}</p>
      </div>
      <script>window.onload=()=>window.print();</script>
      </body></html>`);
    w.document.close();
  };

  const handleRegenerate = async () => {
    if (!confirm('Regenerate a NEW QR token? All previously printed QR codes will STOP working immediately!')) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const updated = await regenerateQrToken();
      setCfg(updated);
      setMsg('New permanent QR code generated. Please download and print the updated QR code.');
    } catch (error) {
      setErr(error?.message || 'Could not regenerate QR token.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="panel"><p className="empty">Loading Permanent QR Code settings...</p></div>;
  }

  return (
    <div>
      <div className="panel">
        <div className="bar">
          <div>
            <h3 style={{ margin: 0 }}>Permanent QR Code — Employee Details Directory</h3>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Visible <strong>only to Super Admin</strong>. Print this permanent QR code once — anytime you add employees or change which fields are visible, the scanned page updates automatically without changing the QR code.
            </p>
          </div>
          <span className={`tag ${cfg?.enabled ? 'present' : 'absent'}`}>
            {cfg?.enabled ? 'QR Active' : 'QR Paused'}
          </span>
        </div>
        {err && <div className="alert">{err}</div>}
        {msg && <div className="ok-banner">{msg}</div>}
      </div>

      {cfg && (
        <div className="qr-admin-grid">
          {/* Left: Permanent QR Preview */}
          <div className="panel qr-preview-card">
            <h3 style={{ marginTop: 0 }}>Your Permanent QR Code</h3>
            <div className="qr-img-box">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Permanent Employee QR Code" className="qr-code-img" />
              ) : (
                <p className="muted">Generating QR...</p>
              )}
            </div>
            <div className="qr-url-box">
              <code>{scanUrl}</code>
            </div>
            <div className="qr-actions-grid">
              <button type="button" className="btn-sm btn-icon" onClick={handleCopy}>
                <CopyIcon size={14} /> Copy Link
              </button>
              <a href={scanUrl} target="_blank" rel="noreferrer" className="btn-like-link">
                Open Scan Page
              </a>
              <button type="button" className="primary btn-sm btn-icon" onClick={handleDownloadPng}>
                <DownloadIcon size={14} /> Download PNG
              </button>
              <button type="button" className="btn-sm btn-icon" onClick={handlePrintPoster}>
                <PrintIcon size={14} /> Print Poster
              </button>
            </div>
            <div className="qr-regen-row">
              <button type="button" className="btn-xs danger" disabled={busy} onClick={handleRegenerate}>
                Regenerate Token (Invalidates Old QR)
              </button>
            </div>
          </div>

          {/* Right: Controls (Fields + Manual Custom Info) */}
          <div className="panel" style={{ minWidth: 0 }}>
            <h3 style={{ marginTop: 0 }}>Scan Page Configuration</h3>

            <div className="form">
              <label>
                Page Title
                <input
                  value={cfg.title || ''}
                  onChange={(e) => setCfg((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Employee Details Portal"
                />
              </label>
              <label>
                Subtitle / Short Note
                <input
                  value={cfg.subtitle || ''}
                  onChange={(e) => setCfg((p) => ({ ...p, subtitle: e.target.value }))}
                  placeholder="Verified Employee Directory"
                />
              </label>
            </div>

            <label className="perm-check-row" style={{ marginTop: 12 }}>
              <input
                type="checkbox"
                checked={Boolean(cfg.enabled)}
                onChange={(e) => setCfg((p) => ({ ...p, enabled: e.target.checked }))}
              />
              Enable public QR code scanning
            </label>

            <h4 style={{ margin: '18px 0 8px' }}>1. Choose Which Employee Details Show on Scan</h4>
            <p className="muted" style={{ margin: '0 0 10px', fontSize: 12.5 }}>
              Unchecked fields are strictly stripped by the backend and never sent to the scanner.
            </p>
            <div className="qr-fields-grid">
              {FIELD_OPTIONS.map((opt) => (
                <label key={opt.key} className={`qr-field-toggle ${cfg.visible_fields?.[opt.key] ? 'on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.visible_fields?.[opt.key])}
                    onChange={() => toggleField(opt.key)}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            <h4 style={{ margin: '20px 0 8px' }}>2. Manual Extra Details (Displayed on QR Scan Page)</h4>
            <p className="muted" style={{ margin: '0 0 10px', fontSize: 12.5 }}>
              Add any manual info such as Company Helpline, Shift Timing, Gate Instructions, or Emergency Notice.
            </p>

            <div className="qr-add-custom">
              <input
                placeholder="Label (e.g. HR Helpline)"
                value={newField.label}
                onChange={(e) => setNewField((p) => ({ ...p, label: e.target.value }))}
              />
              <input
                placeholder="Value (e.g. +91 98765 43210)"
                value={newField.value}
                onChange={(e) => setNewField((p) => ({ ...p, value: e.target.value }))}
              />
              <button type="button" className="btn-sm primary-outline" onClick={addCustomField}>
                + Add Field
              </button>
            </div>

            {(cfg.custom_fields || []).length > 0 && (
              <div className="qr-custom-list">
                {cfg.custom_fields.map((cf) => (
                  <div key={cf.id} className="qr-custom-row">
                    <input
                      type="checkbox"
                      aria-label={`Show ${cf.label}`}
                      checked={cf.enabled !== false}
                      onChange={(e) => updateCustomField(cf.id, { enabled: e.target.checked })}
                      style={{ width: 'auto' }}
                    />
                    <input
                      value={cf.label}
                      placeholder="Label"
                      onChange={(e) => updateCustomField(cf.id, { label: e.target.value })}
                    />
                    <input
                      value={cf.value}
                      placeholder="Value"
                      onChange={(e) => updateCustomField(cf.id, { value: e.target.value })}
                    />
                    <button type="button" className="btn-xs danger" onClick={() => removeCustomField(cf.id)} aria-label="Remove field">
                      <TrashIcon size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="row-end">
              <button type="button" className="primary btn-icon" disabled={busy} onClick={handleSave}>
                <CheckIcon /> {busy ? 'Saving...' : 'Save QR Settings'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

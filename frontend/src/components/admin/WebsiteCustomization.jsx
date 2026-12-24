import { useState, useEffect } from 'react';
import { loadImage, validateImageFile } from '../../utils.js';
import { DEFAULT_BRANDING, DEFAULT_COLORS } from '../../lib/themes.js';
import { resolveAssetUrl, updateAppSettings, uploadImageAsset } from '../../lib/api.js';
import { CheckIcon } from '../Icons.jsx';

const COLOR_FIELDS = [
  ['primary', 'Primary Colour'],
  ['secondary', 'Secondary Colour'],
  ['background', 'Background Colour'],
  ['sidebar', 'Sidebar Colour'],
  ['header', 'Header Colour'],
  ['button', 'Button Colour'],
  ['text', 'Text Colour'],
  ['accent', 'Accent Colour'],
  ['cardBackground', 'Card Background'],
  ['border', 'Border Colour'],
];

export default function WebsiteCustomization({ settings, onReload }) {
  const [brand, setBrand] = useState({ ...DEFAULT_BRANDING, ...(settings?.branding || {}) });
  const [colors, setColors] = useState({ ...DEFAULT_COLORS, ...(settings?.colors || {}) });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    setBrand({ ...DEFAULT_BRANDING, ...(settings?.branding || {}) });
    setColors({ ...DEFAULT_COLORS, ...(settings?.colors || {}) });
  }, [settings]);

  const setB = (k, v) => { setBrand((p) => ({ ...p, [k]: v })); setMsg(''); };
  const setC = (k, v) => { setColors((p) => ({ ...p, [k]: v })); setMsg(''); };

  const uploadImg = async (field, file, w = 400, h = 400) => {
    if (!file) return;
    const validationErr = validateImageFile(file, 5);
    if (validationErr) {
      setErr(validationErr);
      return;
    }
    setErr('');
    setMsg('');
    try {
      const dataUrl = await loadImage(file, w, h, 'contain');
      setB(field, dataUrl);
    } catch {
      setErr('Could not process that image file. Try a different PNG, JPG, JPEG, or WEBP file.');
    }
  };

  const handleSave = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const nextBrand = { ...brand };
      for (const field of ['companyLogo', 'loginLogo', 'favicon']) {
        if (nextBrand[field] && String(nextBrand[field]).startsWith('data:')) {
          const uploaded = await uploadImageAsset(nextBrand[field], 'branding');
          nextBrand[field] = uploaded.rawUrl || uploaded.url;
        }
      }
      const res = await updateAppSettings(
        { branding: nextBrand, colors },
        'Website Customization Saved',
        'Website Customization'
      );
      if (res?.settings?.branding) setBrand({ ...DEFAULT_BRANDING, ...res.settings.branding });
      if (res?.settings?.colors) setColors({ ...DEFAULT_COLORS, ...res.settings.colors });
      setMsg('Website branding, logo, and color customization saved permanently and applied globally.');
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to save website customization.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!confirm('Reset branding texts and website colors back to defaults?')) return;
    setBrand({ ...DEFAULT_BRANDING });
    setColors({ ...DEFAULT_COLORS });
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await updateAppSettings(
        { branding: DEFAULT_BRANDING, colors: DEFAULT_COLORS },
        'Website Customization Reset',
        'Website Customization'
      );
      setMsg('Reset website customization to defaults.');
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to reset customization.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="custom-grid">
      <div className="panel">
        <h3>Branding &amp; Texts</h3>
        <div className="form">
          <label>Application Name<input value={brand.appName} onChange={(e) => setB('appName', e.target.value)} /></label>
          <label>Company Name<input value={brand.companyName} onChange={(e) => setB('companyName', e.target.value)} /></label>
          <label>Header Text<input value={brand.headerText} onChange={(e) => setB('headerText', e.target.value)} /></label>
          <label>Footer Text<input value={brand.footerText} onChange={(e) => setB('footerText', e.target.value)} /></label>
          <label className="full">Dashboard Welcome Text<input value={brand.welcomeText} onChange={(e) => setB('welcomeText', e.target.value)} /></label>
          <label className="full">Company Address<textarea rows="2" value={brand.companyAddress} onChange={(e) => setB('companyAddress', e.target.value)} /></label>
          <label>
            ID Card Colour
            <div className="pw">
              <input type="color" value={brand.idCardColor || '#1d4ed8'} onChange={(e) => setB('idCardColor', e.target.value)} />
              <span>{brand.idCardColor}</span>
            </div>
          </label>
        </div>

        <div className="form" style={{ marginTop: 14 }}>
          <div className="photo-up">
            {brand.companyLogo ? (
              <img className="preview logo" src={resolveAssetUrl(brand.companyLogo)} alt="Company logo" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            ) : (
              <span className="preview ph">No logo</span>
            )}
            <div>
              <label className="filebtn">
                {brand.companyLogo ? 'Replace Company Logo' : 'Upload Company Logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { uploadImg('companyLogo', e.target.files[0]); e.target.value = ''; }} />
              </label>
              <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>PNG, JPG, JPEG, or WEBP (max 5 MB)</div>
              {brand.companyLogo && <button type="button" className="ghost" onClick={() => setB('companyLogo', '')}>Remove</button>}
            </div>
          </div>

          <div className="photo-up">
            {brand.loginLogo ? (
              <img className="preview logo" src={resolveAssetUrl(brand.loginLogo)} alt="Login logo" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            ) : (
              <span className="preview ph">No logo</span>
            )}
            <div>
              <label className="filebtn">
                {brand.loginLogo ? 'Replace Login Logo' : 'Login Page Logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { uploadImg('loginLogo', e.target.files[0]); e.target.value = ''; }} />
              </label>
              {brand.loginLogo && <button type="button" className="ghost" onClick={() => setB('loginLogo', '')}>Remove</button>}
            </div>
          </div>

          <div className="photo-up">
            {brand.favicon ? (
              <img className="preview logo" src={resolveAssetUrl(brand.favicon)} alt="Favicon" style={{ width: 56, height: 56 }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            ) : (
              <span className="preview ph" style={{ width: 56, height: 56 }}>Icon</span>
            )}
            <div>
              <label className="filebtn">
                {brand.favicon ? 'Replace Favicon' : 'Favicon'}
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { uploadImg('favicon', e.target.files[0], 128, 128); e.target.value = ''; }} />
              </label>
              {brand.favicon && <button type="button" className="ghost" onClick={() => setB('favicon', '')}>Remove</button>}
            </div>
          </div>
        </div>

        <h3 style={{ marginTop: 22 }}>Colour Customization</h3>
        <div className="form">
          {COLOR_FIELDS.map(([key, label]) => {
            const val = colors[key] || '#ffffff';
            const hexVal = val.startsWith('#') && (val.length === 7 || val.length === 4) ? val : '#1d4ed8';
            return (
              <label key={key}>
                {label}
                <div className="pw">
                  <input type="color" value={hexVal} onChange={(e) => setC(key, e.target.value)} />
                  <input value={val} onChange={(e) => setC(key, e.target.value)} placeholder="#hex or gradient" />
                </div>
              </label>
            );
          })}
        </div>

        {err && <div className="alert">{err}</div>}
        {msg && <div className="ok-banner">{msg}</div>}

        <div className="row-end">
          <button type="button" onClick={handleReset} disabled={busy}>Reset to Default</button>
          <button type="button" className="primary btn-icon" onClick={handleSave} disabled={busy}>
            <CheckIcon /> {busy ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Live Preview Panel */}
      <div className="panel">
        <h3>Live Website Preview</h3>
        <div className="live-site-preview" style={{ background: colors.background, color: colors.text, borderColor: colors.border }}>
          <div className="lsp-side" style={{ background: colors.sidebar }}>
            <div className="lsp-brand">
              {brand.companyLogo && <img src={resolveAssetUrl(brand.companyLogo)} alt="" />}
              <span>{brand.appName || 'App Name'}</span>
            </div>
            <div className="lsp-nav-item active" style={{ background: colors.primary }}>Dashboard</div>
            <div className="lsp-nav-item">Employees</div>
            <div className="lsp-nav-item">Attendance</div>
            <div className="lsp-nav-item">Reports</div>
          </div>
          <div className="lsp-main">
            <div className="lsp-head" style={{ background: colors.header, borderColor: colors.border }}>
              <small>{brand.headerText || 'Header Text'}</small>
              <span className="lsp-pill" style={{ background: colors.accent }}>Active</span>
            </div>
            <div className="lsp-body">
              <p style={{ margin: '0 0 10px', fontSize: 12 }}>{brand.welcomeText}</p>
              <div className="lsp-card" style={{ background: colors.cardBackground, borderColor: colors.border }}>
                <strong style={{ color: colors.primary }}>{brand.companyName || 'Company Name'}</strong>
                <p style={{ margin: '4px 0 10px', fontSize: 11, color: colors.secondary }}>
                  {brand.companyAddress || 'Company address appears on reports and ID cards.'}
                </p>
                <button
                  type="button"
                  style={{ background: colors.button, borderColor: colors.button, color: '#fff', padding: '5px 10px', fontSize: 11 }}
                >
                  Sample Action Button
                </button>
              </div>
            </div>
            <div className="lsp-foot" style={{ borderColor: colors.border, color: colors.secondary }}>
              {brand.footerText}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

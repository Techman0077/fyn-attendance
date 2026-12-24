import { useState, useEffect } from 'react';
import { loadImage, validateImageFile } from '../../utils.js';
import { DEFAULT_BRANDING, DEFAULT_LOGIN_CONFIG } from '../../lib/themes.js';
import { resolveAssetUrl, updateAppSettings, uploadImageAsset } from '../../lib/api.js';
import Login from '../Login.jsx';
import { CheckIcon } from '../Icons.jsx';

export default function BrandingLoginCustomization({ settings, onReload }) {
  const [brand, setBrand] = useState({ ...DEFAULT_BRANDING, ...(settings?.branding || {}) });
  const [loginCfg, setLoginCfg] = useState({ ...DEFAULT_LOGIN_CONFIG, ...(settings?.login_config || {}) });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    setBrand({ ...DEFAULT_BRANDING, ...(settings?.branding || {}) });
    setLoginCfg({ ...DEFAULT_LOGIN_CONFIG, ...(settings?.login_config || {}) });
  }, [settings]);

  const setL = (k, v) => { setLoginCfg((p) => ({ ...p, [k]: v })); setMsg(''); };
  const setB = (k, v) => { setBrand((p) => ({ ...p, [k]: v })); setMsg(''); };

  const uploadImg = async (target, field, file, maxW = 600, maxH = 600, mode = 'contain') => {
    if (!file) return;
    const validationErr = validateImageFile(file, 5);
    if (validationErr) {
      setErr(validationErr);
      return;
    }
    setErr('');
    setMsg('');
    try {
      const dataUrl = await loadImage(file, maxW, maxH, mode);
      if (target === 'brand') setB(field, dataUrl);
      else setL(field, dataUrl);
    } catch {
      setErr('Could not process that image. Please choose a valid PNG, JPG, JPEG, or WEBP file.');
    }
  };

  const handleSave = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const nextBrand = { ...brand };
      const nextLogin = { ...loginCfg };
      for (const field of ['companyLogo', 'loginLogo', 'favicon']) {
        if (nextBrand[field] && String(nextBrand[field]).startsWith('data:')) {
          const uploaded = await uploadImageAsset(nextBrand[field], 'branding');
          nextBrand[field] = uploaded.rawUrl || uploaded.url;
        }
      }
      for (const field of ['logo', 'backgroundImage']) {
        if (nextLogin[field] && String(nextLogin[field]).startsWith('data:')) {
          const uploaded = await uploadImageAsset(nextLogin[field], 'branding');
          nextLogin[field] = uploaded.rawUrl || uploaded.url;
        }
      }
      const res = await updateAppSettings(
        { branding: nextBrand, login_config: nextLogin },
        'Logo & Login Page Customized',
        'Logo & Branding'
      );
      if (res?.settings?.branding) setBrand({ ...DEFAULT_BRANDING, ...res.settings.branding });
      if (res?.settings?.login_config) setLoginCfg({ ...DEFAULT_LOGIN_CONFIG, ...res.settings.login_config });
      setMsg('Logo, branding, and login page customization saved permanently and published.');
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to save changes.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!confirm('Reset login page customization back to defaults?')) return;
    setLoginCfg({ ...DEFAULT_LOGIN_CONFIG });
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await updateAppSettings(
        { login_config: DEFAULT_LOGIN_CONFIG },
        'Login Page Reset',
        'Logo & Branding'
      );
      setMsg('Login page settings reset to default.');
      await onReload();
    } catch (error) {
      setErr(error?.message || 'Failed to reset login settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="panel">
        <h3>Logo &amp; Login Page Customization</h3>
        <p className="muted" style={{ marginTop: 0 }}>
          Customize the login screen appearance, logos, background, card design, and preview before publishing.
        </p>

        <div className="form">
          <label>Application Name on Login<input value={loginCfg.appName} onChange={(e) => setL('appName', e.target.value)} /></label>
          <label>Welcome Heading<input value={loginCfg.welcomeHeading} onChange={(e) => setL('welcomeHeading', e.target.value)} /></label>
          <label className="full">Description Text<textarea rows="2" value={loginCfg.description} onChange={(e) => setL('description', e.target.value)} /></label>

          <label>
            Login Style Mode
            <select value={loginCfg.styleMode} onChange={(e) => setL('styleMode', e.target.value)}>
              <option value="light">Light Login Style</option>
              <option value="dark">Dark Login Style</option>
            </select>
          </label>
          <label>
            Login Card Design
            <select value={loginCfg.cardDesign} onChange={(e) => setL('cardDesign', e.target.value)}>
              <option value="elevated">Elevated Card</option>
              <option value="glass">Glassmorphism Card</option>
              <option value="flat">Minimal Flat Card</option>
              <option value="neumorphic">Neumorphic Card</option>
            </select>
          </label>
          <label>
            Input Field Style
            <select value={loginCfg.inputStyle} onChange={(e) => setL('inputStyle', e.target.value)}>
              <option value="outlined">Outlined</option>
              <option value="filled">Filled</option>
              <option value="underlined">Underlined</option>
            </select>
          </label>
          <label>
            Login Button Colour
            <div className="pw">
              <input type="color" value={loginCfg.buttonColor || '#1d4ed8'} onChange={(e) => setL('buttonColor', e.target.value)} />
              <input value={loginCfg.buttonColor} onChange={(e) => setL('buttonColor', e.target.value)} />
            </div>
          </label>
          <label className="full">
            Login Background (CSS Color or Gradient)
            <input value={loginCfg.background} onChange={(e) => setL('background', e.target.value)} />
          </label>
        </div>

        <div className="form" style={{ marginTop: 14 }}>
          <div className="photo-up">
            {loginCfg.logo ? (
              <img className="preview logo" src={resolveAssetUrl(loginCfg.logo)} alt="Login logo" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            ) : (
              <span className="preview ph">No logo</span>
            )}
            <div>
              <label className="filebtn">
                {loginCfg.logo ? 'Replace Login Logo' : 'Login Logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { uploadImg('login', 'logo', e.target.files[0]); e.target.value = ''; }} />
              </label>
              <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>PNG, JPG, JPEG, or WEBP (max 5 MB)</div>
              {loginCfg.logo && <button type="button" className="ghost" onClick={() => setL('logo', '')}>Remove</button>}
            </div>
          </div>

          <div className="photo-up">
            {loginCfg.backgroundImage ? (
              <img className="preview logo" src={resolveAssetUrl(loginCfg.backgroundImage)} alt="BG" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            ) : (
              <span className="preview ph">No BG</span>
            )}
            <div>
              <label className="filebtn">
                {loginCfg.backgroundImage ? 'Replace Background' : 'Background Image'}
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { uploadImg('login', 'backgroundImage', e.target.files[0], 1200, 900, 'cover'); e.target.value = ''; }} />
              </label>
              {loginCfg.backgroundImage && <button type="button" className="ghost" onClick={() => setL('backgroundImage', '')}>Remove</button>}
            </div>
          </div>
        </div>

        {err && <div className="alert">{err}</div>}
        {msg && <div className="ok-banner">{msg}</div>}

        <div className="row-end">
          <button type="button" onClick={handleReset} disabled={busy}>Reset Login Style</button>
          <button type="button" className="primary btn-icon" onClick={handleSave} disabled={busy}>
            <CheckIcon /> {busy ? 'Publishing...' : 'Publish Changes'}
          </button>
        </div>
      </div>

      <div className="panel">
        <h3>Live Login Page Preview</h3>
        <div className="login-preview-frame">
          <Login branding={brand} loginConfig={loginCfg} previewMode />
        </div>
      </div>
    </div>
  );
}

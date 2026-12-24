import { useState, useEffect } from 'react';
import { loadImage, validateImageFile } from '../utils.js';
import { hasPerm } from '../lib/permissions.js';
import { CheckIcon } from './Icons.jsx';

export default function Company({ company, setCompany, access }) {
  const [f, setF] = useState(company);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const canEdit = hasPerm(access, 'company.edit');

  useEffect(() => {
    setF(company);
  }, [company]);

  const set = (k, v) => {
    setF((p) => ({ ...p, [k]: v }));
    setMsg('');
    setErr('');
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      await setCompany(f);
      setMsg('Details saved. They now appear on ID cards and reports.');
    } catch (error) {
      setErr(error?.message || 'Could not save company details.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h2 className="title">Customer / Company details</h2>
      <div className="panel">
        <div className="form">
          <label>
            Customer Name
            <input disabled={!canEdit} value={f.name || ''} onChange={(e) => set('name', e.target.value)} />
          </label>
          <label>
            ID Card Colour
            <div className="pw">
              <input type="color" disabled={!canEdit} value={f.color || '#1d4ed8'} onChange={(e) => set('color', e.target.value)} />
              <span>{f.color}</span>
            </div>
          </label>
          <label className="full">
            Company Address
            <textarea rows="3" disabled={!canEdit} value={f.address || ''} onChange={(e) => set('address', e.target.value)} />
          </label>
          <div className="full photo-up">
            {f.logo ? (
              <img
                className="preview logo"
                src={f.logo}
                alt="Logo"
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
            ) : (
              <span className="preview ph">No logo</span>
            )}
            {canEdit && (
              <div>
                <label className="filebtn">
                  {f.logo ? 'Replace company logo' : 'Upload company logo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const vErr = validateImageFile(file, 5);
                      if (vErr) { setErr(vErr); return; }
                      try {
                        const dataUrl = await loadImage(file, 400, 400, 'contain');
                        set('logo', dataUrl);
                      } catch {
                        setErr('Could not process that image. Please choose a valid PNG, JPG, JPEG, or WEBP file.');
                      }
                    }}
                  />
                </label>
                <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>PNG, JPG, JPEG, or WEBP (max 5 MB)</div>
                {f.logo && <button type="button" className="ghost" onClick={() => set('logo', '')}>Remove</button>}
              </div>
            )}
          </div>
        </div>
        {err && <div className="alert">{err}</div>}
        {!canEdit && <div className="info-banner">You have view-only access to Customer / Company details.</div>}
        <div className="row-end">
          {msg && <span className="ok">{msg}</span>}
          {canEdit && (
            <button type="button" className="primary btn-icon" onClick={handleSave} disabled={busy}>
              <CheckIcon /> {busy ? 'Saving...' : 'Save details'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

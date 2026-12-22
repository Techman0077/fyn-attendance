import { useState, useEffect } from 'react';
import { fetchPublicQrData, submitPublicQrEmployee, resolveAssetUrl } from '../lib/api.js';
import { BLOOD, loadImage } from '../utils.js';
import { CheckIcon } from './Icons.jsx';

const emptyForm = (defaultSite = '') => ({
  name: '',
  photo: '',
  designation: '',
  site: defaultSite || '',
  contact: '',
  emergency: '',
  blood: '',
  address: '',
  custom_details: {},
});

export default function PublicQrView({ token }) {
  const [meta, setMeta] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [submitted, setSubmitted] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErr('');
    fetchPublicQrData(token)
      .then((res) => {
        if (!active) return;
        setMeta(res);
        setForm(emptyForm(res.default_site || ''));
      })
      .catch((error) => {
        if (active) setErr(error?.message || 'Unable to load registration form.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token]);

  const setField = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const setCustom = (label, v) => setForm((p) => ({
    ...p,
    custom_details: { ...(p.custom_details || {}), [label]: v },
  }));

  const handlePhoto = async (file) => {
    if (!file) return;
    try {
      const dataUrl = await loadImage(file, 300, 360, 'cover');
      setField('photo', dataUrl);
    } catch {
      setErr('Could not read the selected image file. Please try another photo.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!form.name.trim()) {
      return setErr('Please enter your Full Name.');
    }
    const ff = meta?.form_fields || {};
    if (ff.contact && form.contact && !/^[+\d][\d\s-]{6,14}$/.test(form.contact.trim())) {
      return setErr('Please enter a valid Contact Number.');
    }
    if (ff.emergency && form.emergency && !/^[+\d][\d\s-]{6,14}$/.test(form.emergency.trim())) {
      return setErr('Please enter a valid Emergency Contact Number.');
    }
    for (const cf of (meta?.custom_fields || [])) {
      if (cf.required && !String(form.custom_details?.[cf.label] || '').trim()) {
        return setErr(`Please fill in ${cf.label}.`);
      }
    }

    setBusy(true);
    try {
      const res = await submitPublicQrEmployee(token, form);
      setSubmitted(res.employee);
    } catch (error) {
      setErr(error?.message || 'Could not submit your details. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="qr-public-page">
        <div className="panel" style={{ maxWidth: 460, margin: '60px auto', textAlign: 'center' }}>
          <strong>Loading registration form...</strong>
        </div>
      </div>
    );
  }

  if (!meta) {
    return (
      <div className="qr-public-page">
        <div className="panel" style={{ maxWidth: 460, margin: '60px auto', textAlign: 'center' }}>
          <h2 style={{ marginTop: 0 }}>QR Form Unavailable</h2>
          <div className="alert">{err || 'Invalid or expired QR link.'}</div>
        </div>
      </div>
    );
  }

  const ff = meta.form_fields || {};
  const brandColor = meta.branding?.idCardColor || '#1d4ed8';
  const logoSrc = resolveAssetUrl(meta.branding?.companyLogo);

  return (
    <div className="qr-public-page">
      <header className="qr-pub-header" style={{ background: brandColor }}>
        <div className="qr-pub-header-inner">
          {logoSrc && <img src={logoSrc} alt="Company Logo" className="qr-pub-logo" />}
          <div>
            <h1>{meta.title || 'New Employee Registration'}</h1>
            <p>
              {meta.branding?.companyName ? `${meta.branding.companyName} — ` : ''}
              {meta.subtitle || 'Please fill in your details carefully and submit.'}
            </p>
          </div>
        </div>
      </header>

      <main className="qr-pub-main" style={{ maxWidth: 700 }}>
        {submitted ? (
          <div className="panel qr-success-card">
            <div className="qr-success-icon" style={{ background: '#dcfce7', color: '#166534' }}>
              <CheckIcon size={32} />
            </div>
            <h2 style={{ margin: '12px 0 6px' }}>Registration Submitted!</h2>
            <p className="muted" style={{ margin: 0 }}>
              Thank you, <strong>{submitted.name}</strong>. Your employee details have been saved successfully.
            </p>
            <div className="qr-success-id" style={{ borderColor: brandColor, color: brandColor }}>
              <span>Your Employee ID</span>
              <strong>{submitted.code}</strong>
            </div>
            {submitted.site && (
              <p className="muted" style={{ margin: '6px 0 0' }}>Client Site: <strong>{submitted.site}</strong></p>
            )}
            <div style={{ marginTop: 20 }}>
              <button
                type="button"
                className="primary"
                style={{ background: brandColor, borderColor: brandColor }}
                onClick={() => {
                  setSubmitted(null);
                  setForm(emptyForm(meta.default_site || ''));
                  setErr('');
                }}
              >
                Register Another Employee
              </button>
            </div>
          </div>
        ) : (
          <form className="panel" onSubmit={handleSubmit}>
            <h3 style={{ marginTop: 0 }}>Enter Your Details</h3>
            <div className="form">
              <label className="full">
                Full Name *
                <input
                  required
                  placeholder="Enter your full name"
                  value={form.name}
                  onChange={(e) => setField('name', e.target.value)}
                />
              </label>

              {ff.designation && (
                <label>
                  Designation
                  <input
                    placeholder="e.g. Picker, Supervisor, Driver"
                    value={form.designation}
                    onChange={(e) => setField('designation', e.target.value)}
                  />
                </label>
              )}

              {ff.site && (
                <label>
                  Client Site / Warehouse
                  <input
                    list="qr-pub-site-opts"
                    placeholder="Select or enter your site"
                    value={form.site}
                    onChange={(e) => setField('site', e.target.value)}
                  />
                  <datalist id="qr-pub-site-opts">
                    {(meta.sites || []).map((s) => <option key={s} value={s} />)}
                  </datalist>
                </label>
              )}

              {ff.contact && (
                <label>
                  Contact Number
                  <input
                    type="tel"
                    placeholder="e.g. 9876543210"
                    value={form.contact}
                    onChange={(e) => setField('contact', e.target.value)}
                  />
                </label>
              )}

              {ff.emergency && (
                <label>
                  Emergency Contact Number
                  <input
                    type="tel"
                    placeholder="e.g. 9876543211"
                    value={form.emergency}
                    onChange={(e) => setField('emergency', e.target.value)}
                  />
                </label>
              )}

              {ff.blood && (
                <label>
                  Blood Group
                  <select value={form.blood} onChange={(e) => setField('blood', e.target.value)}>
                    <option value="">Select Blood Group</option>
                    {BLOOD.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </label>
              )}

              {ff.address && (
                <label className="full">
                  Full Address
                  <textarea
                    rows="2"
                    placeholder="Enter your complete residential address"
                    value={form.address}
                    onChange={(e) => setField('address', e.target.value)}
                  />
                </label>
              )}

              {(meta.custom_fields || []).map((cf) => (
                <label key={cf.id} className={cf.type === 'textarea' ? 'full' : ''}>
                  {cf.label}{cf.required ? ' *' : ''}
                  {cf.type === 'textarea' ? (
                    <textarea
                      rows="2"
                      required={cf.required}
                      placeholder={cf.placeholder || `Enter ${cf.label}`}
                      value={form.custom_details?.[cf.label] || ''}
                      onChange={(e) => setCustom(cf.label, e.target.value)}
                    />
                  ) : (
                    <input
                      type={cf.type || 'text'}
                      required={cf.required}
                      placeholder={cf.placeholder || `Enter ${cf.label}`}
                      value={form.custom_details?.[cf.label] || ''}
                      onChange={(e) => setCustom(cf.label, e.target.value)}
                    />
                  )}
                </label>
              ))}

              {ff.photo && (
                <div className="full photo-up">
                  {form.photo ? (
                    <img className="preview" src={form.photo} alt="Your photo preview" />
                  ) : (
                    <span className="preview ph">No photo</span>
                  )}
                  <div>
                    <label className="filebtn" style={{ background: brandColor }}>
                      Upload / Take Photo
                      <input type="file" accept="image/*" hidden onChange={(e) => handlePhoto(e.target.files?.[0])} />
                    </label>
                    {form.photo && (
                      <button type="button" className="ghost" onClick={() => setField('photo', '')}>
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {err && <div className="alert">{err}</div>}

            <div className="row-end">
              <button
                type="submit"
                className="primary btn-icon"
                disabled={busy}
                style={{ background: brandColor, borderColor: brandColor }}
              >
                <CheckIcon /> {busy ? 'Submitting...' : 'Submit My Details'}
              </button>
            </div>
          </form>
        )}

        {meta.branding?.companyAddress && (
          <footer className="qr-pub-footer">{meta.branding.companyAddress}</footer>
        )}
      </main>
    </div>
  );
}

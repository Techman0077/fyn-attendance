import { useState, useEffect, useMemo } from 'react';
import { fetchPublicQrData, resolveAssetUrl } from '../lib/api.js';

export default function PublicQrView({ token }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [siteFilter, setSiteFilter] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErr('');
    fetchPublicQrData(token)
      .then((res) => { if (active) setData(res); })
      .catch((error) => { if (active) setErr(error?.message || 'Unable to load employee directory.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const filtered = useMemo(() => {
    if (!data?.employees) return [];
    const needle = q.trim().toLowerCase();
    return data.employees.filter((e) => {
      if (siteFilter && String(e.site || '').trim().toLowerCase() !== siteFilter.toLowerCase()) return false;
      if (!needle) return true;
      return [e.code, e.name, e.designation, e.site, e.blood, e.contact]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [data, q, siteFilter]);

  if (loading) {
    return (
      <div className="qr-public-page">
        <div className="panel" style={{ maxWidth: 460, margin: '60px auto', textAlign: 'center' }}>
          <strong>Loading verified employee details...</strong>
        </div>
      </div>
    );
  }

  if (err || !data) {
    return (
      <div className="qr-public-page">
        <div className="panel" style={{ maxWidth: 460, margin: '60px auto', textAlign: 'center' }}>
          <h2 style={{ marginTop: 0 }}>QR Code Unavailable</h2>
          <div className="alert">{err || 'Invalid or expired QR link.'}</div>
        </div>
      </div>
    );
  }

  const vf = data.visible_fields || {};
  const brandColor = data.branding?.idCardColor || '#1d4ed8';
  const logoSrc = resolveAssetUrl(data.branding?.companyLogo);

  return (
    <div className="qr-public-page">
      <header className="qr-pub-header" style={{ background: brandColor }}>
        <div className="qr-pub-header-inner">
          {logoSrc && <img src={logoSrc} alt="Company Logo" className="qr-pub-logo" />}
          <div>
            <h1>{data.title || 'Employee Details Portal'}</h1>
            {(data.subtitle || data.branding?.companyName) && (
              <p>{data.branding?.companyName ? `${data.branding.companyName} — ` : ''}{data.subtitle}</p>
            )}
          </div>
        </div>
      </header>

      <main className="qr-pub-main">
        {data.custom_fields?.length > 0 && (
          <section className="panel qr-pub-custom-box">
            <div className="qr-pub-custom-grid">
              {data.custom_fields.map((cf) => (
                <div key={cf.id} className="detail-item">
                  <span>{cf.label}</span>
                  <strong>{cf.value || '-'}</strong>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="panel">
          <div className="form" style={{ gridTemplateColumns: data.sites?.length ? '1.5fr 1fr' : '1fr' }}>
            <input
              placeholder="Search employee by name, ID, designation..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {data.sites?.length > 0 && (
              <select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)}>
                <option value="">All Client Sites ({data.employees.length})</option>
                {data.sites.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            )}
          </div>
          <p className="muted" style={{ margin: '10px 0 0', fontSize: 12.5 }}>
            Showing <strong>{filtered.length}</strong> employee{filtered.length === 1 ? '' : 's'}
          </p>
        </section>

        <section className="qr-pub-grid">
          {filtered.map((emp) => {
            const photoSrc = resolveAssetUrl(emp.photo);
            return (
              <article key={emp.id} className="qr-pub-card">
                <div className="qr-pub-card-top">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    {vf.name && <h3 className="qr-pub-name">{emp.name || '-'}</h3>}
                    {vf.code && (
                      <span className="emp-code-badge" style={{ color: brandColor, borderColor: brandColor }}>
                        {emp.code || '-'}
                      </span>
                    )}
                    {vf.designation && <div className="qr-pub-role">{emp.designation || '-'}</div>}
                  </div>
                  {vf.photo && (
                    photoSrc ? (
                      <img src={photoSrc} alt={emp.name || 'Employee'} className="qr-pub-photo" style={{ borderColor: brandColor }} />
                    ) : (
                      <div className="qr-pub-photo qr-pub-photo-ph">NO PHOTO</div>
                    )
                  )}
                </div>

                <dl className="qr-pub-dl">
                  {vf.site && (<><dt>Client Site</dt><dd>{emp.site || '-'}</dd></>)}
                  {vf.contact && (<><dt>Contact</dt><dd>{emp.contact ? <a href={`tel:${emp.contact}`}>{emp.contact}</a> : '-'}</dd></>)}
                  {vf.emergency && (<><dt>Emergency</dt><dd>{emp.emergency ? <a href={`tel:${emp.emergency}`}>{emp.emergency}</a> : '-'}</dd></>)}
                  {vf.blood && (<><dt>Blood Group</dt><dd><span className="blood-pill">{emp.blood || '-'}</span></dd></>)}
                  {vf.ctc && (<><dt>CTC</dt><dd>{Number(emp.ctc || 0).toLocaleString()}</dd></>)}
                  {vf.address && (<><dt>Address</dt><dd className="qr-pub-addr">{emp.address || '-'}</dd></>)}
                </dl>
              </article>
            );
          })}
          {!filtered.length && (
            <div className="panel" style={{ gridColumn: '1 / -1' }}>
              <p className="empty">No matching employees found.</p>
            </div>
          )}
        </section>

        {data.branding?.companyAddress && (
          <footer className="qr-pub-footer">{data.branding.companyAddress}</footer>
        )}
      </main>
    </div>
  );
}

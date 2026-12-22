import { useState } from 'react';
import { flushSync } from 'react-dom';
import { idCardsPdf } from '../pdf.js';
import { fitSingleLinePt } from '../utils.js';
import { hasPerm } from '../lib/permissions.js';
import { DownloadIcon, PrintIcon } from './Icons.jsx';
import EmployeePhoto from './EmployeePhoto.jsx';

export function IdCard({ e, co }) {
  const c = co?.color || '#1d4ed8';
  const namePt = fitSingleLinePt(e.name, 46, 10.2, 6.8);

  return (
    <div className="idcard">
      <div className="id-head" style={{ background: c }}>
        <span className="id-logo">
          {co?.logo ? <img src={co.logo} alt={co.name || 'Company logo'} /> : <span className="id-logo-ph" style={{ color: c }}>LOGO</span>}
        </span>
        <div className="id-head-text">
          <b>{co?.name || 'Customer / Company Name'}</b>
          <small>EMPLOYEE IDENTITY CARD</small>
        </div>
      </div>

      <div className="id-hero">
        <div className="id-identity">
          <div className="id-name" style={{ fontSize: `${namePt}pt` }} title={e.name}>
            {e.name || 'Employee Name'}
          </div>
          <div className="id-code-chip" style={{ color: c, borderColor: c }}>
            {e.code || '-'}
          </div>
          <div className="id-role" title={e.designation}>
            {e.designation || '-'}
          </div>
          {e.site && (
            <div className="id-site-line" title={e.site}>
              {e.site}
            </div>
          )}
        </div>
        <div className="id-photo" style={{ borderColor: c }}>
          <EmployeePhoto src={e.photo} alt={e.name} className="id-photo-img" placeholderText="NO PHOTO" />
        </div>
      </div>

      <div className="id-divider" />

      <dl className="id-details">
        <dt>Employee ID</dt><dd>{e.code || '-'}</dd>
        <dt>Client Site</dt><dd>{e.site || '-'}</dd>
        <dt>Contact No.</dt><dd>{e.contact || '-'}</dd>
        <dt>Emergency No.</dt><dd>{e.emergency || '-'}</dd>
        <dt>Blood Group</dt><dd className="id-blood">{e.blood || '-'}</dd>
        <dt>Address</dt><dd className="id-addr" title={e.address}>{e.address || '-'}</dd>
      </dl>

      <div className="id-foot" style={{ background: c }}>
        <span>{co?.address || ''}</span>
      </div>
    </div>
  );
}

export default function IdCards({ employees, company, access }) {
  const [sel, setSel] = useState('all');
  const [printOne, setPrintOne] = useState(null);
  const canDownload = hasPerm(access, 'idcards.download');
  const canPrint = hasPerm(access, 'idcards.print');

  const list = sel === 'all' ? employees : employees.filter((e) => e.id === sel);
  const dl = () => (list.length ? idCardsPdf(list, company) : alert('Add an employee first.'));

  const handlePrintAll = () => {
    if (!list.length) return alert('Add an employee first.');
    window.print();
  };

  const handlePrintOne = (emp) => {
    const cleanup = () => {
      setPrintOne(null);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    flushSync(() => setPrintOne(emp));
    window.print();
    setTimeout(cleanup, 500);
  };

  return (
    <div>
      <div className={printOne ? 'noprint' : ''}>
        <div className="bar noprint">
          <h2 className="title">ID Cards</h2>
          <select value={sel} onChange={(e) => setSel(e.target.value)} aria-label="Select employee for ID cards">
            <option value="all">All employees ({employees.length})</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.code} - {e.name}</option>)}
          </select>
          {canPrint && (
            <button onClick={handlePrintAll} className="btn-icon">
              <PrintIcon /> Print
            </button>
          )}
          {canDownload && (
            <button className="primary btn-icon" onClick={dl}>
              <DownloadIcon /> Download PDF
            </button>
          )}
        </div>

        <p className="muted noprint">
          Portrait card size: 86 mm × 110 mm (one employee per page). Company colour and all employee details (excluding CTC) are included.
        </p>

        <div className="cards">
          {list.map((e) => (
            <div key={e.id} className="idcard-wrap">
              <IdCard e={e} co={company} />
              {(canPrint || canDownload) && (
                <div className="idcard-actions noprint">
                  {canPrint && (
                    <button type="button" className="btn-sm btn-icon" onClick={() => handlePrintOne(e)}>
                      <PrintIcon size={14} /> Print
                    </button>
                  )}
                  {canDownload && (
                    <button type="button" className="btn-sm primary btn-icon" onClick={() => idCardsPdf([e], company)}>
                      <DownloadIcon size={14} /> Download PDF
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {!list.length && <p className="empty panel">No employees to show.</p>}
      </div>

      {printOne && (
        <div className="print-only-cards">
          <IdCard e={printOne} co={company} />
        </div>
      )}
    </div>
  );
}

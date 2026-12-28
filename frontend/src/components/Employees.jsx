import { useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { BLOOD, uid, today, formatDateDMY, loadImage } from '../utils.js';
import { idCardsPdf } from '../pdf.js';
import {
  upsertEmployee,
  deleteEmployeeById,
  resignEmployeeById,
  fetchRetiredEmployees,
  fetchAdminsList,
  uploadImageAsset,
} from '../lib/api.js';
import { hasPerm } from '../lib/permissions.js';
import { IdCard } from './IdCards.jsx';
import EmployeePhoto from './EmployeePhoto.jsx';
import { EyeIcon, EditIcon, TrashIcon, DownloadIcon, PrintIcon, UserPlusIcon, CloseIcon } from './Icons.jsx';

const blank = { code: '', name: '', photo: '', designation: '', ctc: '', site: '', contact: '', emergency: '', blood: '', address: '', owner_admin_id: '' };
const REQ = {
  code: 'Employee ID',
  name: 'Employee Name',
  designation: 'Designation',
  ctc: 'CTC',
  site: 'Client Site',
  contact: 'Contact Number',
  emergency: 'Emergency Contact Number',
  blood: 'Blood Group',
  address: 'Address',
};

export default function Employees({ employees, setEmployees, setAttendance, company, access }) {
  const [f, setF] = useState(null);
  const [errs, setErrs] = useState({});
  const [apiErr, setApiErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [viewEmpId, setViewEmpId] = useState(null);
  const [printEmp, setPrintEmp] = useState(null);
  const [retiredList, setRetiredList] = useState([]);
  const [adminOptions, setAdminOptions] = useState([]);
  const [showRetired, setShowRetired] = useState(false);
  const [resignTarget, setResignTarget] = useState(null);
  const [resignDate, setResignDate] = useState(today());
  const [resignNote, setResignNote] = useState('');
  const [resignErr, setResignErr] = useState('');
  const [resignBusy, setResignBusy] = useState(false);

  const isSuperAdmin = Boolean(access?.is_super_admin);
  const canAdd = hasPerm(access, 'employees.add');
  const canEdit = hasPerm(access, 'employees.edit');
  const canDelete = hasPerm(access, 'employees.delete');
  const canDownloadId = hasPerm(access, 'idcards.download');
  const canPrintId = hasPerm(access, 'idcards.print');

  useEffect(() => {
    let active = true;
    fetchRetiredEmployees()
      .then((rows) => { if (active) setRetiredList(rows); })
      .catch(() => {});
    if (isSuperAdmin) {
      fetchAdminsList()
        .then((rows) => { if (active) setAdminOptions(rows); })
        .catch(() => {});
    }
    return () => { active = false; };
  }, [isSuperAdmin]);

  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  const list = employees.filter((e) =>
    [e.code, e.name, e.designation, e.site, e.contact, e.blood]
      .join(' ')
      .toLowerCase()
      .includes(q.toLowerCase())
  );

  const viewedEmp = viewEmpId ? employees.find((e) => e.id === viewEmpId) || null : null;

  const save = async () => {
    const isEdit = Boolean(f.id);
    if ((isEdit && !canEdit) || (!isEdit && !canAdd)) {
      setApiErr('Permission denied.');
      return;
    }

    const er = {};
    Object.entries(REQ).forEach(([k, l]) => {
      if (k === 'ctc' && !isSuperAdmin) return;
      if (!String(f[k] ?? '').trim()) er[k] = `${l} is required`;
    });
    ['contact', 'emergency'].forEach((k) => {
      if (f[k] && !/^[+\d][\d\s-]{6,14}$/.test(String(f[k]).trim())) {
        er[k] = 'Enter a valid phone number';
      }
    });
    if (isSuperAdmin && f.ctc !== '' && !(Number(f.ctc) >= 0)) er.ctc = 'CTC must be a number';
    if (f.code && employees.some((e) => e.code.toLowerCase() === String(f.code).trim().toLowerCase() && e.id !== f.id)) {
      er.code = 'This Employee ID already exists';
    }
    if (f.code && !er.code) {
      const codeLower = String(f.code).trim().toLowerCase();
      const retiredHit = retiredList.find((r) => String(r.code_lower || r.code || '').trim().toLowerCase() === codeLower);
      if (retiredHit && retiredHit.employee_id !== f.id) {
        er.code = `Employee ID "${String(f.code).trim()}" belonged to a resigned/removed employee and cannot be reused`;
      }
    }
    setErrs(er);
    setApiErr('');
    if (Object.keys(er).length) return;

    setBusy(true);
    try {
      let photoVal = f.photo || '';
      let photoPublicId = f.photo_public_id || '';
      let photoStorage = f.photo_storage || '';
      let removePhoto = false;

      if (photoVal && photoVal.startsWith('data:')) {
        const uploaded = await uploadImageAsset(photoVal, 'employees');
        photoVal = uploaded.rawUrl || uploaded.url;
        photoPublicId = uploaded.public_id || '';
        photoStorage = uploaded.storage || '';
      } else if (!photoVal && isEdit && f._hadPhoto) {
        removePhoto = true;
        photoPublicId = '';
        photoStorage = '';
      }

      const rec = {
        ...f,
        id: f.id || uid(),
        code: String(f.code).trim(),
        name: String(f.name).trim(),
        photo: photoVal,
        photo_public_id: photoPublicId,
        photo_storage: photoStorage,
      };
      delete rec._hadPhoto;
      if (removePhoto) rec.remove_photo = true;
      else if (isEdit && !photoVal) delete rec.photo;
      if (!isSuperAdmin) delete rec.ctc;
      const saved = await upsertEmployee(rec, isEdit);
      setEmployees((p) => (isEdit ? p.map((e) => (e.id === saved.id ? saved : e)) : [...p, saved]));
      setF(null);
    } catch (error) {
      setApiErr(error?.message || 'Could not save employee.');
    } finally {
      setBusy(false);
    }
  };

  const del = async (e) => {
    if (!canDelete) return;
    if (!confirm(`Delete ${e.name} and all their attendance records?`)) return;
    try {
      const res = await deleteEmployeeById(e);
      setEmployees((p) => p.filter((x) => x.id !== e.id));
      setAttendance((p) => p.filter((a) => a.empId !== e.id));
      if (viewEmpId === e.id) setViewEmpId(null);
      if (res?.retiredCode) {
        fetchRetiredEmployees().then(setRetiredList).catch(() => {});
      }
    } catch (error) {
      alert(error?.message || 'Could not delete employee.');
    }
  };

  const confirmResign = async (ev) => {
    ev.preventDefault();
    if (!resignTarget) return;
    setResignBusy(true);
    setResignErr('');
    try {
      await resignEmployeeById(resignTarget.id, { resignationDate: resignDate, note: resignNote });
      setEmployees((p) => p.filter((x) => x.id !== resignTarget.id));
      if (viewEmpId === resignTarget.id) setViewEmpId(null);
      setResignTarget(null);
      setResignNote('');
      fetchRetiredEmployees().then(setRetiredList).catch(() => {});
    } catch (error) {
      setResignErr(error?.message || 'Could not mark employee as resigned.');
    } finally {
      setResignBusy(false);
    }
  };

  const photo = async (file) => {
    if (file) {
      try {
        set('photo', await loadImage(file, 300, 360, 'cover'));
      } catch {
        alert('Could not read that image.');
      }
    }
  };

  const handleDownloadIdCard = (e) => {
    if (!canDownloadId) return;
    idCardsPdf([e], company);
  };

  const handlePrintIdCard = (e) => {
    if (!canPrintId) return;
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      setPrintEmp(null);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    flushSync(() => setPrintEmp(e));
    window.print();
    setTimeout(() => {
      if (!window.matchMedia || !window.matchMedia('print').matches) cleanup();
    }, 1000);
  };

  const fld = (k, type = 'text', extra = {}) => (
    <label>
      {REQ[k]} *
      <input type={type} value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} {...extra} />
      {errs[k] && <em>{errs[k]}</em>}
    </label>
  );

  return (
    <div>
      <div className={printEmp ? 'noprint' : ''}>
        <div className="bar">
          <h2 className="title">
            Employees <span className="muted">({employees.length})</span>
          </h2>
          <input
            className="search"
            placeholder="Search by name, ID, site..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {retiredList.length > 0 && (
            <button
              type="button"
              className={showRetired ? 'tab-btn active btn-sm' : 'tab-btn btn-sm'}
              onClick={() => setShowRetired((v) => !v)}
            >
              Resigned / Retired IDs ({retiredList.length})
            </button>
          )}
          {canAdd && (
            <button
              className="primary btn-icon"
              onClick={() => {
                setF(blank);
                setErrs({});
                setApiErr('');
              }}
            >
              <UserPlusIcon /> Add employee
            </button>
          )}
        </div>

        <div className="panel tablewrap">
          <table>
            <thead>
              <tr>
                <th>Photo</th>
                <th>ID</th>
                <th>Name</th>
                <th>Designation</th>
                {isSuperAdmin && <th>CTC</th>}
                <th>Client Site</th>
                <th>Contact</th>
                <th>Emergency</th>
                <th>Blood</th>
                <th>Address</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id}>
                  <td>
                    <EmployeePhoto src={e.photo} alt={e.name} className="thumb" />
                  </td>
                  <td><strong>{e.code}</strong></td>
                  <td>{e.name}</td>
                  <td>{e.designation}</td>
                  {isSuperAdmin && <td>{Number(e.ctc || 0).toLocaleString()}</td>}
                  <td>{e.site}</td>
                  <td>{e.contact}</td>
                  <td>{e.emergency}</td>
                  <td><span className="blood-pill">{e.blood}</span></td>
                  <td className="addr-cell" title={e.address}>{e.address}</td>
                  <td className="actions">
                    <div className="action-group">
                      <button
                        type="button"
                        className="btn-sm btn-icon"
                        title="View Employee Details"
                        aria-label={`View ${e.name}`}
                        onClick={() => setViewEmpId(e.id)}
                      >
                        <EyeIcon size={14} /> View
                      </button>
                      {canDownloadId && (
                        <button
                          type="button"
                          className="btn-sm btn-icon primary-outline"
                          title="Download ID Card PDF"
                          aria-label={`Download ID Card for ${e.name}`}
                          onClick={() => handleDownloadIdCard(e)}
                        >
                          <DownloadIcon size={14} /> Download ID Card
                        </button>
                      )}
                      {canPrintId && (
                        <button
                          type="button"
                          className="btn-sm btn-icon"
                          title="Print ID Card"
                          aria-label={`Print ID Card for ${e.name}`}
                          onClick={() => handlePrintIdCard(e)}
                        >
                          <PrintIcon size={14} /> Print ID
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          className="btn-sm btn-icon"
                          title="Edit Employee"
                          onClick={() => {
                            setF({ ...blank, ...e, _hadPhoto: Boolean(e.photo) });
                            setErrs({});
                            setApiErr('');
                          }}
                        >
                          <EditIcon size={14} /> Edit
                        </button>
                      )}
                      {(canEdit || canDelete) && (
                        <button
                          type="button"
                          className="btn-sm danger"
                          title="Mark Employee Resigned (Retires Employee ID permanently)"
                          onClick={() => {
                            setResignTarget(e);
                            setResignDate(today());
                            setResignNote('');
                            setResignErr('');
                          }}
                        >
                          Resign
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          className="btn-sm btn-icon danger"
                          title="Delete Employee"
                          onClick={() => del(e)}
                        >
                          <TrashIcon size={14} /> Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!list.length && (
                <tr>
                  <td colSpan={isSuperAdmin ? 11 : 10} className="empty">
                    {employees.length
                      ? 'No employees match your search.'
                      : 'No employees yet. Select "Add employee" to create the first one.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Resigned / Retired Employee IDs Panel */}
        {showRetired && (
          <div className="panel tablewrap" style={{ marginTop: 14 }}>
            <div className="bar">
              <div>
                <h3 style={{ margin: 0 }}>Resigned / Retired Employee IDs ({retiredList.length})</h3>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  These Employee ID numbers are permanently locked and cannot be reused for new or edited employees.
                </p>
              </div>
              <button type="button" className="btn-sm" onClick={() => setShowRetired(false)}>Hide</button>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Retired ID</th>
                  <th>Employee Name</th>
                  <th>Designation</th>
                  <th>Client Site</th>
                  <th>Status</th>
                  <th>Resignation / Retired Date</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {retiredList.map((r) => (
                  <tr key={r.code_lower || r.code}>
                    <td><strong>{r.code}</strong></td>
                    <td>{r.employee_name || '-'}</td>
                    <td>{r.designation || '-'}</td>
                    <td>{r.site || '-'}</td>
                    <td><span className="tag absent">{r.reason === 'deleted' ? 'Removed' : 'Resigned'}</span></td>
                    <td>{formatDateDMY(r.resignation_date || r.retired_at)}</td>
                    <td>{r.note || '-'}</td>
                  </tr>
                ))}
                {!retiredList.length && (
                  <tr><td colSpan="7" className="empty">No resigned or retired Employee IDs yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Resign Employee Confirmation Modal */}
        {resignTarget && (
          <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && setResignTarget(null)}>
            <div className="dialog" style={{ maxWidth: 480 }}>
              <div className="modal-head">
                <h3>Mark Employee as Resigned</h3>
                <button type="button" className="icon-close" aria-label="Close" onClick={() => setResignTarget(null)}>
                  <CloseIcon size={18} />
                </button>
              </div>
              <form onSubmit={confirmResign}>
                <div className="alert" style={{ marginTop: 0, marginBottom: 14 }}>
                  <strong>{resignTarget.name} ({resignTarget.code})</strong> will be removed from the active employee list. Their attendance history is preserved, and Employee ID <strong>{resignTarget.code}</strong> will be <strong>permanently retired and cannot be reused again</strong>.
                </div>
                <div className="form" style={{ gridTemplateColumns: '1fr' }}>
                  <label>
                    Resignation Date
                    <input
                      type="date"
                      required
                      value={resignDate}
                      onChange={(e) => setResignDate(e.target.value)}
                    />
                  </label>
                  <label>
                    Reason / Note (optional)
                    <textarea
                      rows="2"
                      maxLength={300}
                      placeholder="e.g. Resigned for personal reasons"
                      value={resignNote}
                      onChange={(e) => setResignNote(e.target.value)}
                    />
                  </label>
                </div>
                {resignErr && <div className="alert">{resignErr}</div>}
                <div className="row-end">
                  <button type="button" onClick={() => setResignTarget(null)} disabled={resignBusy}>Cancel</button>
                  <button type="submit" className="danger" disabled={resignBusy}>
                    {resignBusy ? 'Processing...' : `Confirm Resignation (${resignTarget.code})`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Employee Details View Modal */}
        {viewedEmp && (
          <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && setViewEmpId(null)}>
            <div className={`dialog ${isSuperAdmin ? 'dialog-lg' : ''}`}>
              <div className="modal-head">
                <div>
                  <h3>Employee Details</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    {isSuperAdmin ? 'Complete profile & corporate ID card preview' : 'Complete employee profile'}
                  </p>
                </div>
                <button type="button" className="icon-close" aria-label="Close" onClick={() => setViewEmpId(null)}>
                  <CloseIcon size={18} />
                </button>
              </div>

              <div className="emp-view-grid" style={!isSuperAdmin ? { gridTemplateColumns: '1fr' } : undefined}>
                <div className="emp-profile-col">
                  <div className="emp-profile-hero">
                    <EmployeePhoto
                      src={viewedEmp.photo}
                      alt={viewedEmp.name}
                      className="preview emp-detail-photo"
                      placeholderText="No photo"
                    />
                    <div>
                      <span className="emp-code-badge">{viewedEmp.code}</span>
                      <h4 className="emp-detail-name">{viewedEmp.name}</h4>
                      <p className="emp-detail-role">{viewedEmp.designation}</p>
                      <p className="muted" style={{ margin: '4px 0 0' }}>Site: <strong>{viewedEmp.site}</strong></p>
                    </div>
                  </div>

                  <div className="detail-grid">
                    <div className="detail-item"><span>Employee ID</span><strong>{viewedEmp.code || '-'}</strong></div>
                    <div className="detail-item"><span>Full Name</span><strong>{viewedEmp.name || '-'}</strong></div>
                    <div className="detail-item"><span>Designation</span><strong>{viewedEmp.designation || '-'}</strong></div>
                    {isSuperAdmin && (
                      <div className="detail-item"><span>CTC</span><strong>{viewedEmp.ctc !== '' && viewedEmp.ctc != null ? Number(viewedEmp.ctc).toLocaleString() : '-'}</strong></div>
                    )}
                    <div className="detail-item"><span>Client Site</span><strong>{viewedEmp.site || '-'}</strong></div>
                    <div className="detail-item"><span>Blood Group</span><strong><span className="blood-pill">{viewedEmp.blood || '-'}</span></strong></div>
                    <div className="detail-item"><span>Contact Number</span><strong>{viewedEmp.contact || '-'}</strong></div>
                    <div className="detail-item"><span>Emergency Contact Number</span><strong>{viewedEmp.emergency || '-'}</strong></div>
                    <div className="detail-item full"><span>Full Address</span><strong>{viewedEmp.address || '-'}</strong></div>
                    {viewedEmp.custom_details && Object.keys(viewedEmp.custom_details).length > 0 && (
                      Object.entries(viewedEmp.custom_details).map(([label, val]) => (
                        <div className="detail-item" key={label}>
                          <span>{label}</span>
                          <strong>{String(val || '-')}</strong>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {isSuperAdmin && (
                  <div className="emp-card-col">
                    <div className="card-preview-box">
                      <div className="card-preview-label">ID Card Preview (86mm × 110mm)</div>
                      <div className="card-scale-wrap">
                        <IdCard e={viewedEmp} co={company} />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="row-end">
                {canDelete && (
                  <button type="button" className="btn-icon danger" onClick={() => del(viewedEmp)}>
                    <TrashIcon /> Delete
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => {
                      const target = { ...blank, ...viewedEmp, _hadPhoto: Boolean(viewedEmp.photo) };
                      setViewEmpId(null);
                      setF(target);
                      setErrs({});
                      setApiErr('');
                    }}
                  >
                    <EditIcon /> Edit
                  </button>
                )}
                {isSuperAdmin && canPrintId && (
                  <button type="button" className="btn-icon" onClick={() => handlePrintIdCard(viewedEmp)}>
                    <PrintIcon /> Print ID Card
                  </button>
                )}
                {isSuperAdmin && canDownloadId && (
                  <button type="button" className="primary btn-icon" onClick={() => handleDownloadIdCard(viewedEmp)}>
                    <DownloadIcon /> Download ID Card
                  </button>
                )}
                <button type="button" onClick={() => setViewEmpId(null)}>Close</button>
              </div>
            </div>
          </div>
        )}

        {/* Add / Edit Employee Modal */}
        {f && (
          <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && setF(null)}>
            <div className="dialog">
              <div className="modal-head">
                <h3>{f.id ? 'Edit employee' : 'Add employee'}</h3>
                <button type="button" className="icon-close" aria-label="Close" onClick={() => setF(null)}>
                  <CloseIcon size={18} />
                </button>
              </div>
              <div className="form">
                {fld('code')}
                {fld('name')}
                {fld('designation')}
                {isSuperAdmin && fld('ctc', 'number', { min: 0 })}
                {fld('site')}
                {isSuperAdmin && adminOptions.length > 0 && (
                  <label>
                    Assigned Admin (optional)
                    <select value={f.owner_admin_id || ''} onChange={(e) => set('owner_admin_id', e.target.value)}>
                      <option value="">Auto-assign by Client Site</option>
                      {adminOptions.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.full_name} ({a.username}){a.assigned_site ? ` • ${a.assigned_site}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {fld('contact', 'tel')}
                {fld('emergency', 'tel')}
                <label>
                  Blood Group *
                  <select value={f.blood || ''} onChange={(e) => set('blood', e.target.value)}>
                    <option value="">Select</option>
                    {BLOOD.map((b) => <option key={b}>{b}</option>)}
                  </select>
                  {errs.blood && <em>{errs.blood}</em>}
                </label>
                <label className="full">
                  Address *
                  <textarea rows="2" value={f.address || ''} onChange={(e) => set('address', e.target.value)} />
                  {errs.address && <em>{errs.address}</em>}
                </label>
                <div className="full photo-up">
                  {f.photo ? <img className="preview" src={f.photo} alt="Employee preview" /> : <span className="preview ph">No photo</span>}
                  <div>
                    <label className="filebtn">
                      Upload photo
                      <input type="file" accept="image/*" hidden onChange={(e) => photo(e.target.files[0])} />
                    </label>
                    {f.photo && <button type="button" className="ghost" onClick={() => set('photo', '')}>Remove</button>}
                  </div>
                </div>
              </div>
              {apiErr && <div className="alert">{apiErr}</div>}
              <div className="row-end">
                <button type="button" onClick={() => setF(null)}>Cancel</button>
                <button type="button" className="primary" onClick={save} disabled={busy}>
                  {busy ? 'Saving...' : 'Save employee'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {printEmp && (
        <div className="print-only-cards">
          <IdCard e={printEmp} co={company} />
        </div>
      )}
    </div>
  );
}

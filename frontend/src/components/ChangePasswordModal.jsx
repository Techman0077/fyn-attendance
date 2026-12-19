import { useState } from 'react';
import { changeOwnPassword } from '../lib/api.js';
import { CloseIcon, KeyIcon } from './Icons.jsx';

export default function ChangePasswordModal({ username, onClose }) {
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!currentPw || !newPw || !confirmPw) {
      return setErr('All password fields are required.');
    }
    if (newPw.length < 6) {
      return setErr('New password must be at least 6 characters.');
    }
    if (newPw !== confirmPw) {
      return setErr('New password and confirmation do not match.');
    }
    setBusy(true);
    try {
      await changeOwnPassword(currentPw, newPw, username);
      setMsg('Password updated successfully.');
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (error) {
      setErr(error?.message || 'Could not update password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="dialog" style={{ maxWidth: 460 }}>
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <KeyIcon size={18} />
            <h3>Change Password</h3>
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Close">
            <CloseIcon size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="form" style={{ gridTemplateColumns: '1fr' }}>
          <label>
            Current Password
            <input
              type="password"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              autoComplete="current-password"
            />
          </label>
          <label>
            New Password (min 6 characters)
            <input
              type="password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              autoComplete="new-password"
            />
          </label>
          <label>
            Confirm New Password
            <input
              type="password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              autoComplete="new-password"
            />
          </label>

          {err && <div className="alert">{err}</div>}
          {msg && <div className="ok-banner">{msg}</div>}

          <div className="row-end">
            <button type="button" onClick={onClose}>Close</button>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

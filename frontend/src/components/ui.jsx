import { useEffect, useState } from 'react';
import { ROLE_LABELS, STATUS_LABELS, SEVERITY_LABELS } from '../constants.js';

export function Modal({ title, onClose, children, footer, size = '' }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${size}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="x" onClick={onClose} aria-label="ปิด">×</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Confirm({ title = 'ยืนยันการดำเนินการ', message, confirmText = 'ยืนยัน', danger, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={(
        <>
          <button className="btn" onClick={onClose}>ยกเลิก</button>
          <button
            className={`btn ${danger ? 'danger solid' : 'primary'}`}
            disabled={busy}
            onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}
          >{busy ? 'กำลังดำเนินการ…' : confirmText}</button>
        </>
      )}
    >
      <p style={{ margin: 0 }}>{message}</p>
    </Modal>
  );
}

export const StatusBadge = ({ status }) => <span className={`badge b-${status}`}>{STATUS_LABELS[status] || status}</span>;
export const SeverityBadge = ({ severity }) => <span className={`badge b-${severity}`}>{SEVERITY_LABELS[severity] || severity}</span>;
export const RoleBadge = ({ role }) => <span className={`badge b-${role}`}>{ROLE_LABELS[role] || role}</span>;

export function Avatar({ user, size = '' }) {
  if (user?.avatarUrl) return <img className={`avatar ${size}`} src={user.avatarUrl} alt="" />;
  return <div className={`avatar ${size}`}>{(user?.fullName || '?').trim().charAt(0).toUpperCase()}</div>;
}

export const Spinner = ({ text = 'กำลังโหลด…' }) => <div className="spinner">{text}</div>;

export function Pager({ page, pageSize, total, onChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="pager">
      <button className="btn sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>← ก่อนหน้า</button>
      <span>หน้า {page} / {pages} ({total} รายการ)</span>
      <button className="btn sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>ถัดไป →</button>
    </div>
  );
}

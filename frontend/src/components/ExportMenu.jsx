import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';

// Dropdown "Export" button.
//   base   : API path without extension, e.g. '/export/issues'  -> .xlsx / .csv
//   params : current filters (sent as query string)
//   extra  : optional extra menu items [{ label, onClick }]
export default function ExportMenu({ base, params = {}, extra = [], push = false, label = '⬇ ส่งออกข้อมูล' }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const toast = useToast();

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const run = async (ext) => {
    setOpen(false);
    setBusy(true);
    try {
      const name = await api.download(`${base}.${ext}`, params);
      toast.success(`ดาวน์โหลดแล้ว: ${name}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="menu-wrap" ref={ref} style={push ? { marginLeft: 'auto' } : undefined}>
      <button className="btn" disabled={busy} onClick={() => setOpen((o) => !o)}>{busy ? 'กำลังสร้างไฟล์…' : label} ▾</button>
      {open && (
        <div className="menu">
          <button onClick={() => run('xlsx')}>📗 Excel (.xlsx)</button>
          <button onClick={() => run('csv')}>📄 CSV (.csv)</button>
          {extra.map((x) => <button key={x.label} onClick={() => { setOpen(false); x.onClick(); }}>{x.label}</button>)}
        </div>
      )}
    </div>
  );
}

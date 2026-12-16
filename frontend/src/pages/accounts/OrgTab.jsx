import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import { Confirm, Modal, Spinner } from '../../components/ui.jsx';
import ExportMenu from '../../components/ExportMenu.jsx';

function NameForm({ title, initial, onClose, onSubmit }) {
  const [f, setF] = useState({ name: initial?.name || '', description: initial?.description || '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await onSubmit(f); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}
      footer={<><button className="btn" type="button" onClick={onClose}>ยกเลิก</button><button className="btn primary" form="name-form" disabled={busy}>บันทึก</button></>}>
      <form id="name-form" onSubmit={submit}>
        {error && <div className="error-box">{error}</div>}
        <div className="field"><label>ชื่อ *</label><input className="input" required autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="field"><label>คำอธิบาย</label><textarea className="textarea" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
      </form>
    </Modal>
  );
}

export default function OrgTab() {
  const { can } = useAuth();
  const toast = useToast();
  const manage = can('org.manage');
  const [departments, setDepartments] = useState(null);
  const [modal, setModal] = useState(null); // {kind:'dept'|'area', dept?, area?}
  const [del, setDel] = useState(null);

  const load = useCallback(() => api.get('/org').then((r) => setDepartments(r.departments)), []);
  useEffect(() => { load(); }, [load]);

  const doDelete = async () => {
    try {
      await api.del(del.kind === 'dept' ? `/org/departments/${del.item.id}` : `/org/areas/${del.item.id}`);
      toast.success('ลบแล้ว'); load();
    } catch (e) { toast.error(e.message); }
    setDel(null);
  };

  if (!departments) return <Spinner />;
  return (
    <>
      {can('export.admin') && <div className="toolbar"><ExportMenu base="/export/org" label="⬇ ส่งออกแผนก/พื้นที่" /></div>}
      {manage && <div className="toolbar"><button className="btn primary" onClick={() => setModal({ kind: 'dept' })}>＋ เพิ่มแผนก</button></div>}
      {!departments.length && <div className="card empty">ยังไม่มีแผนก</div>}
      {departments.map((d) => (
        <div key={d.id} className="card dept">
          <div className="dept-head">
            <div>
              <h3 style={{ marginBottom: 2 }}>🏭 {d.name}</h3>
              <small style={{ color: 'var(--muted)' }}>{d.description || 'ไม่มีคำอธิบาย'} · ผู้ใช้ {d.userCount} คน</small>
            </div>
            {manage && (
              <div className="actions">
                <button className="btn sm" onClick={() => setModal({ kind: 'area', dept: d })}>＋ เพิ่มพื้นที่</button>
                <button className="btn sm" onClick={() => setModal({ kind: 'dept', dept: d })}>แก้ไข</button>
                <button className="btn sm danger" onClick={() => setDel({ kind: 'dept', item: d })}>ลบ</button>
              </div>
            )}
          </div>
          <div className="area-list">
            {d.areas.map((a) => (
              <div key={a.id} className="area-item">
                <div>📍 <b>{a.name}</b>{a.description && <small> — {a.description}</small>}<br /><small>ปัญหา {a.issueCount} รายการ · ผู้รับผิดชอบ {a.userCount} คน</small></div>
                {manage && (
                  <div className="actions">
                    <button className="btn sm" onClick={() => setModal({ kind: 'area', dept: d, area: a })}>แก้ไข</button>
                    <button className="btn sm danger" onClick={() => setDel({ kind: 'area', item: a })}>ลบ</button>
                  </div>
                )}
              </div>
            ))}
            {!d.areas.length && <small style={{ color: 'var(--muted)' }}>ยังไม่มีพื้นที่ในแผนกนี้</small>}
          </div>
        </div>
      ))}

      {modal?.kind === 'dept' && (
        <NameForm title={modal.dept ? 'แก้ไขแผนก' : 'เพิ่มแผนก'} initial={modal.dept} onClose={() => setModal(null)}
          onSubmit={async (f) => {
            if (modal.dept) await api.patch(`/org/departments/${modal.dept.id}`, f); else await api.post('/org/departments', f);
            toast.success('บันทึกแล้ว'); setModal(null); load();
          }} />
      )}
      {modal?.kind === 'area' && (
        <NameForm title={modal.area ? `แก้ไขพื้นที่ (${modal.dept.name})` : `เพิ่มพื้นที่ใน ${modal.dept.name}`} initial={modal.area} onClose={() => setModal(null)}
          onSubmit={async (f) => {
            if (modal.area) await api.patch(`/org/areas/${modal.area.id}`, f); else await api.post(`/org/departments/${modal.dept.id}/areas`, f);
            toast.success('บันทึกแล้ว'); setModal(null); load();
          }} />
      )}
      {del && (
        <Confirm danger confirmText="ลบ" onClose={() => setDel(null)} onConfirm={doDelete}
          message={del.kind === 'dept' ? `ลบแผนก "${del.item.name}" พร้อมพื้นที่ทั้งหมดในแผนก?` : `ลบพื้นที่ "${del.item.name}"?`} />
      )}
    </>
  );
}

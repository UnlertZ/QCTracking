import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { useToast } from '../../components/Toast.jsx';
import { Avatar, Confirm, Modal, RoleBadge, Spinner } from '../../components/ui.jsx';
import { ROLES, ROLE_LABELS, ROLE_RANK, fmtDate } from '../../constants.js';
import ExportMenu from '../../components/ExportMenu.jsx';

const USER_STATUS = { pending: 'รออนุมัติ', active: 'ใช้งาน', disabled: 'ระงับ' };

function UserForm({ target, departments, onClose, onSaved }) {
  const { user: me } = useAuth();
  const toast = useToast();
  const isNew = !target;
  const self = target?.id === me.id;
  const [f, setF] = useState({
    employeeId: '', password: '', fullName: target?.fullName || '', phone: target?.phone || '',
    role: target?.role || 'staff', status: target?.status || 'active',
    departmentId: target?.departmentId || '', areaIds: target?.areaIds || [],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const toggleArea = (id) => setF((s) => ({ ...s, areaIds: s.areaIds.includes(id) ? s.areaIds.filter((x) => x !== id) : [...s.areaIds, id] }));
  const roleOptions = ROLES.filter((r) => ROLE_RANK[r] <= ROLE_RANK[me.role]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const body = {
        fullName: f.fullName, phone: f.phone, role: f.role, status: f.status,
        departmentId: f.departmentId || null, areaIds: f.areaIds,
      };
      if (isNew) await api.post('/users', { ...body, employeeId: f.employeeId, password: f.password });
      else await api.patch(`/users/${target.id}`, { ...body, ...(f.password ? { password: f.password } : {}) });
      toast.success(isNew ? 'เพิ่มผู้ใช้งานแล้ว' : 'บันทึกข้อมูลผู้ใช้แล้ว');
      onSaved();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <Modal
      title={isNew ? 'เพิ่มผู้ใช้งาน' : `แก้ไขผู้ใช้: ${target.fullName}`}
      onClose={onClose}
      size="mid"
      footer={<><button className="btn" type="button" onClick={onClose}>ยกเลิก</button><button className="btn primary" form="user-form" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button></>}
    >
      <form id="user-form" onSubmit={submit}>
        {error && <div className="error-box">{error}</div>}
        <div className="row">
          <div className="field"><label>ชื่อ-นามสกุล *</label><input className="input" required value={f.fullName} onChange={set('fullName')} /></div>
          <div className="field"><label>เบอร์โทร</label><input className="input" value={f.phone} onChange={set('phone')} /></div>
        </div>
        <div className="row">
          <div className="field"><label>รหัสพนักงาน *</label><input className="input" required disabled={!isNew} value={isNew ? f.employeeId : target.employeeId} onChange={set('employeeId')} autoCapitalize="characters" spellCheck={false} placeholder="เช่น EMP001" />{isNew && <span className="hint">ใช้เป็นชื่อผู้ใช้เข้าสู่ระบบ (แก้ไขภายหลังไม่ได้)</span>}</div>
          <div className="field">
            <label>{isNew ? 'รหัสผ่าน *' : 'ตั้งรหัสผ่านใหม่ (เว้นว่างถ้าไม่เปลี่ยน)'}</label>
            <input className="input" type="password" minLength={8} required={isNew} value={f.password} onChange={set('password')} autoComplete="new-password" />
          </div>
        </div>
        <div className="row three">
          <div className="field">
            <label>สิทธิ์ *</label>
            <select className="select" value={f.role} onChange={set('role')} disabled={self}>
              {roleOptions.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </div>
          <div className="field">
            <label>สถานะ</label>
            <select className="select" value={f.status} onChange={set('status')} disabled={self}>
              <option value="active">ใช้งาน</option>
              <option value="pending">รออนุมัติ</option>
              <option value="disabled">ระงับ</option>
            </select>
          </div>
          <div className="field">
            <label>แผนก</label>
            <select className="select" value={f.departmentId} onChange={set('departmentId')}>
              <option value="">— ไม่ระบุ —</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label>พื้นที่ที่รับผิดชอบ ({f.areaIds.length})</label>
          <div className="area-pick">
            {departments.map((d) => (
              <div key={d.id}>
                <h5>{d.name}</h5>
                {d.areas.map((a) => (
                  <label key={a.id} className="check"><input type="checkbox" checked={f.areaIds.includes(a.id)} onChange={() => toggleArea(a.id)} />{a.name}</label>
                ))}
                {!d.areas.length && <small style={{ color: 'var(--muted)' }}>ยังไม่มีพื้นที่</small>}
              </div>
            ))}
          </div>
          <span className="hint">พนักงานบันทึกปัญหาได้เฉพาะพื้นที่ที่รับผิดชอบ · หัวหน้างานครอบคลุมทั้งแผนกของตน</span>
        </div>
      </form>
    </Modal>
  );
}

export default function UsersTab() {
  const { can, user: me } = useAuth();
  const toast = useToast();
  const manage = can('user.manage');
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [departments, setDepartments] = useState([]);
  const [filters, setFilters] = useState(() => ({ search: '', role: '', status: searchParams.get('status') || '' }));
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await api.get('/users', filters);
      setItems(r.items);
      setPendingCount(r.pendingCount || 0);
    } catch (e) { setError(e.message); }
  }, [filters]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  useEffect(() => { api.get('/org').then((r) => setDepartments(r.departments)); }, []);

  const approve = async (u) => {
    try {
      await api.patch(`/users/${u.id}`, { status: 'active' });
      toast.success(`อนุมัติบัญชี ${u.fullName} แล้ว`);
      load();
    } catch (e) { toast.error(e.message); }
  };

  const deptName = (id) => departments.find((d) => d.id === id)?.name || '—';
  const areaNames = (u) => departments.flatMap((d) => d.areas).filter((a) => u.areaIds.includes(a.id)).map((a) => a.name);

  return (
    <>
      {manage && pendingCount > 0 && (
        <div className="pending-banner">
          <span>⏳ มีผู้สมัครใหม่รออนุมัติ <b>{pendingCount}</b> บัญชี</span>
          {filters.status !== 'pending'
            ? <button className="btn sm primary" onClick={() => setFilters({ ...filters, status: 'pending' })}>ดูรายการรออนุมัติ</button>
            : <button className="btn sm" onClick={() => setFilters({ ...filters, status: '' })}>แสดงทั้งหมด</button>}
        </div>
      )}
      <div className="toolbar">
        <input className="input grow" placeholder="🔍 ค้นหาชื่อ / รหัสพนักงาน" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} />
        <select className="select" value={filters.role} onChange={(e) => setFilters({ ...filters, role: e.target.value })}>
          <option value="">ทุกสิทธิ์</option>
          {ROLES.filter((r) => me.role === 'developer' || r !== 'developer').map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </select>
        <select className="select" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="">ทุกสถานะ</option><option value="pending">รออนุมัติ</option><option value="active">ใช้งาน</option><option value="disabled">ระงับ</option>
        </select>
        {manage && <ExportMenu base="/export/users" params={filters} push />}
        {manage && <button className="btn primary" onClick={() => setForm({})}>＋ เพิ่มผู้ใช้งาน</button>}
      </div>
      {error && <div className="error-box">{error}</div>}
      {!items ? <Spinner /> : (
        <div className="card" style={{ padding: 0 }}>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>ผู้ใช้งาน (รหัสพนักงาน)</th><th>สิทธิ์</th><th>แผนก</th><th>พื้นที่รับผิดชอบ</th><th>สถานะ</th><th>เข้าใช้ล่าสุด</th>{manage && <th />}</tr></thead>
              <tbody>
                {items.map((u) => {
                  const locked = ROLE_RANK[u.role] > ROLE_RANK[me.role];
                  return (
                    <tr key={u.id}>
                      <td><div className="userline"><Avatar user={u} size="sm" /><div><b>{u.fullName}</b>{u.id === me.id && ' (คุณ)'}<small>{u.employeeId}</small></div></div></td>
                      <td><RoleBadge role={u.role} /></td>
                      <td>{deptName(u.departmentId)}</td>
                      <td style={{ maxWidth: 240 }}>{areaNames(u).join(', ') || '—'}</td>
                      <td><span className={`badge b-${u.status}`}>{USER_STATUS[u.status] || u.status}</span></td>
                      <td>{fmtDate(u.lastLoginAt)}</td>
                      {manage && (
                        <td><div className="actions">
                          {u.status === 'pending' && <button className="btn sm primary" disabled={locked} onClick={() => approve(u)}>✔ อนุมัติ</button>}
                          <button className="btn sm" disabled={locked} onClick={() => setForm({ target: u })}>แก้ไข</button>
                          <button className="btn sm danger" disabled={locked || u.id === me.id} onClick={() => setDel(u)}>ลบ</button>
                        </div></td>
                      )}
                    </tr>
                  );
                })}
                {!items.length && <tr><td colSpan={7} className="empty">ไม่พบผู้ใช้งาน</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {form && <UserForm target={form.target} departments={departments} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}
      {del && (
        <Confirm danger confirmText="ลบผู้ใช้" message={`ลบผู้ใช้ "${del.fullName}" ถาวร? (หากมีประวัติบันทึกปัญหา ให้ใช้การระงับบัญชีแทน)`}
          onClose={() => setDel(null)}
          onConfirm={async () => { try { await api.del(`/users/${del.id}`); toast.success('ลบแล้ว'); load(); } catch (e) { toast.error(e.message); } setDel(null); }} />
      )}
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { Avatar, RoleBadge } from '../components/ui.jsx';
import { compressImage, fmtDate } from '../constants.js';

export default function Profile() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const fileRef = useRef(null);
  const [f, setF] = useState({ fullName: user.fullName, phone: user.phone });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState('');
  const [org, setOrg] = useState([]);
  const [meta, setMeta] = useState(null);

  useEffect(() => {
    api.get('/org').then((r) => setOrg(r.departments));
    api.get('/meta/roles').then(setMeta);
  }, []);

  const dept = org.find((d) => d.id === user.departmentId);
  const areas = org.flatMap((d) => d.areas.map((a) => ({ ...a, dept: d.name }))).filter((a) => user.areaIds.includes(a.id));
  const myPerms = meta?.permissions.filter((p) => user.permissions.includes(p.key)) || [];

  const saveProfile = async (e) => {
    e.preventDefault(); setBusy('profile');
    try { setUser((await api.patch('/profile', f)).user); toast.success('บันทึกโปรไฟล์แล้ว'); } catch (err) { toast.error(err.message); } finally { setBusy(''); }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    if (pw.newPassword !== pw.confirm) return toast.error('รหัสผ่านใหม่ไม่ตรงกัน');
    setBusy('pw');
    try {
      await api.post('/profile/password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
      toast.success('เปลี่ยนรหัสผ่านแล้ว');
    } catch (err) { toast.error(err.message); } finally { setBusy(''); }
  };

  const uploadAvatar = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setBusy('avatar');
    try {
      const fd = new FormData();
      fd.append('file', await compressImage(file, 600));
      setUser((await api.upload('/profile/avatar', fd)).user);
      toast.success('อัปเดตรูปโปรไฟล์แล้ว');
    } catch (err) { toast.error(err.message); } finally { setBusy(''); }
  };

  const removeAvatar = async () => {
    try { setUser((await api.del('/profile/avatar')).user); } catch (err) { toast.error(err.message); }
  };

  return (
    <>
      <div className="page-head"><div><h1>โปรไฟล์</h1><p>ข้อมูลส่วนตัวและความปลอดภัยของบัญชี</p></div></div>
      <div className="grid cols-eq" style={{ alignItems: 'start' }}>
        <div className="grid">
          <div className="card">
            <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
              <Avatar user={user} size="lg" />
              <div>
                <h3 style={{ marginBottom: 4 }}>{user.fullName}</h3>
                <RoleBadge role={user.role} />
                <div style={{ color: 'var(--muted)', fontSize: 13, marginTop: 6 }}>รหัสพนักงาน: {user.employeeId}</div>
                <div style={{ marginTop: 10, display: 'flex', gap: 6 }}>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={uploadAvatar} />
                  <button className="btn sm" disabled={busy === 'avatar'} onClick={() => fileRef.current.click()}>เปลี่ยนรูป</button>
                  {user.avatarUrl && <button className="btn sm danger" onClick={removeAvatar}>ลบรูป</button>}
                </div>
              </div>
            </div>
            <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '18px 0' }} />
            <dl className="kv">
              <dt>แผนก</dt><dd>{dept?.name || '—'}</dd>
              <dt>พื้นที่ที่รับผิดชอบ</dt>
              <dd>{areas.length ? areas.map((a) => <div key={a.id}>📍 {a.dept} › {a.name}</div>) : user.role === 'admin' || user.role === 'developer' ? 'ทุกพื้นที่' : '—'}</dd>
              <dt>สมัครเมื่อ</dt><dd>{fmtDate(user.createdAt)}</dd>
              <dt>เข้าใช้ล่าสุด</dt><dd>{fmtDate(user.lastLoginAt)}</dd>
            </dl>
          </div>
          <div className="card">
            <h3>สิทธิ์ที่คุณมี</h3>
            <div className="perm-list">{myPerms.map((p) => <span key={p.key} className="chip">✔ {p.label}</span>)}</div>
          </div>
        </div>

        <div className="grid">
          <form className="card" onSubmit={saveProfile}>
            <h3>แก้ไขข้อมูลส่วนตัว</h3>
            <div className="field"><label>ชื่อ-นามสกุล</label><input className="input" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></div>
            <div className="field"><label>เบอร์โทร</label><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            <div className="field"><label>รหัสพนักงาน</label><input className="input" disabled value={user.employeeId} /></div>
            <button className="btn primary" disabled={busy === 'profile'}>บันทึก</button>
          </form>
          <form className="card" onSubmit={savePassword}>
            <h3>เปลี่ยนรหัสผ่าน</h3>
            <div className="field"><label>รหัสผ่านปัจจุบัน</label><input className="input" type="password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} autoComplete="current-password" /></div>
            <div className="field"><label>รหัสผ่านใหม่</label><input className="input" type="password" required minLength={8} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} autoComplete="new-password" /></div>
            <div className="field"><label>ยืนยันรหัสผ่านใหม่</label><input className="input" type="password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" /></div>
            <button className="btn primary" disabled={busy === 'pw'}>เปลี่ยนรหัสผ่าน</button>
          </form>
        </div>
      </div>
    </>
  );
}

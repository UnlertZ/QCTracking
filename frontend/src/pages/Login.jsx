import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import heroImg from '../assets/login-hero.jpg';
import logoImg from '../assets/jde-peets-logo.png';

export default function Login({ mode }) {
  const isReg = mode === 'register';
  const { login, register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ fullName: '', employeeId: '', departmentId: '', password: '', confirm: '' });
  const [departments, setDepartments] = useState([]);
  const [firstAdmin, setFirstAdmin] = useState(false);
  const [done, setDone] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    setError('');
    setDone(null);
    setFirstAdmin(false);
    if (isReg) {
      api.get('/auth/departments')
        .then((r) => {
          setDepartments(r.departments || []);
          setFirstAdmin(!!r.firstUserAdmin);
        })
        .catch(() => {});
    }
  }, [isReg]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (isReg && f.password !== f.confirm) return setError('รหัสผ่านยืนยันไม่ตรงกัน');
    setBusy(true);
    try {
      if (isReg) {
        const res = await register({
          fullName: f.fullName,
          employeeId: f.employeeId,
          departmentId: f.departmentId,
          password: f.password,
        });
        if (res?.pendingApproval) {
          const deptName = departments.find((d) => d.id === f.departmentId)?.name || '';
          setDone({ ...res.user, departmentName: deptName, message: res.message });
          setF({ fullName: '', employeeId: '', departmentId: '', password: '', confirm: '' });
          return;
        }
      } else {
        await login(f.employeeId, f.password);
      }
      nav('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <img className="auth-hero-img" src={heroImg} alt="" />
        <div className="auth-hero-scrim" />
        <div className="auth-hero-content">
          <img className="auth-logo" src={logoImg} alt="JDE Peet's" />
          <div className="auth-rule" />
          <h1 className="brand-title">QC Issue Tracking</h1>
        </div>
      </section>
      <section className="auth-form">
        {isReg && done ? (
          <div className="auth-card card" style={{ padding: 28 }}>
            <h2>ส่งคำขอสมัครสมาชิกแล้ว</h2>
            <div className="success-box" style={{ marginTop: 12 }}>
              <b>⏳ รอแอดมินอนุมัติ</b>
              <p style={{ margin: '6px 0 0' }}>{done.message}</p>
            </div>
            <dl className="kv" style={{ margin: '14px 0 20px' }}>
              <dt>ชื่อ-นามสกุล</dt><dd>{done.fullName}</dd>
              <dt>รหัสพนักงาน</dt><dd>{done.employeeId}</dd>
              <dt>แผนก</dt><dd>{done.departmentName || '—'}</dd>
            </dl>
            <Link className="btn primary block" to="/login">กลับไปหน้าเข้าสู่ระบบ</Link>
          </div>
        ) : (
          <form className="auth-card card" onSubmit={submit} style={{ padding: 28 }}>
            <h2>{isReg ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</h2>
            <p style={{ color: 'var(--muted)', marginTop: 0 }}>
              {isReg
                ? (firstAdmin
                  ? 'ยังไม่มีผู้ใช้งานในระบบ บัญชีแรกที่สมัครจะเป็นแอดมินและเข้าใช้งานได้ทันที'
                  : 'หลังสมัครสมาชิกต้องรอแอดมินอนุมัติก่อนจึงจะเข้าสู่ระบบได้')
                : 'ยินดีต้อนรับกลับ'}
            </p>
            {error && <div className="error-box">{error}</div>}
            {isReg && (
              <div className="field"><label>ชื่อ-นามสกุล</label><input className="input" required value={f.fullName} onChange={set('fullName')} autoComplete="name" /></div>
            )}
            <div className="field">
              <label>รหัสพนักงาน</label>
              <input className="input" required value={f.employeeId} onChange={set('employeeId')} autoComplete="username" autoCapitalize="characters" spellCheck={false} placeholder="เช่น EMP001" />
              {isReg && <span className="hint">ใช้ตัวอักษรอังกฤษ ตัวเลข . _ - (อย่างน้อย 3 ตัว) ใช้เป็นชื่อผู้ใช้สำหรับเข้าสู่ระบบ</span>}
            </div>
            {isReg && (
              <div className="field">
                <label>แผนก</label>
                <select className="select" required value={f.departmentId} onChange={set('departmentId')}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
            )}
            <div className="field">
              <label>รหัสผ่าน</label>
              <input className="input" type="password" required minLength={isReg ? 8 : 1} value={f.password} onChange={set('password')} autoComplete={isReg ? 'new-password' : 'current-password'} />
              {isReg && <span className="hint">อย่างน้อย 8 ตัวอักษร</span>}
            </div>
            {isReg && (
              <div className="field"><label>ยืนยันรหัสผ่าน</label><input className="input" type="password" required value={f.confirm} onChange={set('confirm')} autoComplete="new-password" /></div>
            )}
            <button className="btn primary block" disabled={busy}>{busy ? 'กรุณารอสักครู่…' : isReg ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</button>
            <p style={{ textAlign: 'center', marginBottom: 0 }}>
              {isReg ? <>มีบัญชีอยู่แล้ว? <Link to="/login">เข้าสู่ระบบ</Link></> : <>ยังไม่มีบัญชี? <Link to="/register">สมัครสมาชิก</Link></>}
            </p>
          </form>
        )}
      </section>
    </div>
  );
}

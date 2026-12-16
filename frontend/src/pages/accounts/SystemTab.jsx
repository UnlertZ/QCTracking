import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { Spinner } from '../../components/ui.jsx';

const Status = ({ ok }) => <><span className={`dot ${ok ? 'ok' : 'bad'}`} />{ok ? 'เชื่อมต่อได้' : 'เชื่อมต่อไม่ได้'}</>;

export default function SystemTab() {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get('/system/info').then(setInfo).catch((e) => setError(e.message)); }, []);
  if (error) return <div className="error-box">{error}</div>;
  if (!info) return <Spinner />;
  const azure = (p) => (p === 'azure' ? <span className="badge b-admin">Azure</span> : <span className="badge b-guest">Local</span>);
  return (
    <div className="grid cols-eq">
      <div className="card">
        <h3>การเชื่อมต่อ</h3>
        <dl className="kv">
          <dt>ฐานข้อมูล</dt><dd>{azure(info.database.provider)} {info.database.label}<br /><Status ok={info.database.ok} /></dd>
          <dt>เก็บไฟล์รูปภาพ</dt><dd>{azure(info.storage.provider)} {info.storage.label}<br /><Status ok={info.storage.ok} /></dd>
        </dl>
        <p className="info-box" style={{ marginTop: 14 }}>
          สลับไป Azure โดยตั้งค่า <code>DB_PROVIDER=azure</code> และ <code>STORAGE_PROVIDER=azure</code> ใน environment ของ backend (ดู README)
        </p>
      </div>
      <div className="card">
        <h3>ข้อมูลระบบ</h3>
        <dl className="kv">
          <dt>Environment</dt><dd>{info.environment}</dd>
          <dt>Node.js</dt><dd>{info.node}</dd>
          <dt>Host</dt><dd>{info.host}</dd>
          <dt>Uptime</dt><dd>{Math.floor(info.uptimeSeconds / 3600)} ชม. {Math.floor((info.uptimeSeconds % 3600) / 60)} นาที</dd>
          <dt>ผู้ใช้</dt><dd>{info.counts.users}</dd>
          <dt>แผนก / พื้นที่</dt><dd>{info.counts.departments} / {info.counts.areas}</dd>
          <dt>ปัญหา / รูปภาพ</dt><dd>{info.counts.issues} / {info.counts.photos}</dd>
        </dl>
      </div>
    </div>
  );
}

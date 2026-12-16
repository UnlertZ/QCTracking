import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { RoleBadge, Spinner } from '../../components/ui.jsx';

export default function RolesTab() {
  const [meta, setMeta] = useState(null);
  useEffect(() => { api.get('/meta/roles').then(setMeta); }, []);
  if (!meta) return <Spinner />;
  return (
    <div className="card" style={{ padding: 0 }}>
      <div className="table-wrap">
        <table className="tbl matrix">
          <thead>
            <tr><th>การดำเนินการ</th>{meta.roles.map((r) => <th key={r.key}><RoleBadge role={r.key} /></th>)}</tr>
          </thead>
          <tbody>
            {meta.permissions.map((p) => (
              <tr key={p.key}>
                <td>{p.label}</td>
                {meta.roles.map((r) => <td key={r.key}>{p.roles.includes(r.key) ? <span className="yes">✔</span> : <span className="no">—</span>}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ padding: '12px 16px', color: 'var(--muted)', fontSize: 13 }}>
        สิทธิ์เป็นลำดับขั้น: {meta.roles.map((r) => r.label).join(' < ')} · พนักงาน/หัวหน้างานดำเนินการได้เฉพาะพื้นที่และแผนกที่รับผิดชอบ ·
        แอดมินกำหนดสิทธิ์ได้ไม่สูงกว่าตนเอง
      </div>
    </div>
  );
}

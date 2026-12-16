import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Spinner, StatusBadge, SeverityBadge } from '../components/ui.jsx';
import PeriodPicker, { formatPeriodLabel } from '../components/PeriodPicker.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import { fmtDate, SEVERITY_LABELS } from '../constants.js';

const SEV_COLORS = { critical: '#7f1d1d', high: '#dc2626', medium: '#f59e0b', low: '#0ea5e9' };
const RANGE_LABELS = {
  '7d': '7 วันล่าสุด (รายวัน)',
  '14d': '14 วันล่าสุด (รายวัน)',
  '30d': '30 วันล่าสุด (รายวัน)',
  '12w': '12 สัปดาห์ล่าสุด (รายสัปดาห์)',
  '12m': '12 เดือนล่าสุด (รายเดือน)',
};

export default function Dashboard() {
  const { user, can } = useAuth();
  const [data, setData] = useState(null);
  const [period, setPeriod] = useState('all');
  const [periodValue, setPeriodValue] = useState('');
  const [range, setRange] = useState('14d');
  const [showAllDepts, setShowAllDepts] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    api.get('/dashboard', { period, ...(period !== 'all' ? { periodValue } : { range }) })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [period, periodValue, range]);

  if (error) return <div className="error-box">{error}</div>;
  if (!data) return <Spinner />;
  const t = data.totals;
  const periodLabel = formatPeriodLabel(period, periodValue);
  const periodQuery = period !== 'all' ? { period, periodValue } : {};
  const qs = new URLSearchParams(periodQuery).toString();
  const progressLink = qs ? `/progress?${qs}` : '/progress';

  const trendTitle = period === 'day'
    ? `แนวโน้มรายชั่วโมง: พบปัญหา vs แก้ไขแล้ว (${periodLabel})`
    : period === 'week'
      ? `แนวโน้มรายวันในสัปดาห์ (${periodLabel})`
      : period === 'month'
        ? `แนวโน้มรายวันในเดือน (${periodLabel})`
        : `แนวโน้ม: พบปัญหา vs แก้ไขแล้ว (${RANGE_LABELS[range] || ''})`;

  const kpis = [
    { l: 'ปัญหาทั้งหมด', v: t.total, c: '#6f4423' },
    { l: 'เปิดอยู่', v: t.open, c: '#dc2626' },
    { l: 'กำลังแก้ไข', v: t.inProgress, c: '#d97706' },
    { l: 'รอตรวจสอบ', v: t.resolved, c: '#2563eb' },
    { l: 'ปิดงาน', v: t.closed, c: '#16a34a' },
    { l: 'วิกฤตที่ค้างอยู่', v: t.criticalPending, c: '#7f1d1d' },
  ];

  const activeDepts = [...data.byDepartment].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const nonZeroDepts = activeDepts.filter((d) => d.total > 0);
  const deptChartData = showAllDepts ? activeDepts : (nonZeroDepts.length ? nonZeroDepts : activeDepts.slice(0, 8));

  return (
    <>
      {data.pendingUsers > 0 && can('user.manage') && (
        <div className="pending-banner" style={{ marginBottom: 16 }}>
          <span>⏳ มีผู้สมัครใหม่รออนุมัติ <b>{data.pendingUsers}</b> บัญชี</span>
          <Link className="btn sm primary" to="/accounts?status=pending">ไปหน้าอนุมัติ →</Link>
        </div>
      )}
      {t.resolved > 0 && can('issue.close') && (
        <div className="review-banner" style={{ marginBottom: 16 }}>
          <span>🔍 มีงานแก้ไขรอแอดมินตรวจสอบและอนุมัติปิดงาน <b>{t.resolved}</b> รายการ</span>
          <Link className="btn sm primary" to="/progress?status=resolved">ไปตรวจสอบ →</Link>
        </div>
      )}
      <div className="page-head">
        <div>
          <h1>แดชบอร์ด</h1>
          <p>
            สวัสดี {user.fullName} · ช่วงเวลา: <b>{periodLabel}</b> · งานค้างที่เกี่ยวข้องกับคุณ <b>{t.myPending}</b> รายการ
            {t.avgResolveHours != null && <> · เวลาแก้ไขเฉลี่ย {t.avgResolveHours} ชม.</>}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {can('export.issues') && (
            <ExportMenu
              base="/export/issues"
              params={periodQuery}
              extra={[{ label: '🖨 รายงานพร้อมรูป Before/After (พิมพ์ / PDF)', onClick: () => window.open(`/report${qs ? `?${qs}` : ''}`, '_blank') }]}
            />
          )}
          <Link className="btn primary" to={progressLink}>ดูรายการงาน →</Link>
        </div>
      </div>

      <div className="card" style={{ padding: '12px 16px', marginBottom: 16 }}>
        <PeriodPicker
          period={period}
          value={periodValue}
          onChange={(p, v) => { setPeriod(p); setPeriodValue(v); }}
        >
          {period === 'all' && (
            <select className="select sm-in" value={range} onChange={(e) => setRange(e.target.value)} aria-label="ช่วงแนวโน้ม">
              <option value="7d">แนวโน้ม: 7 วันล่าสุด</option>
              <option value="14d">แนวโน้ม: 14 วันล่าสุด</option>
              <option value="30d">แนวโน้ม: 30 วันล่าสุด</option>
              <option value="12w">แนวโน้ม: รายสัปดาห์ (12 สัปดาห์)</option>
              <option value="12m">แนวโน้ม: รายเดือน (12 เดือน)</option>
            </select>
          )}
        </PeriodPicker>
      </div>

      <div className="grid kpis">
        {kpis.map((k) => (
          <div key={k.l} className="card kpi" style={{ '--accent': k.c }}>
            <span className="v" style={{ color: k.c }}>{k.v}</span>
            <span className="l">{k.l}</span>
          </div>
        ))}
      </div>

      <div className="grid cols-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h3>{trendTitle}</h3>
          <div style={{ height: 270 }}>
            <ResponsiveContainer>
              <AreaChart data={data.trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5ddd2" />
                <XAxis dataKey="label" fontSize={12} minTickGap={16} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Legend />
                <Area type="linear" dataKey="created" name="พบปัญหา" stroke="#dc2626" fill="#fecaca" />
                <Area type="linear" dataKey="resolved" name="ส่งแก้ไขแล้ว" stroke="#16a34a" fill="#bbf7d0" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <h3>งานค้างตามความรุนแรง</h3>
          <div style={{ height: 270 }}>
            <ResponsiveContainer>
              <BarChart data={data.bySeverity.map((s) => ({ ...s, name: SEVERITY_LABELS[s.severity] }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5ddd2" vertical={false} />
                <XAxis dataKey="name" fontSize={12} interval={0} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="count" name="จำนวน" radius={[6, 6, 0, 0]}>
                  {data.bySeverity.map((s) => <Cell key={s.severity} fill={SEV_COLORS[s.severity]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid cols-eq" style={{ marginBottom: 16 }}>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>แยกตามแผนก</h3>
            {activeDepts.length > deptChartData.length || showAllDepts ? (
              <button type="button" className="btn sm" onClick={() => setShowAllDepts((s) => !s)}>
                {showAllDepts ? 'แสดงเฉพาะที่มีปัญหา' : `แสดงทุกแผนก (${activeDepts.length})`}
              </button>
            ) : null}
          </div>
          <div style={{ maxHeight: 300, overflowY: 'auto' }}>
            <div style={{ height: Math.max(220, deptChartData.length * 34) }}>
              <ResponsiveContainer>
                <BarChart data={deptChartData} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5ddd2" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} fontSize={12} />
                  <YAxis type="category" dataKey="name" width={165} fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="pending" name="ค้างอยู่" stackId="a" fill="#f59e0b" />
                  <Bar dataKey="total" name="ทั้งหมด" fill="#6f4423" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
        <div className="card">
          <h3>พื้นที่ที่พบปัญหามากที่สุด</h3>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>พื้นที่</th><th>แผนก</th><th>ค้าง</th><th>ทั้งหมด</th></tr></thead>
              <tbody>
                {data.byArea.map((a) => (
                  <tr key={a.id}><td>{a.name}</td><td>{a.departmentName}</td><td>{a.pending}</td><td>{a.total}</td></tr>
                ))}
                {!data.byArea.length && <tr><td colSpan={4} className="empty">ยังไม่มีข้อมูล</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>ปัญหาล่าสุด{period !== 'all' ? ` (${periodLabel})` : ''}</h3>
          <Link to={progressLink}>ดูทั้งหมด →</Link>
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>เลขที่</th><th>หัวข้อ</th><th>พื้นที่</th><th>ความรุนแรง</th><th>สถานะ</th><th>วันที่พบ</th></tr></thead>
            <tbody>
              {data.recent.map((r) => (
                <tr key={r.id}>
                  <td><span className="issue-no">{r.issueNo}</span></td>
                  <td><Link to={`/progress?issue=${r.id}`}>{r.title}</Link></td>
                  <td>{r.areaName}</td>
                  <td><SeverityBadge severity={r.severity} /></td>
                  <td><StatusBadge status={r.status} /></td>
                  <td>{fmtDate(r.foundAt || r.createdAt)}</td>
                </tr>
              ))}
              {!data.recent.length && <tr><td colSpan={6} className="empty">ไม่มีรายการปัญหาในช่วงเวลาที่เลือก</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

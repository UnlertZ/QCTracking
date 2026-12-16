import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Pager, SeverityBadge, Spinner, StatusBadge } from '../components/ui.jsx';
import IssueForm from '../components/IssueForm.jsx';
import IssueDetail from '../components/IssueDetail.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import PeriodPicker, { defaultPeriodValue, formatPeriodLabel } from '../components/PeriodPicker.jsx';
import { SEVERITY_LABELS, STATUS_LABELS, fmtDate } from '../constants.js';

const PAGE_SIZE = 12;
const empty = { search: '', status: '', severity: '', departmentId: '', areaId: '', mine: '', period: 'all', periodValue: '' };

export default function Working() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState(() => {
    const p = params.get('period');
    const period = ['day', 'week', 'month'].includes(p) ? p : 'all';
    const periodValue = period === 'all' ? '' : (params.get('periodValue') || defaultPeriodValue(period));
    const st = params.get('status');
    const status = ['open', 'in_progress', 'resolved', 'closed'].includes(st) ? st : '';
    return { ...empty, status, period, periodValue };
  });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // { issue? }
  const detailId = params.get('issue');

  useEffect(() => { api.get('/org').then((r) => setDepartments(r.departments)).catch(() => {}); }, []);

  const load = useCallback(async () => {
    try {
      setError('');
      setData(await api.get('/issues', { ...filters, page, pageSize: PAGE_SIZE }));
    } catch (e) { setError(e.message); }
  }, [filters, page]);

  // debounce search typing
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const setFilter = (k, v) => { setFilters((f) => ({ ...f, [k]: v, ...(k === 'departmentId' ? { areaId: '' } : {}) })); setPage(1); };
  const setPeriod = (period, periodValue) => { setFilters((f) => ({ ...f, period, periodValue })); setPage(1); };
  const openDetail = (id) => {
    const next = new URLSearchParams(params);
    if (id) next.set('issue', id); else next.delete('issue');
    setParams(next);
  };
  const areas = departments.find((d) => d.id === filters.departmentId)?.areas || departments.flatMap((d) => d.areas);
  const queryFilters = { ...filters, ...(filters.period === 'all' ? { period: '', periodValue: '' } : {}) };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>งาน</h1>
          <p>บันทึกปัญหา QC/QA พร้อมรูป Before / After แยกตามแผนก พื้นที่ และช่วงเวลา</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {can('export.issues') && (
            <ExportMenu
              base="/export/issues"
              params={queryFilters}
              extra={[{ label: '🖨 รายงานพร้อมรูป Before/After (พิมพ์ / PDF)', onClick: () => window.open(`/report?${new URLSearchParams(Object.entries(queryFilters).filter(([, v]) => v)).toString()}`, '_blank') }]}
            />
          )}
          {can('issue.create') && <button className="btn primary" onClick={() => setForm({})}>＋ บันทึกปัญหาใหม่</button>}
        </div>
      </div>

      <div className="card" style={{ padding: '12px 16px', marginBottom: 14 }}>
        <PeriodPicker period={filters.period} value={filters.periodValue} onChange={setPeriod}>
          {data && <span className="period-count">พบ <b>{data.total}</b> รายการ{filters.period !== 'all' ? ` (${formatPeriodLabel(filters.period, filters.periodValue)})` : ''}</span>}
        </PeriodPicker>
      </div>

      <div className="toolbar">
        <input className="input grow" placeholder="🔍 ค้นหาหัวข้อ / เลขที่ / รายละเอียด" value={filters.search} onChange={(e) => setFilter('search', e.target.value)} />
        <select className="select" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">ทุกสถานะ</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="select" value={filters.severity} onChange={(e) => setFilter('severity', e.target.value)}>
          <option value="">ทุกระดับความรุนแรง</option>
          {Object.entries(SEVERITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="select" value={filters.departmentId} onChange={(e) => setFilter('departmentId', e.target.value)}>
          <option value="">ทุกแผนก</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="select" value={filters.areaId} onChange={(e) => setFilter('areaId', e.target.value)}>
          <option value="">ทุกพื้นที่</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        {can('issue.create') && (
          <label className="check"><input type="checkbox" checked={filters.mine === '1'} onChange={(e) => setFilter('mine', e.target.checked ? '1' : '')} />งานของฉัน</label>
        )}
      </div>

      {error && <div className="error-box">{error}</div>}
      {!data && !error && <Spinner />}
      {data && (
        <>
          {!data.items.length ? (
            <div className="card empty"><div className="big">📭</div>ไม่พบรายการปัญหา</div>
          ) : (
            <div className="issue-grid">
              {data.items.map((i) => (
                <article key={i.id} className="card issue-card" onClick={() => openDetail(i.id)}>
                  <div className="ba">
                    <div className="cell"><span className="tag">BEFORE</span>{i.beforeThumb ? <img src={i.beforeThumb} alt="" loading="lazy" /> : 'ไม่มีรูป'}</div>
                    <div className="cell after"><span className="tag">AFTER</span>{i.afterThumb ? <img src={i.afterThumb} alt="" loading="lazy" /> : 'ยังไม่มีรูป'}</div>
                  </div>
                  <div className="issue-body">
                    <span className="issue-no">{i.issueNo}</span>
                    <h4>{i.title}</h4>
                    <div className="badges">
                      <StatusBadge status={i.status} />
                      <SeverityBadge severity={i.severity} />
                      {i.status === 'in_progress' && i.reviewAction === 'rejected' && <span className="badge b-rejected">↩️ ส่งกลับแก้ใหม่</span>}
                    </div>
                    <div className="meta">
                      <span>📍 {i.departmentName} › {i.areaName}</span>
                      <span>👤 {i.reporterName}{i.assigneeName ? ` → ${i.assigneeName}` : ''}</span>
                      <span>🕒 {fmtDate(i.foundAt)}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      )}

      {form && (
        <IssueForm
          issue={form.issue}
          departments={departments}
          onClose={() => { const back = form.issue?.id; setForm(null); if (back) openDetail(back); }}
          onSaved={(saved) => { setForm(null); load(); openDetail(saved.id); }}
        />
      )}
      {detailId && !form && (
        <IssueDetail
          key={detailId}
          issueId={detailId}
          onClose={() => openDetail(null)}
          onChanged={load}
          onEdit={(issue) => setForm({ issue })}
        />
      )}
    </>
  );
}

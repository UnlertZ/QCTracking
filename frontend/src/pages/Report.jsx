import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { SeverityBadge, Spinner, StatusBadge } from '../components/ui.jsx';
import { formatPeriodLabel } from '../components/PeriodPicker.jsx';
import { fmtDate } from '../constants.js';
import logoImg from '../assets/jde-peets-logo.png';

// Printable report (Ctrl+P / "Save as PDF"). Opens in its own tab, outside the app layout.
export default function Report() {
  const [params] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'รายงานปัญหา QC/QA';
    api.get('/export/report', Object.fromEntries(params)).then(setData).catch((e) => setError(e.message));
  }, [params]);

  if (error) return <div className="report-page"><div className="error-box">{error}</div></div>;
  if (!data) return <Spinner text="กำลังสร้างรายงาน…" />;

  const period = params.get('period');
  const periodValue = params.get('periodValue');
  const periodText = period && period !== 'all' ? ` · ช่วงเวลา: ${formatPeriodLabel(period, periodValue)}` : '';

  return (
    <div className="report-page">
      <div className="no-print report-bar">
        <span>พบ {data.total} รายการ{data.truncated && <b> · แสดง {data.limit} รายการแรก (กรุณาเพิ่มตัวกรองเพื่อลดจำนวน)</b>}</span>
        <span style={{ display: 'flex', gap: 8 }}>
          <button className="btn primary" onClick={() => window.print()}>🖨 พิมพ์ / บันทึกเป็น PDF</button>
          <button className="btn" onClick={() => window.close()}>ปิด</button>
        </span>
      </div>

      <header className="report-head" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <img src={logoImg} alt="JDE Peet's" style={{ width: 72, height: 72, objectFit: 'contain' }} />
        <div>
          <h1>QC Issue Tracking — รายงานปัญหา (Before / After)</h1>
          <p>จัดทำโดย {data.generatedBy} · {fmtDate(data.generatedAt)} · จำนวน {data.items.length} รายการ{periodText}</p>
        </div>
      </header>

      {!data.items.length && <div className="empty">ไม่พบข้อมูลตามเงื่อนไขที่เลือก</div>}

      {data.items.map((i) => (
        <section key={i.id} className="report-issue">
          <div className="report-title">
            <span className="issue-no">{i.issueNo}</span>
            <h2>{i.title}</h2>
            <div className="badges"><StatusBadge status={i.status} /><SeverityBadge severity={i.severity} />{i.category && <span className="badge b-guest">{i.category}</span>}</div>
          </div>
          <dl className="info-grid">
            <div><dt>แผนก › พื้นที่</dt><dd>{i.departmentName} › {i.areaName}</dd></div>
            <div><dt>ผู้บันทึก</dt><dd>{i.reporterName}</dd></div>
            <div><dt>ผู้รับผิดชอบแก้ไข</dt><dd>{i.assigneeName || '—'}</dd></div>
            <div><dt>วัน-เวลาที่พบ</dt><dd>{fmtDate(i.foundAt)}</dd></div>
            <div><dt>ส่งงานแก้ไขเมื่อ</dt><dd>{fmtDate(i.resolvedAt)}</dd></div>
            {i.submitterName && <div><dt>ผู้ส่งงานแก้ไข</dt><dd>{i.submitterName}</dd></div>}
            {i.reviewerName && <div><dt>ผู้ตรวจ / อนุมัติ</dt><dd>{i.reviewerName} ({fmtDate(i.reviewedAt)})</dd></div>}
          </dl>
          {i.description && <p className="report-text"><b>รายละเอียด: </b>{i.description}</p>}
          {i.resolutionNote && <p className="report-text"><b>บันทึกการแก้ไข: </b>{i.resolutionNote}</p>}
          {i.reviewNote && <p className="report-text"><b>หมายเหตุการตรวจ: </b>{i.reviewNote}</p>}
          <div className="report-photos">
            {[['before', 'ก่อนแก้ไข (Before)', i.before], ['after', 'หลังแก้ไข (After)', i.after]].map(([k, title, urls]) => (
              <div key={k} className={`report-col ${k}`}>
                <h4>{title} ({urls.length})</h4>
                {urls.length ? (
                  <div className="report-imgs">{urls.map((u) => <img key={u} src={u} alt={title} />)}</div>
                ) : <div className="no-photo">ไม่มีรูปภาพ</div>}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

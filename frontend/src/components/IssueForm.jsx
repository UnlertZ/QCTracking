import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from './Toast.jsx';
import { Modal } from './ui.jsx';
import { PhotoPicker, PendingPhotos } from './Photos.jsx';
import { CATEGORIES, SEVERITY_LABELS, fromLocalInput, toLocalInput } from '../constants.js';

// Create or edit an issue. For new issues, Before photos can be attached right away.
export default function IssueForm({ issue, departments, onClose, onSaved }) {
  const { can } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({
    title: issue?.title || '',
    description: issue?.description || '',
    category: issue?.category || '',
    severity: issue?.severity || 'medium',
    areaId: issue?.areaId || '',
    foundAt: toLocalInput(issue?.foundAt),
    assignedTo: issue?.assignedTo || '',
  });
  const [before, setBefore] = useState([]);
  const [assignable, setAssignable] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const areaOptions = departments
    .map((d) => ({ ...d, areas: d.areas.filter((a) => a.canReport || a.id === issue?.areaId) }))
    .filter((d) => d.areas.length);

  useEffect(() => {
    if (!can('issue.assign') || !f.areaId) return;
    api.get('/users/assignable', { areaId: f.areaId }).then((r) => setAssignable(r.items)).catch(() => setAssignable([]));
  }, [f.areaId]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = {
        title: f.title, description: f.description, category: f.category, severity: f.severity,
        areaId: f.areaId, foundAt: fromLocalInput(f.foundAt),
        ...(can('issue.assign') ? { assignedTo: f.assignedTo } : {}),
      };
      let saved;
      if (issue) saved = (await api.patch(`/issues/${issue.id}`, body)).issue;
      else saved = (await api.post('/issues', body)).issue;

      if (!issue && before.length) {
        const fd = new FormData();
        fd.append('phase', 'before');
        before.forEach((p) => fd.append('files', p));
        try { await api.upload(`/issues/${saved.id}/photos`, fd); } catch (err) { toast.error(`บันทึกปัญหาแล้ว แต่อัปโหลดรูปไม่สำเร็จ: ${err.message}`); }
      }
      toast.success(issue ? 'บันทึกการแก้ไขแล้ว' : `บันทึกปัญหา ${saved.issueNo} แล้ว`);
      onSaved(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const noAreas = !areaOptions.length;

  return (
    <Modal
      title={issue ? `แก้ไขปัญหา ${issue.issueNo}` : 'บันทึกปัญหาใหม่'}
      onClose={onClose}
      size="mid"
      footer={(
        <>
          <button className="btn" onClick={onClose} type="button">ยกเลิก</button>
          <button className="btn primary" form="issue-form" disabled={busy || noAreas}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </>
      )}
    >
      <form id="issue-form" onSubmit={submit}>
        {error && <div className="error-box">{error}</div>}
        {noAreas && <div className="error-box">คุณยังไม่ได้รับมอบหมายพื้นที่รับผิดชอบ กรุณาติดต่อแอดมิน/หัวหน้างาน</div>}
        <div className="field">
          <label>หัวข้อปัญหา *</label>
          <input className="input" required minLength={3} value={f.title} onChange={set('title')} placeholder="เช่น พบเศษโลหะปนในผลิตภัณฑ์" />
        </div>
        <div className="row">
          <div className="field">
            <label>พื้นที่ (แผนก &gt; พื้นที่) *</label>
            <select className="select" required value={f.areaId} onChange={set('areaId')}>
              <option value="">— เลือกพื้นที่ —</option>
              {areaOptions.map((d) => (
                <optgroup key={d.id} label={d.name}>
                  {d.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="field">
            <label>ประเภทปัญหา</label>
            <input className="input" list="cats" placeholder="เลือกหรือพิมพ์ประเภท" value={f.category} onChange={set('category')} />
            <datalist id="cats">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
        </div>
        <div className="row">
          <div className="field">
            <label>ความรุนแรง *</label>
            <select className="select" value={f.severity} onChange={set('severity')}>
              {Object.entries(SEVERITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field">
            <label>วัน-เวลาที่พบ *</label>
            <input className="input" type="datetime-local" required value={f.foundAt} onChange={set('foundAt')} />
          </div>
        </div>
        {can('issue.assign') && (
          <div className="field">
            <label>ผู้รับผิดชอบแก้ไข</label>
            <select className="select" value={f.assignedTo} onChange={set('assignedTo')}>
              <option value="">— ยังไม่มอบหมาย —</option>
              {assignable.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
            </select>
          </div>
        )}
        <div className="field">
          <label>รายละเอียด</label>
          <textarea className="textarea" value={f.description} onChange={set('description')} placeholder="อธิบายสิ่งที่พบ ล็อต/เลขที่เครื่องจักร ฯลฯ" />
        </div>
        {!issue && (
          <div className="field">
            <label>รูปภาพก่อนแก้ไข (Before)</label>
            <div><PhotoPicker onFiles={(fs) => setBefore((b) => [...b, ...fs].slice(0, 10))} /></div>
            <PendingPhotos files={before} onRemove={(i) => setBefore(before.filter((_, x) => x !== i))} />
          </div>
        )}
      </form>
    </Modal>
  );
}

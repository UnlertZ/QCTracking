import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from './Toast.jsx';
import { Confirm, Modal, SeverityBadge, Spinner, StatusBadge } from './ui.jsx';
import { Lightbox, PhotoPanel } from './Photos.jsx';
import { fmtDate } from '../constants.js';

export default function IssueDetail({ issueId, onClose, onChanged, onEdit }) {
  const { can } = useAuth();
  const toast = useToast();
  const reviewRef = useRef(null);
  const [issue, setIssue] = useState(null);
  const [busyPhase, setBusyPhase] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [view, setView] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [note, setNote] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [assignable, setAssignable] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const { issue: i } = await api.get(`/issues/${issueId}`);
      setIssue(i);
      setNote(i.resolutionNote || '');
    } catch (e) { setError(e.message); }
  }, [issueId]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (issue && can('issue.assign')) api.get('/users/assignable', { areaId: issue.areaId }).then((r) => setAssignable(r.items)).catch(() => {});
  }, [issue?.areaId, can]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = async (body, okMsg, actionKey = 'patch') => {
    setBusyAction(actionKey);
    try {
      const { issue: i } = await api.patch(`/issues/${issue.id}`, body);
      setIssue((s) => ({ ...s, ...i }));
      await load();
      onChanged();
      if (okMsg) toast.success(okMsg);
    } catch (e) { toast.error(e.message); } finally { setBusyAction(''); }
  };

  const submitFix = () => {
    if (after.length < 1) return toast.error('กรุณาอัปโหลดรูปภาพ After อย่างน้อย 1 รูปก่อนส่งงานแก้ไข');
    if (!note.trim()) return toast.error('กรุณากรอกรายละเอียดการแก้ไขก่อนส่งงาน');
    return patch(
      { status: 'resolved', resolutionNote: note },
      'ส่งงานแก้ไขเรียบร้อยแล้ว — รอแอดมินตรวจสอบและอนุมัติปิดงาน',
      'submit',
    );
  };

  const review = async (decision) => {
    if (decision === 'reject' && !reviewNote.trim()) {
      toast.error('กรุณาระบุเหตุผลในการส่งกลับไปแก้ใหม่');
      reviewRef.current?.focus();
      return;
    }
    setBusyAction(decision);
    try {
      await api.post(`/issues/${issue.id}/review`, { decision, reviewNote });
      setReviewNote('');
      await load();
      onChanged();
      toast.success(decision === 'approve' ? 'อนุมัติปิดงานเรียบร้อยแล้ว' : 'ส่งกลับให้ผู้แก้ไขดำเนินการใหม่แล้ว');
    } catch (e) { toast.error(e.message); } finally { setBusyAction(''); }
  };

  const upload = async (phase, files) => {
    setBusyPhase(phase);
    try {
      const fd = new FormData();
      fd.append('phase', phase);
      files.forEach((f) => fd.append('files', f));
      await api.upload(`/issues/${issue.id}/photos`, fd);
      await load();
      onChanged();
    } catch (e) { toast.error(e.message); } finally { setBusyPhase(''); }
  };

  const removePhoto = (p) => setConfirm({
    message: 'ต้องการลบรูปภาพนี้หรือไม่?',
    run: async () => { await api.del(`/issues/${issue.id}/photos/${p.id}`); await load(); onChanged(); },
  });

  if (error) return <Modal title="ข้อผิดพลาด" onClose={onClose}><div className="error-box">{error}</div></Modal>;
  if (!issue) return <Modal title="กำลังโหลด…" onClose={onClose}><Spinner /></Modal>;

  const before = issue.photos.filter((p) => p.phase === 'before');
  const after = issue.photos.filter((p) => p.phase === 'after');
  const isWorking = issue.status === 'open' || issue.status === 'in_progress';
  const isWaitingReview = issue.status === 'resolved';
  const isClosed = issue.status === 'closed';
  const canReview = issue.canReview ?? can('issue.close');
  const hasAfter = after.length > 0;
  const hasNote = note.trim().length > 0;

  return (
    <>
      <Modal
        size="wide"
        onClose={onClose}
        title={<span><span className="issue-no">{issue.issueNo}</span> · {issue.title}</span>}
        footer={(
          <>
            {issue.canDelete && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={() => setConfirm({
              danger: true, confirmText: 'ลบ', message: `ลบปัญหา "${issue.title}" และรูปภาพทั้งหมดถาวร?`,
              run: async () => { await api.del(`/issues/${issue.id}`); toast.success('ลบแล้ว'); onChanged(); onClose(); },
            })}>🗑 ลบ</button>}
            {issue.canEdit && <button className="btn" onClick={() => onEdit(issue)}>✏️ แก้ไขข้อมูล</button>}
            {can('export.issues') && <button className="btn" onClick={() => window.open(`/report?ids=${issue.id}`, '_blank')}>🖨 รายงาน / PDF</button>}
            <button className="btn primary" onClick={onClose}>ปิด</button>
          </>
        )}
      >
        <div className="badges">
          <StatusBadge status={issue.status} />
          <SeverityBadge severity={issue.severity} />
          {issue.category && <span className="badge b-guest">{issue.category}</span>}
          {issue.status === 'in_progress' && issue.reviewAction === 'rejected' && (
            <span className="badge b-rejected">↩️ ถูกส่งกลับแก้ใหม่</span>
          )}
        </div>
        <dl className="info-grid">
          <div><dt>แผนก</dt><dd>{issue.departmentName}</dd></div>
          <div><dt>พื้นที่</dt><dd>{issue.areaName}</dd></div>
          <div><dt>ผู้บันทึก</dt><dd>{issue.reporterName}</dd></div>
          <div><dt>ผู้รับผิดชอบแก้ไข</dt><dd>{issue.assigneeName || '—'}</dd></div>
          <div><dt>วัน-เวลาที่พบ</dt><dd>{fmtDate(issue.foundAt)}</dd></div>
          <div><dt>ส่งงานแก้ไขเมื่อ</dt><dd>{fmtDate(issue.resolvedAt)}</dd></div>
          {issue.submitterName && <div><dt>ผู้ส่งงานแก้ไข</dt><dd>{issue.submitterName}</dd></div>}
          {issue.reviewerName && <div><dt>ตรวจล่าสุดโดย</dt><dd>{issue.reviewerName} ({fmtDate(issue.reviewedAt)})</dd></div>}
        </dl>
        {issue.description && <p style={{ whiteSpace: 'pre-wrap', marginTop: 0 }}>{issue.description}</p>}

        <div className="ba-panels">
          <PhotoPanel phase="before" photos={before} editable={issue.canEdit} busy={busyPhase === 'before'} onFiles={(f) => upload('before', f)} onDelete={removePhoto} onView={setView} />
          <PhotoPanel phase="after" photos={after} editable={issue.canEdit} busy={busyPhase === 'after'} onFiles={(f) => upload('after', f)} onDelete={removePhoto} onView={setView} />
        </div>

        {issue.status === 'in_progress' && issue.reviewAction === 'rejected' && (
          <div className="rework-box" style={{ marginTop: 16 }}>
            <b>↩️ แอดมินส่งกลับให้แก้ไขใหม่</b>
            <div className="hint">โดย {issue.reviewerName || 'แอดมิน'} · {fmtDate(issue.reviewedAt)}</div>
            {issue.reviewNote && <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>เหตุผล: {issue.reviewNote}</p>}
          </div>
        )}

        {isWaitingReview && (
          <div className="wait-box" style={{ marginTop: 16 }}>
            <b>⏳ ส่งงานแก้ไขเรียบร้อยแล้ว — อยู่ระหว่างรอแอดมินตรวจสอบและอนุมัติปิดงาน</b>
            <div className="hint">
              {issue.submitterName ? `ส่งงานโดย ${issue.submitterName} · ` : ''}
              {fmtDate(issue.resolvedAt)}
            </div>
            {issue.reviewAction === 'rejected' && issue.reviewNote && (
              <div className="hint" style={{ marginTop: 4 }}>หมายเหตุที่เคยส่งกลับครั้งก่อน: {issue.reviewNote}</div>
            )}
          </div>
        )}

        {isClosed && (
          <div className="approved-box" style={{ marginTop: 16 }}>
            <b>✅ อนุมัติปิดงานเรียบร้อยแล้ว</b>
            <div className="hint">ตรวจรับโดย {issue.reviewerName || 'แอดมิน'} · {fmtDate(issue.reviewedAt || issue.resolvedAt)}</div>
            {issue.reviewNote && <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>ความเห็นแอดมิน: {issue.reviewNote}</p>}
          </div>
        )}

        {(issue.canEdit || issue.resolutionNote) && (
          <div className="card" style={{ marginTop: 16, background: '#faf7f2' }}>
            <h3>{isWorking ? 'การดำเนินการแก้ไขและส่งตรวจ' : 'รายละเอียดการแก้ไข'}</h3>
            {issue.canEdit && (
              <>
                {isWorking && (
                  <div className="steps" style={{ marginBottom: 14 }}>
                    <span className="label">สถานะการทำงาน:</span>
                    {issue.status === 'open' ? (
                      <button className="btn sm" disabled={!!busyAction} onClick={() => patch({ status: 'in_progress' }, 'เปลี่ยนสถานะเป็น "กำลังแก้ไข" แล้ว')}>
                        🔧 เริ่มดำเนินการแก้ไข
                      </button>
                    ) : (
                      <button className="btn sm" disabled={!!busyAction} onClick={() => patch({ status: 'open' }, 'เปลี่ยนสถานะเป็น "เปิดอยู่" แล้ว')}>
                        เปลี่ยนกลับเป็น "เปิดอยู่"
                      </button>
                    )}
                  </div>
                )}

                {can('issue.assign') && (
                  <div className="field" style={{ maxWidth: 320 }}>
                    <label>ผู้รับผิดชอบแก้ไข</label>
                    <select className="select" disabled={!!busyAction} value={issue.assignedTo || ''} onChange={(e) => patch({ assignedTo: e.target.value }, 'มอบหมายแล้ว')}>
                      <option value="">— ยังไม่มอบหมาย —</option>
                      {assignable.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                    </select>
                  </div>
                )}

                <div className="field">
                  <label>รายละเอียดการแก้ไข / สาเหตุ *</label>
                  <textarea
                    className="textarea"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="ระบุสาเหตุ, วิธีแก้ไข, และแนวทางป้องกันไม่ให้เกิดซ้ำ"
                  />
                </div>

                {isWorking && (
                  <>
                    <div className="checklist">
                      <span className={hasAfter ? 'ok' : 'miss'}>
                        {hasAfter ? '✅' : '⚠️'} รูปภาพหลังแก้ไข (After): {hasAfter ? `แนบแล้ว ${after.length} รูป` : 'ต้องอัปโหลดรูป After อย่างน้อย 1 รูปด้านบน'}
                      </span>
                      <span className={hasNote ? 'ok' : 'miss'}>
                        {hasNote ? '✅' : '⚠️'} รายละเอียดการแก้ไข: {hasNote ? 'กรอกแล้ว' : 'กรุณากรอกรายละเอียดการแก้ไข'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        className="btn sm"
                        disabled={!!busyAction || note === (issue.resolutionNote || '')}
                        onClick={() => patch({ resolutionNote: note }, 'บันทึกร่างรายละเอียดแล้ว')}
                      >
                        💾 บันทึกร่างรายละเอียด
                      </button>
                      <button
                        className="btn primary sm"
                        disabled={!!busyAction || !hasAfter || !hasNote}
                        onClick={submitFix}
                      >
                        {busyAction === 'submit' ? 'กำลังส่งงาน…' : '📤 ส่งงานแก้ไข (รอแอดมินตรวจ)'}
                      </button>
                    </div>
                  </>
                )}

                {!isWorking && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className="btn sm"
                      disabled={!!busyAction || !hasNote || note === (issue.resolutionNote || '')}
                      onClick={() => patch({ resolutionNote: note }, 'อัปเดตรายละเอียดแล้ว')}
                    >
                      บันทึกการแก้ไขรายละเอียด
                    </button>
                    {isWaitingReview && !canReview && (
                      <button
                        className="btn sm"
                        disabled={!!busyAction}
                        onClick={() => patch({ status: 'in_progress' }, 'ดึงกลับเป็นสถานะ "กำลังแก้ไข" แล้ว')}
                      >
                        ↩️ ดึงกลับเพื่อแก้ไขเพิ่มเติม
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            {!issue.canEdit && issue.resolutionNote && <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{issue.resolutionNote}</p>}
          </div>
        )}

        {(isWaitingReview || isClosed) && canReview && (
          <div className="card review-box" style={{ marginTop: 16 }}>
            <h3>{isWaitingReview ? '🔍 ตรวจสอบและอนุมัติปิดงาน (สำหรับแอดมิน)' : '🔓 จัดการงานที่ปิดแล้ว (สำหรับแอดมิน)'}</h3>
            <div className="field">
              <label>
                {isWaitingReview
                  ? 'ความเห็นแอดมิน / เหตุผลที่ส่งกลับ (จำเป็นต้องกรอกหากส่งกลับไปแก้ใหม่)'
                  : 'เหตุผลในการส่งกลับไปแก้ไขใหม่ *'}
              </label>
              <textarea
                ref={reviewRef}
                className="textarea"
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder={isWaitingReview
                  ? 'ระบุความเห็นการตรวจสอบ หรือจุดที่ต้องแก้ไขหากส่งกลับ...'
                  : 'ระบุเหตุผลที่ต้องการเปิดงานและส่งกลับไปแก้ไขใหม่'}
              />
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {isWaitingReview && (
                <button className="btn primary" disabled={!!busyAction} onClick={() => review('approve')}>
                  {busyAction === 'approve' ? 'กำลังดำเนินการ…' : '✅ อนุมัติปิดงาน'}
                </button>
              )}
              <button className="btn danger" disabled={!!busyAction} onClick={() => review('reject')}>
                {busyAction === 'reject' ? 'กำลังดำเนินการ…' : '↩️ ส่งกลับไปแก้ใหม่'}
              </button>
            </div>
          </div>
        )}
      </Modal>
      <Lightbox url={view} onClose={() => setView(null)} />
      {confirm && (
        <Confirm {...confirm} onClose={() => setConfirm(null)} onConfirm={async () => {
          try { await confirm.run(); setConfirm(null); } catch (e) { toast.error(e.message); setConfirm(null); }
        }} />
      )}
    </>
  );
}

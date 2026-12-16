import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db/index.js';
import { storage } from '../storage/index.js';
import { ah, HttpError, parse, now, z, optText } from '../utils.js';
import { authenticate, requirePerm } from '../auth.js';
import { hasPerm } from '../permissions.js';
import { canReportInArea, canModifyIssue, canDeleteIssue } from '../scope.js';
import { imageUpload, saveImage } from '../upload.js';
import { dayRangeToUtcBounds, resolvePeriod } from '../period.js';

export const issuesRouter = Router();
issuesRouter.use(authenticate);

export const SEVERITIES = ['low', 'medium', 'high', 'critical'];
export const STATUSES = ['open', 'in_progress', 'resolved', 'closed'];

export const BASE = `
  SELECT i.*, d.name AS department_name, a.name AS area_name,
         r.full_name AS reporter_name, r.role AS reporter_role,
         s.full_name AS assignee_name, s.role AS assignee_role,
         sb.full_name AS submitter_name, sb.role AS submitter_role,
         rv.full_name AS reviewer_name, rv.role AS reviewer_role,
         (SELECT COUNT(*) FROM issue_photos p WHERE p.issue_id = i.id AND p.phase = 'before') AS before_count,
         (SELECT COUNT(*) FROM issue_photos p WHERE p.issue_id = i.id AND p.phase = 'after') AS after_count
  FROM issues i
  JOIN departments d ON d.id = i.department_id
  JOIN areas a ON a.id = i.area_id
  JOIN users r ON r.id = i.reported_by
  LEFT JOIN users s ON s.id = i.assigned_to
  LEFT JOIN users sb ON sb.id = i.submitted_by
  LEFT JOIN users rv ON rv.id = i.reviewed_by`;

const fileUrl = (key) => `/api/files/${key}`;
const visibleName = (name, role, viewer) => (role === 'developer' && viewer.role !== 'developer' ? 'ระบบ' : name);

function mapIssue(r, user) {
  const hideAssignee = r.assignee_role === 'developer' && user.role !== 'developer';
  const hideSubmitter = r.submitter_role === 'developer' && user.role !== 'developer';
  const hideReviewer = r.reviewer_role === 'developer' && user.role !== 'developer';
  return {
    id: r.id,
    issueNo: r.issue_no,
    title: r.title,
    description: r.description || '',
    category: r.category || '',
    severity: r.severity,
    status: r.status,
    departmentId: r.department_id,
    departmentName: r.department_name,
    areaId: r.area_id,
    areaName: r.area_name,
    reportedBy: r.reporter_role === 'developer' && user.role !== 'developer' ? null : r.reported_by,
    reporterName: visibleName(r.reporter_name, r.reporter_role, user),
    assignedTo: hideAssignee ? null : (r.assigned_to || null),
    assigneeName: r.assignee_name ? visibleName(r.assignee_name, r.assignee_role, user) : null,
    foundAt: r.found_at,
    resolvedAt: r.resolved_at || null,
    resolutionNote: r.resolution_note || '',
    submittedBy: hideSubmitter ? null : (r.submitted_by || null),
    submitterName: r.submitter_name ? visibleName(r.submitter_name, r.submitter_role, user) : null,
    reviewAction: r.review_action || null,
    reviewNote: r.review_note || '',
    reviewedBy: hideReviewer ? null : (r.reviewed_by || null),
    reviewerName: r.reviewer_name ? visibleName(r.reviewer_name, r.reviewer_role, user) : null,
    reviewedAt: r.reviewed_at || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    beforeCount: Number(r.before_count),
    afterCount: Number(r.after_count),
    canEdit: canModifyIssue(user, r),
    canReview: hasPerm(user.role, 'issue.close'),
    canDelete: canDeleteIssue(user, r),
  };
}

const mapPhoto = (p, user) => ({
  id: p.id,
  phase: p.phase,
  url: fileUrl(p.blob_key),
  fileName: p.file_name,
  caption: p.caption || '',
  uploadedBy: visibleName(p.uploader_name, p.uploader_role, user),
  createdAt: p.created_at,
});

async function loadIssue(id) {
  const row = await db.get(`${BASE} WHERE i.id = ?`, [id]);
  if (!row) throw new HttpError(404, 'ไม่พบรายการปัญหา');
  return row;
}

// Shared by the list API and the export endpoints so both honour the same filters.
export function buildIssueFilter(q, user) {
  const where = [];
  const params = [];
  if (q.ids) {
    const ids = String(q.ids).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 200);
    where.push(`i.id IN (${ids.map(() => '?').join(',') || "''"})`);
    params.push(...ids);
  }
  if (q.search) {
    where.push('(i.title LIKE ? OR i.issue_no LIKE ? OR i.description LIKE ?)');
    params.push(`%${q.search}%`, `%${q.search}%`, `%${q.search}%`);
  }
  if (q.status) { where.push('i.status = ?'); params.push(String(q.status)); }
  if (q.severity) { where.push('i.severity = ?'); params.push(String(q.severity)); }
  if (q.departmentId) { where.push('i.department_id = ?'); params.push(String(q.departmentId)); }
  if (q.areaId) { where.push('i.area_id = ?'); params.push(String(q.areaId)); }
  if (q.mine === '1') {
    where.push('(i.reported_by = ? OR i.assigned_to = ?)');
    params.push(user.id, user.id);
  }
  if (q.period && q.period !== 'all') {
    const { startIso, endIso } = resolvePeriod(q.period, q.periodValue);
    if (startIso && endIso) {
      where.push('i.found_at >= ? AND i.found_at < ?');
      params.push(startIso, endIso);
    }
  } else if (q.dateFrom || q.dateTo) {
    const { fromIso, toIso } = dayRangeToUtcBounds(q.dateFrom, q.dateTo);
    if (fromIso) { where.push('i.found_at >= ?'); params.push(fromIso); }
    if (toIso) { where.push('i.found_at <= ?'); params.push(toIso); }
  }
  return { w: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

// ---------------- List ----------------
issuesRouter.get('/', requirePerm('issue.view'), ah(async (req, res) => {
  const q = req.query;
  const { w, params } = buildIssueFilter(q, req.user);

  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(q.pageSize) || 12));
  const total = Number((await db.get(`SELECT COUNT(*) AS n FROM issues i ${w}`, params)).n);

  const pg = db.paginate(`${BASE} ${w} ORDER BY i.created_at DESC, i.id`, params, pageSize, (page - 1) * pageSize);
  const rows = await db.all(pg.sql, pg.params);

  // thumbnails: first Before / After photo for each issue on this page
  const thumbs = new Map();
  if (rows.length) {
    const ph = await db.all(
      `SELECT issue_id, phase, blob_key FROM issue_photos WHERE issue_id IN (${rows.map(() => '?').join(',')}) ORDER BY created_at`,
      rows.map((r) => r.id),
    );
    for (const p of ph) {
      const t = thumbs.get(p.issue_id) || {};
      if (!t[p.phase]) t[p.phase] = fileUrl(p.blob_key);
      thumbs.set(p.issue_id, t);
    }
  }
  res.json({
    items: rows.map((r) => ({ ...mapIssue(r, req.user), beforeThumb: thumbs.get(r.id)?.before || null, afterThumb: thumbs.get(r.id)?.after || null })),
    total, page, pageSize,
  });
}));

// ---------------- Detail ----------------
issuesRouter.get('/:id', requirePerm('issue.view'), ah(async (req, res) => {
  const row = await loadIssue(req.params.id);
  const photos = await db.all(
    `SELECT p.*, u.full_name AS uploader_name, u.role AS uploader_role FROM issue_photos p JOIN users u ON u.id = p.uploaded_by WHERE p.issue_id = ? ORDER BY p.created_at`,
    [row.id],
  );
  res.json({ issue: { ...mapIssue(row, req.user), photos: photos.map((p) => mapPhoto(p, req.user)) } });
}));

// ---------------- Create ----------------
const fields = {
  title: z.string().trim().min(3, 'หัวข้อต้องมีอย่างน้อย 3 ตัวอักษร').max(300),
  description: optText(10000),
  category: optText(100),
  severity: z.enum(SEVERITIES),
  areaId: z.string().min(1, 'กรุณาเลือกพื้นที่'),
  foundAt: z.string().datetime({ offset: true }).optional(),
  assignedTo: z.preprocess((v) => (v === '' ? null : v), z.string().nullable().optional()),
};

async function validateAssignee(userId, actor) {
  if (!userId) return;
  const u = await db.get('SELECT role, status FROM users WHERE id = ?', [userId]);
  if (!u || u.status !== 'active') throw new HttpError(400, 'ผู้รับผิดชอบไม่ถูกต้อง');
  if (u.role === 'developer' && actor.role !== 'developer') throw new HttpError(403, 'ไม่สามารถมอบหมายงานให้ผู้พัฒนาระบบได้');
}

issuesRouter.post('/', requirePerm('issue.create'), ah(async (req, res) => {
  const d = parse(z.object(fields), req.body);
  const area = await db.get('SELECT * FROM areas WHERE id = ?', [d.areaId]);
  if (!area) throw new HttpError(400, 'ไม่พบพื้นที่ที่เลือก');
  if (!canReportInArea(req.user, area)) throw new HttpError(403, 'คุณไม่ได้รับมอบหมายให้รับผิดชอบพื้นที่นี้');
  if (d.assignedTo && !hasPerm(req.user.role, 'issue.assign')) throw new HttpError(403, 'ไม่มีสิทธิ์มอบหมายผู้รับผิดชอบ');
  await validateAssignee(d.assignedTo, req.user);

  const id = crypto.randomUUID();
  const t = now();
  const issueNo = `ISS-${t.slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  await db.run(
    `INSERT INTO issues (id, issue_no, title, description, category, severity, status, department_id, area_id, reported_by, assigned_to, found_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?)`,
    [id, issueNo, d.title, d.description ?? null, d.category ?? null, d.severity, area.department_id, area.id, req.user.id, d.assignedTo ?? null, d.foundAt || t, t, t],
  );
  res.status(201).json({ issue: mapIssue(await loadIssue(id), req.user) });
}));

// ---------------- Update ----------------
issuesRouter.patch('/:id', requirePerm('issue.edit'), ah(async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!canModifyIssue(req.user, issue)) throw new HttpError(403, 'คุณไม่มีสิทธิ์แก้ไขรายการนี้');

  const d = parse(z.object({
    ...fields,
    status: z.enum(STATUSES),
    resolutionNote: optText(10000),
  }).partial(), req.body);

  const sets = [];
  const params = [];
  const set = (c, v) => { sets.push(`${c} = ?`); params.push(v); };
  const t = now();

  for (const [k, col] of [['title', 'title'], ['description', 'description'], ['category', 'category'], ['severity', 'severity'], ['foundAt', 'found_at'], ['resolutionNote', 'resolution_note']]) {
    if (d[k] !== undefined) set(col, d[k] ?? null);
  }

  if (d.areaId && d.areaId !== issue.area_id) {
    const area = await db.get('SELECT * FROM areas WHERE id = ?', [d.areaId]);
    if (!area) throw new HttpError(400, 'ไม่พบพื้นที่ที่เลือก');
    if (!canReportInArea(req.user, area)) throw new HttpError(403, 'คุณไม่ได้รับมอบหมายให้รับผิดชอบพื้นที่นี้');
    set('area_id', area.id);
    set('department_id', area.department_id);
  }

  if (d.assignedTo !== undefined && (d.assignedTo || null) !== issue.assigned_to) {
    if (!(issue.assignee_role === 'developer' && req.user.role !== 'developer' && !d.assignedTo)) {
      if (!hasPerm(req.user.role, 'issue.assign')) throw new HttpError(403, 'ไม่มีสิทธิ์มอบหมายผู้รับผิดชอบ');
      await validateAssignee(d.assignedTo, req.user);
      set('assigned_to', d.assignedTo || null);
    }
  }

  const nextStatus = d.status || issue.status;
  const nextNote = d.resolutionNote !== undefined ? (d.resolutionNote || '') : (issue.resolution_note || '');

  if ((d.status === 'closed' || issue.status === 'closed') && !hasPerm(req.user.role, 'issue.close')) {
    throw new HttpError(403, 'เฉพาะแอดมินขึ้นไปที่สามารถตรวจสอบและอนุมัติปิดงาน หรือแก้ไขงานที่ปิดแล้วได้');
  }

  if (d.status && d.status !== issue.status) {
    if (d.status === 'closed' && issue.status !== 'resolved') {
      throw new HttpError(400, 'ต้องส่งงานแก้ไข (รอตรวจสอบ) พร้อมรูป After และรายละเอียดการแก้ไขก่อนจึงจะอนุมัติปิดงานได้');
    }
    if (d.status === 'resolved') {
      set('resolved_at', t);
      set('submitted_by', req.user.id);
    } else if (d.status === 'closed') {
      if (!issue.resolved_at) set('resolved_at', t);
      set('review_action', 'approved');
      set('reviewed_by', req.user.id);
      set('reviewed_at', t);
      set('review_note', null);
    } else {
      set('resolved_at', null);
      if (issue.status === 'closed') {
        set('review_action', null);
        set('review_note', null);
        set('reviewed_by', null);
        set('reviewed_at', null);
      }
    }
    set('status', d.status);
  }

  if (
    (d.status === 'resolved' || d.status === 'closed') ||
    (d.resolutionNote !== undefined && ['resolved', 'closed'].includes(nextStatus))
  ) {
    if (Number(issue.after_count) < 1) throw new HttpError(400, 'ต้องมีรูปภาพ After อย่างน้อย 1 รูปก่อนส่งงานแก้ไข');
    if (!nextNote.trim()) throw new HttpError(400, 'กรุณากรอกรายละเอียดการแก้ไขก่อนส่งงาน');
  }

  set('updated_at', t);
  await db.run(`UPDATE issues SET ${sets.join(', ')} WHERE id = ?`, [...params, issue.id]);
  res.json({ issue: mapIssue(await loadIssue(issue.id), req.user) });
}));

// ---------------- Admin Review (Approve Close / Send Back for Rework) ----------------
issuesRouter.post('/:id/review', requirePerm('issue.close'), ah(async (req, res) => {
  const issue = await loadIssue(req.params.id);
  const d = parse(z.object({
    decision: z.enum(['approve', 'reject'], { message: 'decision ต้องเป็น approve หรือ reject' }),
    reviewNote: optText(2000),
  }), req.body);

  const t = now();
  if (d.decision === 'approve') {
    if (issue.status !== 'resolved') throw new HttpError(400, 'สามารถอนุมัติปิดงานได้เฉพาะรายการที่อยู่ในสถานะ "รอตรวจสอบ" เท่านั้น');
    if (Number(issue.after_count) < 1) throw new HttpError(400, 'ต้องมีรูปภาพ After อย่างน้อย 1 รูปก่อนอนุมัติปิดงาน');
    if (!(issue.resolution_note || '').trim()) throw new HttpError(400, 'ต้องมีรายละเอียดการแก้ไขก่อนอนุมัติปิดงาน');
    await db.run(
      `UPDATE issues
       SET status = 'closed', review_action = 'approved', review_note = ?, reviewed_by = ?, reviewed_at = ?,
           resolved_at = COALESCE(resolved_at, ?), updated_at = ?
       WHERE id = ?`,
      [d.reviewNote ?? null, req.user.id, t, t, t, issue.id],
    );
  } else {
    if (!['resolved', 'closed'].includes(issue.status)) {
      throw new HttpError(400, 'สามารถส่งกลับแก้ใหม่ได้เฉพาะรายการที่ส่งตรวจหรือปิดงานแล้วเท่านั้น');
    }
    if (!d.reviewNote) throw new HttpError(400, 'กรุณาระบุเหตุผลในการส่งกลับไปแก้ใหม่');
    await db.run(
      `UPDATE issues
       SET status = 'in_progress', resolved_at = NULL, review_action = 'rejected', review_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
       WHERE id = ?`,
      [d.reviewNote, req.user.id, t, t, issue.id],
    );
  }
  res.json({ issue: mapIssue(await loadIssue(issue.id), req.user) });
}));

// ---------------- Delete ----------------
issuesRouter.delete('/:id', requirePerm('issue.delete'), ah(async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!canDeleteIssue(req.user, issue)) throw new HttpError(403, 'คุณไม่มีสิทธิ์ลบรายการนี้');
  const photos = await db.all('SELECT blob_key FROM issue_photos WHERE issue_id = ?', [issue.id]);
  await db.batch([
    { sql: 'DELETE FROM issue_photos WHERE issue_id = ?', params: [issue.id] },
    { sql: 'DELETE FROM issues WHERE id = ?', params: [issue.id] },
  ]);
  await Promise.all(photos.map((p) => storage.remove(p.blob_key).catch(() => {})));
  res.json({ ok: true });
}));

// ---------------- Photos (Before / After) ----------------
issuesRouter.post('/:id/photos', requirePerm('issue.edit'), imageUpload.array('files', 10), ah(async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!canModifyIssue(req.user, issue)) throw new HttpError(403, 'คุณไม่มีสิทธิ์อัปโหลดรูปในรายการนี้');
  const { phase, caption } = parse(z.object({ phase: z.enum(['before', 'after'], { message: 'phase ต้องเป็น before หรือ after' }), caption: optText(500) }), req.body);
  if (!req.files?.length) throw new HttpError(400, 'กรุณาเลือกรูปภาพ');

  const created = [];
  for (const f of req.files) {
    const key = await saveImage(`issues/${issue.id}/${phase}`, f);
    const id = crypto.randomUUID();
    await db.run(
      `INSERT INTO issue_photos (id, issue_id, phase, blob_key, file_name, content_type, size_bytes, caption, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, issue.id, phase, key, String(f.originalname || '').slice(0, 250), f.mimetype, f.size, caption ?? null, req.user.id, now()],
    );
    created.push(id);
  }
  await db.run('UPDATE issues SET updated_at = ? WHERE id = ?', [now(), issue.id]);
  res.status(201).json({ created });
}));

issuesRouter.delete('/:id/photos/:photoId', requirePerm('issue.edit'), ah(async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!canModifyIssue(req.user, issue)) throw new HttpError(403, 'คุณไม่มีสิทธิ์ลบรูปในรายการนี้');
  const photo = await db.get('SELECT * FROM issue_photos WHERE id = ? AND issue_id = ?', [req.params.photoId, issue.id]);
  if (!photo) throw new HttpError(404, 'ไม่พบรูปภาพ');
  if (photo.phase === 'after' && Number(issue.after_count) <= 1 && ['resolved', 'closed'].includes(issue.status)) {
    throw new HttpError(400, 'ไม่สามารถลบรูป After สุดท้ายของรายการที่รอตรวจสอบหรือปิดงานแล้วได้');
  }
  await db.run('DELETE FROM issue_photos WHERE id = ?', [photo.id]);
  await storage.remove(photo.blob_key).catch(() => {});
  res.json({ ok: true });
}));

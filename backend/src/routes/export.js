import { Router } from 'express';
import ExcelJS from 'exceljs';
import { db } from '../db/index.js';
import { ah, HttpError, now } from '../utils.js';
import { authenticate, requirePerm } from '../auth.js';
import { ROLE_LABELS } from '../permissions.js';
import { BASE, buildIssueFilter } from './issues.js';

export const exportRouter = Router();
exportRouter.use(authenticate);

const STATUS_TH = { open: 'เปิดอยู่', in_progress: 'กำลังแก้ไข', resolved: 'รอตรวจสอบ', closed: 'ปิดงาน' };
const SEVERITY_TH = { low: 'ต่ำ', medium: 'ปานกลาง', high: 'สูง', critical: 'วิกฤต' };
const MAX_ROWS = 20000;
const REPORT_LIMIT = 100;

// Dates are shown in Thailand time: "2026-12-15 09:11"
const bkkFmt = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
const bkk = (iso) => (iso ? bkkFmt.format(new Date(iso)) : '');
const visibleName = (name, role, viewer) => (role === 'developer' && viewer.role !== 'developer' ? 'ระบบ' : name);

const fileUrl = (key) => `/api/files/${key}`;

// ---------- generic table writers ----------
// sheet = { name, columns: [{ header, key, width }], rows: [{...}] }
function csvCell(v) {
  let s = v == null ? '' : String(v);
  // Neutralise spreadsheet formula injection (=, +, -, @, tab, CR at start of a text cell)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function sendTable(res, fmt, baseName, sheets) {
  const stamp = bkk(now()).replace(/[-: ]/g, '');
  const filename = `${baseName}_${stamp}.${fmt}`;
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  res.setHeader('Cache-Control', 'no-store');

  if (fmt === 'csv') {
    const s = sheets[0];
    const lines = [s.columns.map((c) => csvCell(c.header)).join(',')];
    for (const r of s.rows) lines.push(s.columns.map((c) => csvCell(r[c.key])).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    // UTF-8 BOM so Excel opens Thai text correctly
    res.send('\uFEFF' + lines.join('\r\n') + '\r\n');
    return;
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'QC/QA Issue Tracker';
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = s.columns.map((c) => ({ header: c.header, key: c.key, width: c.width || 18, style: { alignment: { vertical: 'top', wrapText: true } } }));
    ws.addRows(s.rows);
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    head.height = 24;
    head.eachCell((cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4E2E16' } }; });
    if (s.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.columns.length } };
  }
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  await wb.xlsx.write(res);
  res.end();
}

const fmtParam = (req) => {
  const f = String(req.params.fmt || '').toLowerCase();
  if (!['xlsx', 'csv'].includes(f)) throw new HttpError(400, 'รองรับเฉพาะ xlsx และ csv');
  return f;
};

// ---------- Issues ----------
exportRouter.get('/issues.:fmt', requirePerm('export.issues'), ah(async (req, res) => {
  const fmt = fmtParam(req);
  const { w, params } = buildIssueFilter(req.query, req.user);
  const pg = db.paginate(`${BASE} ${w} ORDER BY i.created_at DESC, i.id`, params, MAX_ROWS, 0);
  const rows = await db.all(pg.sql, pg.params);

  const columns = [
    { header: 'เลขที่', key: 'issueNo', width: 20 },
    { header: 'หัวข้อปัญหา', key: 'title', width: 40 },
    { header: 'รายละเอียด', key: 'description', width: 50 },
    { header: 'ประเภท', key: 'category', width: 18 },
    { header: 'ความรุนแรง', key: 'severity', width: 14 },
    { header: 'สถานะ', key: 'status', width: 14 },
    { header: 'แผนก', key: 'department', width: 24 },
    { header: 'พื้นที่', key: 'area', width: 26 },
    { header: 'ผู้บันทึก', key: 'reporter', width: 22 },
    { header: 'ผู้รับผิดชอบแก้ไข', key: 'assignee', width: 22 },
    { header: 'วัน-เวลาที่พบ', key: 'foundAt', width: 18 },
    { header: 'ส่งงานแก้ไขเมื่อ', key: 'resolvedAt', width: 18 },
    { header: 'ผู้ส่งงานแก้ไข', key: 'submitter', width: 22 },
    { header: 'บันทึกการแก้ไข', key: 'resolutionNote', width: 40 },
    { header: 'ผู้ตรวจ/อนุมัติ', key: 'reviewer', width: 22 },
    { header: 'ตรวจเมื่อ', key: 'reviewedAt', width: 18 },
    { header: 'หมายเหตุการตรวจ', key: 'reviewNote', width: 36 },
    { header: 'รูป Before', key: 'beforeCount', width: 11 },
    { header: 'รูป After', key: 'afterCount', width: 11 },
    { header: 'บันทึกเมื่อ', key: 'createdAt', width: 18 },
  ];
  const data = rows.map((r) => ({
    issueNo: r.issue_no,
    title: r.title,
    description: r.description || '',
    category: r.category || '',
    severity: SEVERITY_TH[r.severity] || r.severity,
    status: STATUS_TH[r.status] || r.status,
    department: r.department_name,
    area: r.area_name,
    reporter: visibleName(r.reporter_name, r.reporter_role, req.user),
    assignee: r.assignee_name ? visibleName(r.assignee_name, r.assignee_role, req.user) : '',
    foundAt: bkk(r.found_at),
    resolvedAt: bkk(r.resolved_at),
    submitter: r.submitter_name ? visibleName(r.submitter_name, r.submitter_role, req.user) : '',
    resolutionNote: r.resolution_note || '',
    reviewer: r.reviewer_name ? visibleName(r.reviewer_name, r.reviewer_role, req.user) : '',
    reviewedAt: bkk(r.reviewed_at),
    reviewNote: r.review_note || '',
    beforeCount: Number(r.before_count),
    afterCount: Number(r.after_count),
    createdAt: bkk(r.created_at),
  }));
  const sheets = [{ name: 'ปัญหา', columns, rows: data }];

  if (fmt === 'xlsx') {
    const count = (key, label) => Object.entries(
      data.reduce((m, r) => ((m[r[key]] = (m[r[key]] || 0) + 1), m), {}),
    ).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ group: label, item: k, count: n }));
    const pend = data.filter((r) => r.status === STATUS_TH.open || r.status === STATUS_TH.in_progress).length;
    sheets.push({
      name: 'สรุป',
      columns: [{ header: 'หมวด', key: 'group', width: 20 }, { header: 'รายการ', key: 'item', width: 40 }, { header: 'จำนวน', key: 'count', width: 12 }],
      rows: [
        { group: 'ภาพรวม', item: 'ปัญหาทั้งหมด (ตามตัวกรอง)', count: data.length },
        { group: 'ภาพรวม', item: 'ค้างอยู่ (เปิดอยู่ + กำลังแก้ไข)', count: pend },
        ...count('status', 'ตามสถานะ'),
        ...count('severity', 'ตามความรุนแรง'),
        ...count('department', 'ตามแผนก'),
        ...count('area', 'ตามพื้นที่'),
      ],
    });
  }
  await sendTable(res, fmt, 'issues', sheets);
}));

// ---------- Printable report data (issues with all photos) ----------
exportRouter.get('/report', requirePerm('export.issues'), ah(async (req, res) => {
  const { w, params } = buildIssueFilter(req.query, req.user);
  const total = Number((await db.get(`SELECT COUNT(*) AS n FROM issues i ${w}`, params)).n);
  const pg = db.paginate(`${BASE} ${w} ORDER BY i.created_at DESC, i.id`, params, REPORT_LIMIT, 0);
  const rows = await db.all(pg.sql, pg.params);

  const photos = rows.length
    ? await db.all(
      `SELECT issue_id, phase, blob_key FROM issue_photos WHERE issue_id IN (${rows.map(() => '?').join(',')}) ORDER BY created_at`,
      rows.map((r) => r.id),
    )
    : [];
  const byIssue = new Map();
  for (const p of photos) {
    const e = byIssue.get(p.issue_id) || { before: [], after: [] };
    e[p.phase]?.push(fileUrl(p.blob_key));
    byIssue.set(p.issue_id, e);
  }
  res.json({
    total,
    truncated: total > rows.length,
    limit: REPORT_LIMIT,
    generatedAt: now(),
    generatedBy: req.user.fullName,
    items: rows.map((r) => ({
      id: r.id, issueNo: r.issue_no, title: r.title, description: r.description || '', category: r.category || '',
      severity: r.severity, status: r.status, departmentName: r.department_name, areaName: r.area_name,
      reporterName: visibleName(r.reporter_name, r.reporter_role, req.user),
      assigneeName: r.assignee_name ? visibleName(r.assignee_name, r.assignee_role, req.user) : null,
      foundAt: r.found_at, resolvedAt: r.resolved_at || null, resolutionNote: r.resolution_note || '',
      submitterName: r.submitter_name ? visibleName(r.submitter_name, r.submitter_role, req.user) : null,
      reviewAction: r.review_action || null, reviewNote: r.review_note || '',
      reviewerName: r.reviewer_name ? visibleName(r.reviewer_name, r.reviewer_role, req.user) : null,
      reviewedAt: r.reviewed_at || null,
      before: byIssue.get(r.id)?.before || [], after: byIssue.get(r.id)?.after || [],
    })),
  });
}));

// ---------- Users (admin) ----------
exportRouter.get('/users.:fmt', requirePerm('export.admin'), ah(async (req, res) => {
  const fmt = fmtParam(req);
  const { search = '', role = '', status = '', departmentId = '' } = req.query;
  const where = [];
  const params = [];
  if (req.user.role !== 'developer') { where.push("u.role <> 'developer'"); }
  if (departmentId) { where.push('u.department_id = ?'); params.push(String(departmentId)); }
  if (search) {
    where.push('(u.full_name LIKE ? OR u.employee_id LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (role) { where.push('u.role = ?'); params.push(String(role)); }
  if (status) { where.push('u.status = ?'); params.push(String(status)); }
  const rows = await db.all(
    `SELECT u.*, d.name AS department_name FROM users u LEFT JOIN departments d ON d.id = u.department_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY u.employee_id`,
    params,
  );
  const ua = await db.all('SELECT ua.user_id, a.name FROM user_areas ua JOIN areas a ON a.id = ua.area_id ORDER BY a.name');
  const areasOf = new Map();
  for (const r of ua) (areasOf.get(r.user_id) || areasOf.set(r.user_id, []).get(r.user_id)).push(r.name);

  await sendTable(res, fmt, 'users', [{
    name: 'ผู้ใช้งาน',
    columns: [
      { header: 'รหัสพนักงาน', key: 'employeeId', width: 16 },
      { header: 'ชื่อ-นามสกุล', key: 'fullName', width: 28 },
      { header: 'เบอร์โทร', key: 'phone', width: 16 },
      { header: 'สิทธิ์', key: 'role', width: 14 },
      { header: 'สถานะ', key: 'status', width: 12 },
      { header: 'แผนก', key: 'department', width: 26 },
      { header: 'พื้นที่ที่รับผิดชอบ', key: 'areas', width: 50 },
      { header: 'สมัครเมื่อ', key: 'createdAt', width: 18 },
      { header: 'เข้าใช้ล่าสุด', key: 'lastLoginAt', width: 18 },
    ],
    rows: rows.map((u) => ({
      employeeId: u.employee_id,
      fullName: u.full_name,
      phone: u.phone || '',
      role: ROLE_LABELS[u.role] || u.role,
      status: u.status === 'active' ? 'ใช้งาน' : u.status === 'pending' ? 'รออนุมัติ' : 'ระงับ',
      department: u.department_name || '',
      areas: (areasOf.get(u.id) || []).join('; '),
      createdAt: bkk(u.created_at),
      lastLoginAt: bkk(u.last_login_at),
    })),
  }]);
}));

// ---------- Departments & areas (admin) ----------
exportRouter.get('/org.:fmt', requirePerm('export.admin'), ah(async (req, res) => {
  const fmt = fmtParam(req);
  const areas = await db.all(`
    SELECT d.name AS department_name, d.description AS department_description, a.name AS area_name, a.description AS area_description,
      (SELECT COUNT(*) FROM issues i WHERE i.area_id = a.id) AS issue_count,
      (SELECT COUNT(*) FROM user_areas ua JOIN users u ON u.id = ua.user_id WHERE ua.area_id = a.id${req.user.role !== 'developer' ? " AND u.role <> 'developer'" : ''}) AS user_count
    FROM departments d LEFT JOIN areas a ON a.department_id = d.id
    ORDER BY d.name, a.name`);
  await sendTable(res, fmt, 'departments_areas', [{
    name: 'แผนกและพื้นที่',
    columns: [
      { header: 'แผนก', key: 'department', width: 28 },
      { header: 'คำอธิบายแผนก', key: 'departmentDesc', width: 36 },
      { header: 'พื้นที่', key: 'area', width: 30 },
      { header: 'คำอธิบายพื้นที่', key: 'areaDesc', width: 36 },
      { header: 'จำนวนปัญหา', key: 'issues', width: 14 },
      { header: 'ผู้รับผิดชอบ (คน)', key: 'users', width: 16 },
    ],
    rows: areas.map((r) => ({
      department: r.department_name,
      departmentDesc: r.department_description || '',
      area: r.area_name || '',
      areaDesc: r.area_description || '',
      issues: Number(r.issue_count || 0),
      users: Number(r.user_count || 0),
    })),
  }]);
}));

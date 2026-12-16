import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { db } from '../db/index.js';
import { storage } from '../storage/index.js';
import { ah, HttpError, parse, now, z, optText, employeeIdSchema } from '../utils.js';
import { authenticate, requirePerm, publicUser } from '../auth.js';
import { ROLES, RANK } from '../permissions.js';

export const usersRouter = Router();
usersRouter.use(authenticate);

const SELECT_USER = `SELECT u.*, d.name AS department_name FROM users u LEFT JOIN departments d ON d.id = u.department_id`;

async function areaMap() {
  const rows = await db.all('SELECT user_id, area_id FROM user_areas');
  const m = new Map();
  for (const r of rows) (m.get(r.user_id) || m.set(r.user_id, []).get(r.user_id)).push(r.area_id);
  return m;
}

// Supervisors may only see users of their own department. Non-developers never see developers.
function assertCanView(actor, target) {
  if (actor.role !== 'developer' && target.role === 'developer') throw new HttpError(404, 'ไม่พบผู้ใช้งาน');
  if (RANK[actor.role] >= RANK.admin) return;
  if (!actor.departmentId || target.department_id !== actor.departmentId) throw new HttpError(403, 'คุณไม่มีสิทธิ์ดูผู้ใช้งานนี้');
}

function assertCanManage(actor, target) {
  if (RANK[target.role] > RANK[actor.role]) throw new HttpError(403, 'ไม่สามารถจัดการผู้ใช้ที่มีสิทธิ์สูงกว่าคุณได้');
}

usersRouter.get('/', requirePerm('user.view'), ah(async (req, res) => {
  const { search = '', role = '', status = '', departmentId = '' } = req.query;
  const where = [];
  const params = [];
  if (req.user.role !== 'developer') {
    where.push("u.role <> 'developer'");
  }
  if (RANK[req.user.role] < RANK.admin) {
    where.push('u.department_id = ?');
    params.push(req.user.departmentId || '');
  } else if (departmentId) {
    where.push('u.department_id = ?');
    params.push(String(departmentId));
  }
  if (search) {
    where.push('(u.full_name LIKE ? OR u.employee_id LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (role) { where.push('u.role = ?'); params.push(String(role)); }
  if (status) { where.push('u.status = ?'); params.push(String(status)); }
  const rows = await db.all(`${SELECT_USER} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE WHEN u.status = 'pending' THEN 0 ELSE 1 END, u.created_at DESC`, params);
  const areas = await areaMap();
  const devCond = req.user.role !== 'developer' ? " AND role <> 'developer'" : '';
  const deptCond = RANK[req.user.role] < RANK.admin ? ' AND department_id = ?' : '';
  const pendingCount = Number((await db.get(
    `SELECT COUNT(*) AS n FROM users WHERE status = 'pending'${devCond}${deptCond}`,
    RANK[req.user.role] < RANK.admin ? [req.user.departmentId || ''] : [],
  )).n);
  res.json({ items: rows.map((r) => publicUser(r, areas.get(r.id) || [])), pendingCount });
}));

// Users who can be assigned to issues (supervisor+)
usersRouter.get('/assignable', requirePerm('issue.assign'), ah(async (req, res) => {
  const { areaId } = req.query;
  const devFilter = req.user.role !== 'developer' ? " AND u.role <> 'developer'" : '';
  let rows = await db.all(`${SELECT_USER} WHERE u.status = 'active'${devFilter} ORDER BY u.full_name`);
  if (areaId) {
    const area = await db.get('SELECT department_id FROM areas WHERE id = ?', [String(areaId)]);
    const assigned = new Set((await db.all('SELECT user_id FROM user_areas WHERE area_id = ?', [String(areaId)])).map((r) => r.user_id));
    rows = rows.filter((r) => RANK[r.role] >= RANK.admin || assigned.has(r.id) || (area && r.department_id === area.department_id && RANK[r.role] >= RANK.supervisor));
  }
  res.json({ items: rows.map((r) => ({ id: r.id, fullName: r.full_name, role: r.role, departmentName: r.department_name })) });
}));

usersRouter.get('/:id', requirePerm('user.view'), ah(async (req, res) => {
  const row = await db.get(`${SELECT_USER} WHERE u.id = ?`, [req.params.id]);
  if (!row) throw new HttpError(404, 'ไม่พบผู้ใช้งาน');
  assertCanView(req.user, row);
  const areas = await areaMap();
  res.json({ user: publicUser(row, areas.get(row.id) || []) });
}));

const base = {
  fullName: z.string().trim().min(2, 'กรุณากรอกชื่อ-นามสกุล').max(200),
  phone: optText(50),
  role: z.enum(ROLES),
  status: z.enum(['active', 'pending', 'disabled']),
  departmentId: z.preprocess((v) => (v === '' ? null : v), z.string().nullable().optional()),
  areaIds: z.array(z.string()).max(500).optional(),
};
const pwd = z.string().min(8, 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร').max(100);

async function validateOrg(departmentId, areaIds) {
  if (departmentId && !(await db.get('SELECT id FROM departments WHERE id = ?', [departmentId]))) throw new HttpError(400, 'ไม่พบแผนกที่เลือก');
  for (const a of areaIds || []) {
    if (!(await db.get('SELECT id FROM areas WHERE id = ?', [a]))) throw new HttpError(400, 'ไม่พบพื้นที่ที่เลือก');
  }
}

const areaStatements = (userId, areaIds) => [
  { sql: 'DELETE FROM user_areas WHERE user_id = ?', params: [userId] },
  ...[...new Set(areaIds)].map((a) => ({ sql: 'INSERT INTO user_areas (user_id, area_id) VALUES (?, ?)', params: [userId, a] })),
];

usersRouter.post('/', requirePerm('user.manage'), ah(async (req, res) => {
  const d = parse(z.object({
    ...base,
    employeeId: employeeIdSchema,
    password: pwd,
  }), req.body);
  if (RANK[d.role] > RANK[req.user.role]) throw new HttpError(403, 'ไม่สามารถกำหนดสิทธิ์สูงกว่าสิทธิ์ของคุณได้');
  if (await db.get('SELECT id FROM users WHERE employee_id = ?', [d.employeeId])) throw new HttpError(409, 'รหัสพนักงานนี้ถูกใช้งานแล้ว');
  await validateOrg(d.departmentId, d.areaIds);

  const id = crypto.randomUUID();
  const t = now();
  await db.batch([
    {
      sql: `INSERT INTO users (id, employee_id, password_hash, full_name, phone, role, status, department_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, d.employeeId, await bcrypt.hash(d.password, 10), d.fullName, d.phone ?? null, d.role, d.status, d.departmentId || null, t, t],
    },
    ...areaStatements(id, d.areaIds || []).slice(1),
  ]);
  const row = await db.get(`${SELECT_USER} WHERE u.id = ?`, [id]);
  res.status(201).json({ user: publicUser(row, (await areaMap()).get(id) || []) });
}));

usersRouter.patch('/:id', requirePerm('user.manage'), ah(async (req, res) => {
  const target = await db.get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!target) throw new HttpError(404, 'ไม่พบผู้ใช้งาน');
  assertCanManage(req.user, target);

  const d = parse(z.object({ ...base, password: pwd.optional() }).partial(), req.body);
  const self = target.id === req.user.id;
  if (self && ((d.role && d.role !== target.role) || (d.status && d.status !== target.status))) {
    throw new HttpError(400, 'ไม่สามารถเปลี่ยนสิทธิ์หรือระงับบัญชีของตนเองได้');
  }
  if (d.role && RANK[d.role] > RANK[req.user.role]) throw new HttpError(403, 'ไม่สามารถกำหนดสิทธิ์สูงกว่าสิทธิ์ของคุณได้');
  await validateOrg(d.departmentId, d.areaIds);

  const sets = [];
  const params = [];
  const set = (col, val) => { sets.push(`${col} = ?`); params.push(val); };
  if (d.fullName !== undefined) set('full_name', d.fullName);
  if (d.phone !== undefined) set('phone', d.phone ?? null);
  if (d.role !== undefined) set('role', d.role);
  if (d.status !== undefined) set('status', d.status);
  if (d.departmentId !== undefined) set('department_id', d.departmentId || null);
  if (d.password) set('password_hash', await bcrypt.hash(d.password, 10));
  set('updated_at', now());

  const stmts = [{ sql: `UPDATE users SET ${sets.join(', ')} WHERE id = ?`, params: [...params, target.id] }];
  if (d.areaIds) stmts.push(...areaStatements(target.id, d.areaIds));
  await db.batch(stmts);

  const row = await db.get(`${SELECT_USER} WHERE u.id = ?`, [target.id]);
  res.json({ user: publicUser(row, (await areaMap()).get(target.id) || []) });
}));

usersRouter.delete('/:id', requirePerm('user.manage'), ah(async (req, res) => {
  const target = await db.get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!target) throw new HttpError(404, 'ไม่พบผู้ใช้งาน');
  if (target.id === req.user.id) throw new HttpError(400, 'ไม่สามารถลบบัญชีของตนเองได้');
  assertCanManage(req.user, target);
  const used = await db.get(
    'SELECT COUNT(*) AS n FROM issues WHERE reported_by = ? OR submitted_by = ? OR reviewed_by = ?',
    [target.id, target.id, target.id],
  );
  const photos = await db.get('SELECT COUNT(*) AS n FROM issue_photos WHERE uploaded_by = ?', [target.id]);
  if (Number(used.n) > 0 || Number(photos.n) > 0) {
    throw new HttpError(409, 'ผู้ใช้นี้มีประวัติการบันทึกปัญหา ไม่สามารถลบได้ — กรุณาเปลี่ยนสถานะเป็น "ระงับ" แทน');
  }
  await db.batch([
    { sql: 'DELETE FROM user_areas WHERE user_id = ?', params: [target.id] },
    { sql: 'UPDATE issues SET assigned_to = NULL WHERE assigned_to = ?', params: [target.id] },
    { sql: 'DELETE FROM users WHERE id = ?', params: [target.id] },
  ]);
  if (target.avatar_key) await storage.remove(target.avatar_key).catch(() => {});
  res.json({ ok: true });
}));

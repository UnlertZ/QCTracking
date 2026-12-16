import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db/index.js';
import { ah, HttpError, parse, now, z, optText } from '../utils.js';
import { authenticate, requirePerm } from '../auth.js';
import { canReportInArea } from '../scope.js';

export const orgRouter = Router();
orgRouter.use(authenticate);

const countMap = async (sql) => new Map((await db.all(sql)).map((r) => [r.k, Number(r.n)]));

// Departments with their areas
orgRouter.get('/', ah(async (req, res) => {
  const depts = await db.all('SELECT * FROM departments ORDER BY name');
  const areas = await db.all('SELECT * FROM areas ORDER BY name');
  const hideDev = req.user.role !== 'developer' ? " AND u.role <> 'developer'" : '';
  const issuesByArea = await countMap('SELECT area_id AS k, COUNT(*) AS n FROM issues GROUP BY area_id');
  const usersByArea = await countMap(`SELECT ua.area_id AS k, COUNT(*) AS n FROM user_areas ua JOIN users u ON u.id = ua.user_id WHERE 1=1${hideDev} GROUP BY ua.area_id`);
  const usersByDept = await countMap(`SELECT u.department_id AS k, COUNT(*) AS n FROM users u WHERE u.department_id IS NOT NULL${hideDev} GROUP BY u.department_id`);

  res.json({
    departments: depts.map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description || '',
      userCount: usersByDept.get(d.id) || 0,
      areas: areas
        .filter((a) => a.department_id === d.id)
        .map((a) => ({
          id: a.id,
          departmentId: a.department_id,
          name: a.name,
          description: a.description || '',
          issueCount: issuesByArea.get(a.id) || 0,
          userCount: usersByArea.get(a.id) || 0,
          canReport: canReportInArea(req.user, a),
        })),
    })),
  });
}));

const deptSchema = z.object({
  name: z.string().trim().min(1, 'กรุณากรอกชื่อ').max(200),
  description: optText(1000),
});

orgRouter.post('/departments', requirePerm('org.manage'), ah(async (req, res) => {
  const d = parse(deptSchema, req.body);
  if (await db.get('SELECT id FROM departments WHERE name = ?', [d.name])) throw new HttpError(409, 'มีแผนกชื่อนี้อยู่แล้ว');
  const id = crypto.randomUUID();
  const t = now();
  await db.run('INSERT INTO departments (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [id, d.name, d.description ?? null, t, t]);
  res.status(201).json({ id });
}));

orgRouter.patch('/departments/:id', requirePerm('org.manage'), ah(async (req, res) => {
  const d = parse(deptSchema, req.body);
  const dup = await db.get('SELECT id FROM departments WHERE name = ? AND id <> ?', [d.name, req.params.id]);
  if (dup) throw new HttpError(409, 'มีแผนกชื่อนี้อยู่แล้ว');
  const r = await db.run('UPDATE departments SET name = ?, description = ?, updated_at = ? WHERE id = ?', [d.name, d.description ?? null, now(), req.params.id]);
  if (!r.changes) throw new HttpError(404, 'ไม่พบแผนก');
  res.json({ ok: true });
}));

orgRouter.delete('/departments/:id', requirePerm('org.manage'), ah(async (req, res) => {
  const id = req.params.id;
  if (!(await db.get('SELECT id FROM departments WHERE id = ?', [id]))) throw new HttpError(404, 'ไม่พบแผนก');
  const n = await db.get('SELECT COUNT(*) AS n FROM issues WHERE department_id = ?', [id]);
  if (Number(n.n) > 0) throw new HttpError(409, `แผนกนี้มีรายการปัญหา ${n.n} รายการ ไม่สามารถลบได้`);
  await db.batch([
    { sql: 'DELETE FROM user_areas WHERE area_id IN (SELECT id FROM areas WHERE department_id = ?)', params: [id] },
    { sql: 'DELETE FROM areas WHERE department_id = ?', params: [id] },
    { sql: 'UPDATE users SET department_id = NULL WHERE department_id = ?', params: [id] },
    { sql: 'DELETE FROM departments WHERE id = ?', params: [id] },
  ]);
  res.json({ ok: true });
}));

const areaSchema = deptSchema;

orgRouter.post('/departments/:id/areas', requirePerm('org.manage'), ah(async (req, res) => {
  const d = parse(areaSchema, req.body);
  if (!(await db.get('SELECT id FROM departments WHERE id = ?', [req.params.id]))) throw new HttpError(404, 'ไม่พบแผนก');
  if (await db.get('SELECT id FROM areas WHERE department_id = ? AND name = ?', [req.params.id, d.name])) throw new HttpError(409, 'มีพื้นที่ชื่อนี้ในแผนกแล้ว');
  const id = crypto.randomUUID();
  const t = now();
  await db.run('INSERT INTO areas (id, department_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [id, req.params.id, d.name, d.description ?? null, t, t]);
  res.status(201).json({ id });
}));

orgRouter.patch('/areas/:id', requirePerm('org.manage'), ah(async (req, res) => {
  const d = parse(areaSchema, req.body);
  const area = await db.get('SELECT * FROM areas WHERE id = ?', [req.params.id]);
  if (!area) throw new HttpError(404, 'ไม่พบพื้นที่');
  if (await db.get('SELECT id FROM areas WHERE department_id = ? AND name = ? AND id <> ?', [area.department_id, d.name, area.id])) throw new HttpError(409, 'มีพื้นที่ชื่อนี้ในแผนกแล้ว');
  await db.run('UPDATE areas SET name = ?, description = ?, updated_at = ? WHERE id = ?', [d.name, d.description ?? null, now(), area.id]);
  res.json({ ok: true });
}));

orgRouter.delete('/areas/:id', requirePerm('org.manage'), ah(async (req, res) => {
  const id = req.params.id;
  if (!(await db.get('SELECT id FROM areas WHERE id = ?', [id]))) throw new HttpError(404, 'ไม่พบพื้นที่');
  const n = await db.get('SELECT COUNT(*) AS n FROM issues WHERE area_id = ?', [id]);
  if (Number(n.n) > 0) throw new HttpError(409, `พื้นที่นี้มีรายการปัญหา ${n.n} รายการ ไม่สามารถลบได้`);
  await db.batch([
    { sql: 'DELETE FROM user_areas WHERE area_id = ?', params: [id] },
    { sql: 'DELETE FROM areas WHERE id = ?', params: [id] },
  ]);
  res.json({ ok: true });
}));

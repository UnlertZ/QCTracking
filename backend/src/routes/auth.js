import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { db } from '../db/index.js';
import { storage } from '../storage/index.js';
import { ah, HttpError, parse, now, z, optText, employeeIdSchema } from '../utils.js';
import { authenticate, signToken, setAuthCookie, clearAuthCookie, publicUser, loadAreaIds } from '../auth.js';
import { permissionsFor } from '../permissions.js';
import { imageUpload, saveImage } from '../upload.js';

export const authRouter = Router();
export const profileRouter = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'พยายามเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่' },
});

const password = z.string().min(8, 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร').max(100);
const employeeId = employeeIdSchema;

async function userWithDept(id) {
  return db.get(`SELECT u.*, d.name AS department_name FROM users u LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?`, [id]);
}

async function sessionPayload(id) {
  const row = await userWithDept(id);
  return { ...publicUser(row, await loadAreaIds(id)), permissions: permissionsFor(row.role) };
}

let registerLock = Promise.resolve();
function withRegisterLock(fn) {
  const run = registerLock.then(fn, fn);
  registerLock = run.catch(() => {});
  return run;
}

// Public department list for registration dropdown (names, ids, and whether DB has no users yet)
authRouter.get('/departments', ah(async (_req, res) => {
  const [departments, countRow] = await Promise.all([
    db.all('SELECT id, name FROM departments ORDER BY name'),
    db.get('SELECT COUNT(*) AS n FROM users'),
  ]);
  res.json({ departments, firstUserAdmin: Number(countRow?.n) === 0 });
}));

authRouter.post('/register', limiter, ah(async (req, res) => {
  const d = parse(z.object({
    employeeId, password,
    fullName: z.string().trim().min(2, 'กรุณากรอกชื่อ-นามสกุล').max(200),
    departmentId: z.string().trim().min(1, 'กรุณาเลือกแผนก'),
    phone: optText(50),
  }), req.body);

  if (!(await db.get('SELECT id FROM departments WHERE id = ?', [d.departmentId]))) {
    throw new HttpError(400, 'ไม่พบแผนกที่เลือก');
  }

  const passwordHash = await bcrypt.hash(d.password, 10);
  const id = crypto.randomUUID();
  const t = now();

  const isFirst = await withRegisterLock(async () => {
    const exists = await db.get('SELECT id FROM users WHERE employee_id = ?', [d.employeeId]);
    if (exists) throw new HttpError(409, 'รหัสพนักงานนี้ถูกใช้งานแล้ว');

    const { n } = await db.get('SELECT COUNT(*) AS n FROM users');
    const firstUser = Number(n) === 0;
    const role = firstUser ? 'admin' : 'staff';
    const status = firstUser ? 'active' : 'pending';

    // First user in an empty database becomes an active admin; subsequent registrants wait for Admin approval.
    try {
      await db.run(
        `INSERT INTO users (id, employee_id, password_hash, full_name, phone, role, status, department_id, created_at, updated_at, last_login_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, d.employeeId, passwordHash, d.fullName, d.phone ?? null, role, status, d.departmentId, t, t, firstUser ? t : null],
      );
    } catch (e) {
      if (db.isUniqueViolation(e)) throw new HttpError(409, 'รหัสพนักงานนี้ถูกใช้งานแล้ว');
      throw e;
    }
    return firstUser;
  });

  if (isFirst) {
    setAuthCookie(res, signToken({ id }));
    return res.status(201).json({
      pendingApproval: false,
      message: 'สมัครสมาชิกสำเร็จ บัญชีแรกถูกกำหนดสิทธิ์เป็นแอดมินและพร้อมใช้งานทันที',
      user: await sessionPayload(id),
    });
  }

  res.status(201).json({
    pendingApproval: true,
    message: 'สมัครสมาชิกสำเร็จ กรุณารอแอดมินอนุมัติบัญชีก่อนเข้าสู่ระบบ',
    user: { id, employeeId: d.employeeId, fullName: d.fullName, departmentId: d.departmentId, role: 'staff', status: 'pending' },
  });
}));

authRouter.post('/login', limiter, ah(async (req, res) => {
  const d = parse(z.object({ employeeId: z.string().trim().min(1, 'กรุณากรอกรหัสพนักงาน').transform((v) => v.toUpperCase()), password: z.string().min(1, 'กรุณากรอกรหัสผ่าน') }), req.body);
  const row = await db.get('SELECT * FROM users WHERE employee_id = ?', [d.employeeId]);
  const ok = row && (await bcrypt.compare(d.password, row.password_hash));
  if (!ok) throw new HttpError(401, 'รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง');
  if (row.status === 'pending') throw new HttpError(403, 'บัญชีของคุณอยู่ระหว่างรออนุมัติจากแอดมิน');
  if (row.status !== 'active') throw new HttpError(403, 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อแอดมิน');
  await db.run('UPDATE users SET last_login_at = ? WHERE id = ?', [now(), row.id]);
  setAuthCookie(res, signToken(row));
  res.json({ user: await sessionPayload(row.id) });
}));

authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', authenticate, (req, res) => res.json({ user: req.user }));

// ---------------- Profile ----------------
profileRouter.use(authenticate);

profileRouter.patch('/', ah(async (req, res) => {
  const d = parse(z.object({
    fullName: z.string().trim().min(2, 'กรุณากรอกชื่อ-นามสกุล').max(200),
    phone: optText(50),
  }), req.body);
  await db.run('UPDATE users SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?', [d.fullName, d.phone ?? null, now(), req.user.id]);
  res.json({ user: await sessionPayload(req.user.id) });
}));

profileRouter.post('/password', ah(async (req, res) => {
  const d = parse(z.object({ currentPassword: z.string().min(1, 'กรุณากรอกรหัสผ่านปัจจุบัน'), newPassword: password }), req.body);
  const row = await db.get('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!(await bcrypt.compare(d.currentPassword, row.password_hash))) throw new HttpError(400, 'รหัสผ่านปัจจุบันไม่ถูกต้อง');
  await db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [await bcrypt.hash(d.newPassword, 10), now(), req.user.id]);
  res.json({ ok: true });
}));

profileRouter.post('/avatar', imageUpload.single('file'), ah(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'กรุณาเลือกรูปภาพ');
  const old = (await db.get('SELECT avatar_key FROM users WHERE id = ?', [req.user.id])).avatar_key;
  const key = await saveImage(`avatars/${req.user.id}`, req.file);
  await db.run('UPDATE users SET avatar_key = ?, updated_at = ? WHERE id = ?', [key, now(), req.user.id]);
  if (old) await storage.remove(old).catch(() => {});
  res.json({ user: await sessionPayload(req.user.id) });
}));

profileRouter.delete('/avatar', ah(async (req, res) => {
  const old = (await db.get('SELECT avatar_key FROM users WHERE id = ?', [req.user.id])).avatar_key;
  await db.run('UPDATE users SET avatar_key = NULL, updated_at = ? WHERE id = ?', [now(), req.user.id]);
  if (old) await storage.remove(old).catch(() => {});
  res.json({ user: await sessionPayload(req.user.id) });
}));

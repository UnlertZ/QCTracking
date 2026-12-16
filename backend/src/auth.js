import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { db } from './db/index.js';
import { HttpError } from './utils.js';
import { hasPerm, permissionsFor } from './permissions.js';

export function signToken(user) {
  return jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

export function setAuthCookie(res, token) {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
}

export const clearAuthCookie = (res) => res.clearCookie(config.cookieName, { path: '/' });

// Load areas assigned to a user
export async function loadAreaIds(userId) {
  const rows = await db.all('SELECT area_id FROM user_areas WHERE user_id = ?', [userId]);
  return rows.map((r) => r.area_id);
}

export function publicUser(row, areaIds = []) {
  return {
    id: row.id,
    employeeId: row.employee_id,
    fullName: row.full_name,
    phone: row.phone || '',
    role: row.role,
    status: row.status,
    departmentId: row.department_id || null,
    departmentName: row.department_name || null,
    avatarUrl: row.avatar_key ? `/api/files/${row.avatar_key}` : null,
    areaIds,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at || null,
  };
}

export async function authenticate(req, _res, next) {
  try {
    const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
    const token = req.cookies?.[config.cookieName] || bearer;
    if (!token) throw new HttpError(401, 'กรุณาเข้าสู่ระบบ');
    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      throw new HttpError(401, 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    }
    const row = await db.get(
      `SELECT u.*, d.name AS department_name FROM users u LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?`,
      [payload.sub],
    );
    if (!row) throw new HttpError(401, 'ไม่พบผู้ใช้งาน');
    if (row.status === 'pending') throw new HttpError(403, 'บัญชีของคุณอยู่ระหว่างรออนุมัติจากแอดมิน');
    if (row.status !== 'active') throw new HttpError(403, 'บัญชีนี้ถูกระงับการใช้งาน');
    const areaIds = await loadAreaIds(row.id);
    req.user = { ...publicUser(row, areaIds), permissions: permissionsFor(row.role) };
    next();
  } catch (e) {
    next(e);
  }
}

export const requirePerm = (perm) => (req, _res, next) =>
  hasPerm(req.user.role, perm) ? next() : next(new HttpError(403, 'คุณไม่มีสิทธิ์ดำเนินการนี้'));

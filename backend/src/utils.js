import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Wrap async route handlers (Express 4 does not catch rejected promises)
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function parse(schema, data) {
  const r = schema.safeParse(data ?? {});
  if (!r.success) {
    const i = r.error.issues[0];
    const field = i.path.join('.') || 'body';
    throw new HttpError(400, i.message && !/^(Invalid|Required|Expected)/i.test(i.message)
      ? i.message
      : `ข้อมูลไม่ถูกต้อง: ${field}`);
  }
  return r.data;
}

export const now = () => new Date().toISOString();

// Optional text: '' -> null
export const optText = (max = 1000) =>
  z.preprocess((v) => (typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v), z.string().max(max, 'ข้อความยาวเกินไป').nullable().optional());

// Employee code (replaces e-mail as the login identifier). Stored upper-case.
export const employeeIdSchema = z
  .string()
  .trim()
  .min(3, 'รหัสพนักงานต้องมีอย่างน้อย 3 ตัวอักษร')
  .max(30, 'รหัสพนักงานยาวเกินไป')
  .regex(/^[A-Za-z0-9._-]+$/, 'รหัสพนักงานใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข และ . _ -')
  .transform((v) => v.toUpperCase());

export { z };

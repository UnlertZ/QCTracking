import { Router } from 'express';
import { storage } from '../storage/index.js';
import { ah, HttpError } from '../utils.js';
import { authenticate } from '../auth.js';

export const filesRouter = Router();
filesRouter.use(authenticate);

// Photos live in a private container/folder; they are streamed to signed-in users only.
filesRouter.get('/*', ah(async (req, res) => {
  const key = req.params[0];
  if (!key || key.includes('..') || key.startsWith('/') || !/^(issues|avatars)\//.test(key)) throw new HttpError(404, 'ไม่พบไฟล์');
  const file = await storage.get(key);
  if (!file) throw new HttpError(404, 'ไม่พบไฟล์');
  res.setHeader('Content-Type', file.contentType);
  if (file.size != null) res.setHeader('Content-Length', String(file.size));
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  file.stream.on('error', () => res.destroy());
  file.stream.pipe(res);
}));

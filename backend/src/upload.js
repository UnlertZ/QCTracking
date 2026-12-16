import multer from 'multer';
import crypto from 'node:crypto';
import { config } from './config.js';
import { HttpError } from './utils.js';
import { storage } from './storage/index.js';

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heif' };

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 10 },
  fileFilter(_req, file, cb) {
    if (EXT[file.mimetype]) return cb(null, true);
    cb(new HttpError(400, 'รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WEBP, GIF, HEIC)'));
  },
});

// Store an uploaded image in the configured storage provider; returns its key.
export async function saveImage(prefix, file) {
  const key = `${prefix}/${crypto.randomUUID()}.${EXT[file.mimetype]}`;
  await storage.put(key, file.buffer, file.mimetype);
  return key;
}

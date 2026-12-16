import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { config } from './config.js';
import { db } from './db/index.js';
import { storage } from './storage/index.js';
import { HttpError } from './utils.js';
import { authRouter, profileRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { orgRouter } from './routes/org.js';
import { issuesRouter } from './routes/issues.js';
import { dashboardRouter } from './routes/dashboard.js';
import { filesRouter } from './routes/files.js';
import { systemRouter, metaRouter } from './routes/system.js';
import { exportRouter } from './routes/export.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // Azure App Service sits behind a proxy
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'img-src': ["'self'", 'data:', 'blob:'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      },
    },
  }));
  app.use(compression());
  if (!config.isProd) app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    let dbOk = true; let storageOk = true;
    try { await db.get('SELECT 1 AS ok'); } catch { dbOk = false; }
    try { await storage.ping(); } catch { storageOk = false; }
    res.status(dbOk && storageOk ? 200 : 503).json({ status: dbOk && storageOk ? 'ok' : 'degraded', db: db.provider, storage: storage.provider });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/org', orgRouter);
  app.use('/api/issues', issuesRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/files', filesRouter);
  app.use('/api/system', systemRouter);
  app.use('/api/meta', metaRouter);
  app.use('/api/export', exportRouter);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'ไม่พบ API ที่ร้องขอ')));

  // Serve the built React app (production / single-App-Service deployment)
  const dist = path.resolve(config.backendRoot, '../frontend/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.code === 'LIMIT_FILE_SIZE') err = new HttpError(413, `ไฟล์ใหญ่เกิน ${config.maxUploadMb} MB`);
    else if (err?.name === 'MulterError') err = new HttpError(400, 'อัปโหลดไฟล์ไม่สำเร็จ');
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'เกิดข้อผิดพลาดภายในระบบ' : err.message });
  });
  return app;
}

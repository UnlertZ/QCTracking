import { Router } from 'express';
import os from 'node:os';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { storage } from '../storage/index.js';
import { ah } from '../utils.js';
import { authenticate, requirePerm } from '../auth.js';
import { PERMISSIONS, ROLES, ROLE_LABELS } from '../permissions.js';

export const systemRouter = Router();
export const metaRouter = Router();

// Role / permission matrix (non-developers do not see the developer role)
metaRouter.get('/roles', authenticate, (req, res) => {
  const rank = Object.fromEntries(ROLES.map((r, i) => [r, i]));
  const visibleRoles = req.user.role === 'developer' ? ROLES : ROLES.filter((r) => r !== 'developer');
  res.json({
    roles: visibleRoles.map((r) => ({ key: r, label: ROLE_LABELS[r] })),
    permissions: Object.entries(PERMISSIONS)
      .filter(([, v]) => visibleRoles.includes(v.min))
      .map(([key, v]) => ({
        key,
        label: v.label,
        roles: visibleRoles.filter((r) => rank[r] >= rank[v.min]),
      })),
  });
});

systemRouter.get('/info', authenticate, requirePerm('system.view'), ah(async (_req, res) => {
  const count = async (t) => Number((await db.get(`SELECT COUNT(*) AS n FROM ${t}`)).n);
  let dbOk = true; let storageOk = true;
  try { await db.get('SELECT 1 AS ok'); } catch { dbOk = false; }
  try { await storage.ping(); } catch { storageOk = false; }
  res.json({
    environment: config.isProd ? 'production' : 'development',
    node: process.version,
    host: os.hostname(),
    uptimeSeconds: Math.round(process.uptime()),
    database: { provider: db.provider, label: db.label, ok: dbOk },
    storage: { provider: storage.provider, label: storage.label, ok: storageOk },
    counts: {
      users: await count('users'), departments: await count('departments'), areas: await count('areas'),
      issues: await count('issues'), photos: await count('issue_photos'),
    },
  });
}));

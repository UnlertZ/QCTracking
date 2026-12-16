import { Router } from 'express';
import { db } from '../db/index.js';
import { ah } from '../utils.js';
import { authenticate, requirePerm } from '../auth.js';
import { hasPerm } from '../permissions.js';
import { buildTrendBuckets, resolvePeriod } from '../period.js';

export const dashboardRouter = Router();
dashboardRouter.use(authenticate, requirePerm('dashboard.view'));

dashboardRouter.get('/', ah(async (req, res) => {
  const period = String(req.query.period || 'all').toLowerCase();
  const range = String(req.query.range || (req.query.days ? `${req.query.days}d` : '14d'));
  const resolved = resolvePeriod(period, req.query.periodValue);

  const hasRange = !!(resolved.startIso && resolved.endIso);
  const rangeWhere = hasRange ? 'i.found_at >= ? AND i.found_at < ?' : '';
  const rangeParams = hasRange ? [resolved.startIso, resolved.endIso] : [];
  const andRange = hasRange ? ` AND ${rangeWhere}` : '';
  const onlyRange = hasRange ? `WHERE ${rangeWhere}` : '';

  const byStatus = Object.fromEntries(
    (await db.all(`SELECT i.status AS k, COUNT(*) AS n FROM issues i ${onlyRange} GROUP BY i.status`, rangeParams)).map((r) => [r.k, Number(r.n)]),
  );
  const bySeverityOpen = Object.fromEntries(
    (await db.all(`SELECT i.severity AS k, COUNT(*) AS n FROM issues i WHERE i.status IN ('open','in_progress')${andRange} GROUP BY i.severity`, rangeParams)).map((r) => [r.k, Number(r.n)]),
  );
  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);

  const byDepartment = (await db.all(`
    SELECT d.id, d.name,
      COUNT(i.id) AS total,
      SUM(CASE WHEN i.status IN ('open','in_progress') THEN 1 ELSE 0 END) AS pending
    FROM departments d LEFT JOIN issues i ON i.department_id = d.id${andRange}
    GROUP BY d.id, d.name ORDER BY d.name`, rangeParams)).map((r) => ({ id: r.id, name: r.name, total: Number(r.total), pending: Number(r.pending || 0) }));

  const byArea = (await db.all(`
    SELECT a.id, a.name, d.name AS department_name,
      COUNT(i.id) AS total,
      SUM(CASE WHEN i.status IN ('open','in_progress') THEN 1 ELSE 0 END) AS pending
    FROM areas a JOIN departments d ON d.id = a.department_id LEFT JOIN issues i ON i.area_id = a.id${andRange}
    GROUP BY a.id, a.name, d.name`, rangeParams))
    .map((r) => ({ id: r.id, name: r.name, departmentName: r.department_name, total: Number(r.total), pending: Number(r.pending || 0) }))
    .sort((x, y) => y.total - x.total)
    .slice(0, 8);

  // Trend: found vs resolved bucketed in Asia/Bangkok according to selected day/week/month/range
  const tb = buildTrendBuckets(resolved, range);
  const cWhere = tb.endIso ? 'found_at >= ? AND found_at < ?' : 'found_at >= ?';
  const cParams = tb.endIso ? [tb.sinceIso, tb.endIso] : [tb.sinceIso];
  const rWhere = tb.endIso ? 'resolved_at IS NOT NULL AND resolved_at >= ? AND resolved_at < ?' : 'resolved_at IS NOT NULL AND resolved_at >= ?';
  const rParams = tb.endIso ? [tb.sinceIso, tb.endIso] : [tb.sinceIso];

  const created = await db.all(`SELECT found_at FROM issues WHERE ${cWhere}`, cParams);
  const resolvedRows = await db.all(`SELECT resolved_at FROM issues WHERE ${rWhere}`, rParams);
  for (const r of created) {
    const b = tb.map.get(tb.bucketFn(r.found_at));
    if (b) b.created++;
  }
  for (const r of resolvedRows) {
    const b = tb.map.get(tb.bucketFn(r.resolved_at));
    if (b) b.resolved++;
  }

  // Average resolution time (hours)
  const done = await db.all(`SELECT i.created_at, i.resolved_at FROM issues i WHERE i.resolved_at IS NOT NULL${andRange}`, rangeParams);
  const avgResolveHours = done.length
    ? Math.round((done.reduce((s, r) => s + (new Date(r.resolved_at) - new Date(r.created_at)), 0) / done.length / 3600000) * 10) / 10
    : null;

  const rp = db.paginate(`
    SELECT i.id, i.issue_no, i.title, i.severity, i.status, i.found_at, i.created_at, a.name AS area_name, d.name AS department_name
    FROM issues i JOIN areas a ON a.id = i.area_id JOIN departments d ON d.id = i.department_id
    ${onlyRange}
    ORDER BY i.found_at DESC, i.created_at DESC, i.id`, rangeParams, 6, 0);
  const recent = await db.all(rp.sql, rp.params);

  const mine = await db.get(
    `SELECT COUNT(*) AS n FROM issues i WHERE (i.reported_by = ? OR i.assigned_to = ?) AND i.status IN ('open','in_progress')${andRange}`,
    [req.user.id, req.user.id, ...rangeParams],
  );
  const pendingUsers = hasPerm(req.user.role, 'user.manage')
    ? Number((await db.get("SELECT COUNT(*) AS n FROM users WHERE status = 'pending' AND role <> 'developer'")).n)
    : 0;

  res.json({
    period: resolved.period,
    periodValue: resolved.value,
    trendUnit: tb.unit,
    pendingUsers,
    totals: {
      total,
      open: byStatus.open || 0,
      inProgress: byStatus.in_progress || 0,
      resolved: byStatus.resolved || 0,
      closed: byStatus.closed || 0,
      criticalPending: bySeverityOpen.critical || 0,
      myPending: Number(mine.n),
      avgResolveHours,
    },
    bySeverity: ['critical', 'high', 'medium', 'low'].map((k) => ({ severity: k, count: bySeverityOpen[k] || 0 })),
    byDepartment,
    byArea,
    trend: [...tb.map.values()],
    recent: recent.map((r) => ({
      id: r.id, issueNo: r.issue_no, title: r.title, severity: r.severity, status: r.status,
      areaName: r.area_name, departmentName: r.department_name, foundAt: r.found_at, createdAt: r.created_at,
    })),
  });
}));

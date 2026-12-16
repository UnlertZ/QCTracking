// API smoke test. Run the server first (npm run dev), then: npm run test:smoke -w backend
// Uses the demo accounts created by SEED_DEMO.
const BASE = process.env.API_URL || 'http://localhost:4000/api';

function client() {
  let cookie = '';
  const call = async (method, url, body, isForm = false) => {
    const res = await fetch(BASE + url, {
      method,
      headers: { ...(cookie ? { cookie } : {}), ...(body && !isForm ? { 'content-type': 'application/json' } : {}) },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  };
  // raw binary/text response (for file downloads)
  call.raw = async (method, url) => {
    const res = await fetch(BASE + url, { method, headers: cookie ? { cookie } : {} });
    return { status: res.status, type: res.headers.get('content-type') || '', bytes: Buffer.from(await res.arrayBuffer()) };
  };
  return call;
}

let failed = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`);
  if (!cond) failed++;
};

const login = async (employeeId, password) => {
  const c = client();
  const r = await c('POST', '/auth/login', { employeeId, password });
  if (r.status !== 200) throw new Error(`login failed ${employeeId}: ${JSON.stringify(r.data)}`);
  return c;
};

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const photoForm = (phase) => {
  const f = new FormData();
  f.append('phase', phase);
  f.append('files', new Blob([png], { type: 'image/png' }), 'test.png');
  return f;
};

// ---- auth ----
const anon = client();
check('unauthenticated /me -> 401', (await anon('GET', '/auth/me')).status === 401);
check('bad password -> 401', (await anon('POST', '/auth/login', { employeeId: 'ADM001', password: 'nope-nope' })).status === 401);
check('login is case-insensitive on employee ID', (await anon('POST', '/auth/login', { employeeId: 'adm001', password: 'Admin@12345' })).status === 200);
const pubDepts = await anon('GET', '/auth/departments');
check('public register departments include all 28 company depts', pubDepts.status === 200 && ['Continuous Improvement', 'Plant Management', 'Quality Shopfloor', 'Warehouse Shopfloor'].every((n) => pubDepts.data.departments.some((d) => d.name === n)));
const regDept = pubDepts.data.departments.find((d) => d.name === 'Quality Shopfloor');

check('invalid employee ID rejected on register', (await client()('POST', '/auth/register', { employeeId: 'a b', departmentId: regDept.id, password: 'Passw0rd!', fullName: 'Bad Id' })).status === 400);
check('register without department rejected', (await client()('POST', '/auth/register', { employeeId: 'T99999', password: 'Passw0rd!', fullName: 'No Dept' })).status === 400);

const empId = `T${Date.now().toString().slice(-8)}`;
const reg = client();
const r1 = await reg('POST', '/auth/register', { employeeId: empId, departmentId: regDept.id, password: 'Passw0rd!', fullName: 'Test User' });
check('register -> pending approval (no auth cookie)', r1.status === 201 && r1.data.pendingApproval === true && r1.data.user.status === 'pending' && r1.data.user.departmentId === regDept.id, JSON.stringify(r1.data));
check('pending user has no active session', (await reg('GET', '/auth/me')).status === 401);
check('pending user login blocked (403)', (await client()('POST', '/auth/login', { employeeId: empId, password: 'Passw0rd!' })).status === 403);
check('duplicate employee ID -> 409', (await client()('POST', '/auth/register', { employeeId: empId.toLowerCase(), departmentId: regDept.id, password: 'Passw0rd!', fullName: 'Dup' })).status === 409);

const staff = await login('EMP001', 'Staff@12345');
const sup = await login('SUP001', 'Super@12345');
const admin = await login('ADM001', 'Admin@12345');
const dev = await login('DEV001', 'Dev@12345');

// Admin sees pending user and approves (still no assigned areas yet)
const preUsers = await admin('GET', '/users');
check('admin sees pendingCount >= 1', preUsers.data.pendingCount >= 1);
const pendingTarget = preUsers.data.items.find((u) => u.employeeId === empId);
check('pending user sorted with pending status', !!pendingTarget && pendingTarget.status === 'pending' && pendingTarget.departmentId === regDept.id);
const appRes = await admin('PATCH', `/users/${pendingTarget.id}`, { status: 'active' });
check('admin approves pending user', appRes.status === 200 && appRes.data.user.status === 'active');
const guest = await login(empId, 'Passw0rd!'); // approved staff with no assigned areas yet

// ---- permissions ----
const org = (await staff('GET', '/org')).data.departments;
const qc = org.find((d) => d.name.startsWith('QC'));
const qa = org.find((d) => d.name.startsWith('QA'));
const staffArea = qc.areas.find((a) => a.canReport);
const otherArea = qa.areas[0];
check('staff has reportable area', !!staffArea);
check('staff cannot report in unassigned area', !otherArea.canReport);

check('new user dashboard ok', (await guest('GET', '/dashboard')).status === 200);
check('new user (no areas) cannot create issue', (await guest('POST', '/issues', { title: 'abc def', severity: 'low', areaId: staffArea.id })).status === 403);
check('new user cannot list users', (await guest('GET', '/users')).status === 403);
check('staff cannot list users', (await staff('GET', '/users')).status === 403);
check('supervisor can list users', (await sup('GET', '/users')).status === 200);
check('supervisor cannot manage org', (await sup('POST', '/org/departments', { name: 'x' })).status === 403);
check('staff cannot see system info', (await staff('GET', '/system/info')).status === 403);
check('developer sees system info', (await dev('GET', '/system/info')).status === 200);

// ---- issue lifecycle ----
const bad = await staff('POST', '/issues', { title: 'ปัญหานอกพื้นที่', severity: 'low', areaId: otherArea.id });
check('staff blocked from unassigned area', bad.status === 403, JSON.stringify(bad.data));

const created = await staff('POST', '/issues', { title: 'ทดสอบ: พบรอยแตกที่ฝาขวด', description: 'smoke test', severity: 'high', areaId: staffArea.id, category: 'บรรจุภัณฑ์' });
check('staff creates issue', created.status === 201, JSON.stringify(created.data));
const id = created.data.issue.id;

const early = await staff('PATCH', `/issues/${id}`, { status: 'resolved', resolutionNote: 'แก้แล้ว' });
check('cannot resolve without After photo', early.status === 400, JSON.stringify(early.data));

const up1 = await staff('POST', `/issues/${id}/photos`, photoForm('before'), true);
check('upload Before photo', up1.status === 201, JSON.stringify(up1.data));
const up2 = await staff('POST', `/issues/${id}/photos`, photoForm('after'), true);
check('upload After photo', up2.status === 201, JSON.stringify(up2.data));

const detail = await staff('GET', `/issues/${id}`);
check('detail has before+after', detail.data.issue.photos.length === 2 && detail.data.issue.beforeCount === 1 && detail.data.issue.afterCount === 1);

const fileRes = await fetch(`${BASE.replace('/api', '')}${detail.data.issue.photos[0].url}`);
check('photo requires auth', fileRes.status === 401);

check('cannot submit without resolutionNote', (await staff('PATCH', `/issues/${id}`, { status: 'resolved' })).status === 400);
check('staff cannot close', (await staff('PATCH', `/issues/${id}`, { status: 'closed' })).status === 403);
check('supervisor cannot close', (await sup('PATCH', `/issues/${id}`, { status: 'closed' })).status === 403);
check('admin cannot close before submission', (await admin('PATCH', `/issues/${id}`, { status: 'closed' })).status === 400);

const sub1 = await staff('PATCH', `/issues/${id}`, { status: 'resolved', resolutionNote: 'เปลี่ยนซีลฝาขวดแล้ว' });
check('staff submits fix (resolved / waiting review)', sub1.status === 200 && sub1.data.issue.status === 'resolved' && sub1.data.issue.resolutionNote === 'เปลี่ยนซีลฝาขวดแล้ว');
check('cannot wipe resolutionNote while resolved', (await staff('PATCH', `/issues/${id}`, { resolutionNote: '' })).status === 400);

check('staff cannot review', (await staff('POST', `/issues/${id}/review`, { decision: 'approve' })).status === 403);
check('supervisor cannot close submitted', (await sup('PATCH', `/issues/${id}`, { status: 'closed' })).status === 403);
check('supervisor cannot approve review', (await sup('POST', `/issues/${id}/review`, { decision: 'approve' })).status === 403);
check('supervisor cannot reject review', (await sup('POST', `/issues/${id}/review`, { decision: 'reject', reviewNote: 'แก้ใหม่' })).status === 403);

check('admin reject requires reviewNote', (await admin('POST', `/issues/${id}/review`, { decision: 'reject' })).status === 400);
const rej = await admin('POST', `/issues/${id}/review`, { decision: 'reject', reviewNote: 'รูป After ยังไม่ชัดเจน' });
check('admin sends back for rework', rej.status === 200 && rej.data.issue.status === 'in_progress' && rej.data.issue.reviewAction === 'rejected' && rej.data.issue.resolvedAt === null, JSON.stringify(rej.data));

const sub2 = await staff('PATCH', `/issues/${id}`, { status: 'resolved', resolutionNote: 'ถ่ายรูป After ใหม่ชัดเจนแล้ว' });
check('staff resubmits after rework', sub2.status === 200 && sub2.data.issue.status === 'resolved');

const app = await admin('POST', `/issues/${id}/review`, { decision: 'approve', reviewNote: 'ตรวจสอบเรียบร้อย' });
check('admin approves and closes', app.status === 200 && app.data.issue.status === 'closed' && app.data.issue.reviewAction === 'approved', JSON.stringify(app.data));

check('staff cannot edit closed', (await staff('PATCH', `/issues/${id}`, { title: 'hacked title' })).status === 403);
check('supervisor cannot edit closed', (await sup('PATCH', `/issues/${id}`, { title: 'sup edit closed' })).status === 403);
check('supervisor cannot upload photo to closed', (await sup('POST', `/issues/${id}/photos`, photoForm('after'), true)).status === 403);
check('new user cannot delete', (await guest('DELETE', `/issues/${id}`)).status === 403);
check('issues list works', (await guest('GET', '/issues?search=ทดสอบ')).data.total >= 1);

// ---- user management ----
const usersData = await admin('GET', '/users');
const users = usersData.data.items;
check('admin cannot see developer in user list', !users.some((u) => u.role === 'developer'));
check('admin filtering role=developer sees empty', (await admin('GET', '/users?role=developer')).data.items.length === 0);
const devUsers = (await dev('GET', '/users')).data.items;
const devUser = devUsers.find((u) => u.role === 'developer');
check('developer sees developer in user list', !!devUser);
check('admin GET /users/:devId -> 404', (await admin('GET', `/users/${devUser.id}`)).status === 404);
check('admin cannot see developer in assignable', !(await admin('GET', '/users/assignable')).data.items.some((u) => u.role === 'developer'));
check('admin cannot assign issue to developer', (await admin('POST', '/issues', { title: 'assign dev test', severity: 'low', areaId: staffArea.id, assignedTo: devUser.id })).status === 403);
check('supervisor cannot assign issue to developer', (await sup('PATCH', `/issues/${id}`, { assignedTo: devUser.id })).status === 403);
check('admin cannot see developer in role matrix', !(await admin('GET', '/meta/roles')).data.roles.some((r) => r.key === 'developer'));

const target = users.find((u) => u.employeeId === empId);
check('admin sees approved user', !!target && target.status === 'active');
const up = await admin('PATCH', `/users/${target.id}`, { role: 'staff', departmentId: qc.id, areaIds: [staffArea.id] });
check('admin assigns area to user', up.status === 200 && up.data.user.role === 'staff' && up.data.user.areaIds.length === 1, JSON.stringify(up.data));
check('admin cannot grant developer', (await admin('PATCH', `/users/${target.id}`, { role: 'developer' })).status === 403);
check('admin cannot edit developer', (await admin('PATCH', `/users/${devUser.id}`, { fullName: 'x y' })).status === 403);
const self = users.find((u) => u.employeeId === 'ADM001');
check('admin cannot demote self', (await admin('PATCH', `/users/${self.id}`, { role: 'staff' })).status === 400);
check('developer can grant admin', (await dev('PATCH', `/users/${target.id}`, { role: 'admin' })).status === 200);

// ---- org management ----
const nd = await admin('POST', '/org/departments', { name: `Dept ${Date.now()}` });
check('admin adds department', nd.status === 201);
const na = await admin('POST', `/org/departments/${nd.data.id}/areas`, { name: 'Area A' });
check('admin adds area', na.status === 201);
check('admin deletes area', (await admin('DELETE', `/org/areas/${na.data.id}`)).status === 200);
check('admin deletes department', (await admin('DELETE', `/org/departments/${nd.data.id}`)).status === 200);
check('cannot delete area with issues', (await admin('DELETE', `/org/areas/${staffArea.id}`)).status === 409);

// ---- period breakdown (day / week / month) ----
const todayBkk = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const monthBkk = todayBkk.slice(0, 7);
const dashDay = await staff('GET', `/dashboard?period=day&periodValue=${todayBkk}`);
check('dashboard day breakdown (24 hours)', dashDay.status === 200 && dashDay.data.trend.length === 24 && dashDay.data.totals.total >= 1, JSON.stringify(dashDay.data));
const dashWeek = await staff('GET', '/dashboard?period=week');
check('dashboard week breakdown (7 days)', dashWeek.status === 200 && dashWeek.data.trend.length === 7 && dashWeek.data.totals.total >= 1);
const dashMonth = await staff('GET', `/dashboard?period=month&periodValue=${monthBkk}`);
check('dashboard month breakdown', dashMonth.status === 200 && dashMonth.data.trend.length >= 28 && dashMonth.data.totals.total >= 1);
const dash12m = await staff('GET', '/dashboard?period=all&range=12m');
check('dashboard all 12-month grouping', dash12m.status === 200 && dash12m.data.trend.length === 12);
const listDay = await staff('GET', `/issues?period=day&periodValue=${todayBkk}&search=${encodeURIComponent('รอยแตกที่ฝาขวด')}`);
check('issues filter by selected day', listDay.status === 200 && listDay.data.total === 1);
const listOldDay = await staff('GET', '/issues?period=day&periodValue=2020-01-01');
check('issues empty on day with no data', listOldDay.status === 200 && listOldDay.data.total === 0);

// ---- export (admin+ only) ----
check('staff cannot export issues .xlsx', (await staff('GET', '/export/issues.xlsx')).status === 403);
check('staff cannot export report', (await staff('GET', `/export/report?ids=${id}`)).status === 403);
check('supervisor cannot export issues .csv', (await sup('GET', '/export/issues.csv')).status === 403);
check('supervisor cannot export report', (await sup('GET', `/export/report?ids=${id}`)).status === 403);
check('supervisor cannot export users', (await sup('GET', '/export/users.xlsx')).status === 403);
check('supervisor cannot export org', (await sup('GET', '/export/org.xlsx')).status === 403);
const xl = await admin.raw('GET', '/export/issues.xlsx?status=closed');
check('admin exports issues .xlsx', xl.status === 200 && /spreadsheetml/.test(xl.type) && xl.bytes.slice(0, 2).toString() === 'PK', `${xl.status} ${xl.type}`);
const csv = await admin.raw('GET', '/export/issues.csv?search=' + encodeURIComponent('รอยแตกที่ฝาขวด'));
check('admin exports issues .csv (UTF-8 BOM, filtered)', csv.status === 200 && csv.bytes.slice(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])) && csv.bytes.toString('utf8').includes('ISS-'), `${csv.status}`);
check('export honours filters', csv.bytes.toString('utf8').trim().split('\n').length === 2);
check('admin printable report data', ((await admin('GET', `/export/report?ids=${id}`)).data.items || []).length === 1);
check('staff cannot export users', (await staff('GET', '/export/users.xlsx')).status === 403);
const ux = await admin.raw('GET', '/export/users.csv');
check('admin exports users .csv (no dev, no pwd)', ux.status === 200 && ux.bytes.toString('utf8').includes('ADM001') && !ux.bytes.toString('utf8').includes('DEV001') && !ux.bytes.toString('utf8').includes('password'), `${ux.status}`);
const ox = await admin.raw('GET', '/export/org.xlsx');
check('admin exports departments/areas .xlsx', ox.status === 200 && ox.bytes.slice(0, 2).toString() === 'PK');
check('bad export format -> 400', (await admin('GET', '/export/users.pdf')).status === 400);

// ---- cleanup ----
check('supervisor deletes issue', (await sup('DELETE', `/issues/${id}`)).status === 200);
check('admin deletes test user', (await admin('DELETE', `/users/${target.id}`)).status === 200);

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);

import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { config } from './config.js';
import { db } from './db/index.js';
import { storage } from './storage/index.js';

const iso = (daysAgo, hour = 9) => {
  const d = new Date(Date.now() - daysAgo * 86400000);
  d.setUTCHours(hour, Math.floor(Math.random() * 59), 0, 0);
  return d.toISOString();
};

const svg = (label, color) => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><rect width="800" height="600" fill="${color}"/><text x="400" y="300" font-size="48" font-family="sans-serif" fill="#fff" text-anchor="middle">${label}</text><text x="400" y="360" font-size="24" font-family="sans-serif" fill="#ffffffcc" text-anchor="middle">(demo placeholder)</text></svg>`,
);

const STANDARD_DEPARTMENTS = [
  'Continuous Improvement',
  'Engineering',
  'Finance Controlling',
  'Finance Excellence Center',
  'Human Resources',
  'Logistics Office',
  'Maintenance Admin',
  'Maintenance Office',
  'Maintenance Shopfloor',
  'Plant Management',
  'Procurement',
  'Production 1 Mix',
  'Production 1 Pac',
  'Production 2 Mix',
  'Production 2 Pac',
  'Production Admin',
  'Production Office',
  'Production Sup',
  'Quality Admin',
  'Quality Office',
  'Quality Shopfloor',
  'Safety Health & Environment',
  'Supply Planning',
  'Utility Office',
  'Utility Shopfloor',
  'Warehouse Admin',
  'Warehouse Office',
  'Warehouse Shopfloor',
];

export async function seed() {
  // Legacy: the 'guest' role was removed; convert any existing guest accounts to staff.
  await db.run("UPDATE users SET role = 'staff' WHERE role = 'guest'");

  // Legacy demo accounts (migrated from e-mail logins) -> demo employee codes.
  if (config.seed.demo) {
    const legacy = { DEVELOPER: 'DEV001', ADMIN: 'ADM001', SUPERVISOR: 'SUP001', STAFF: 'EMP001', GUEST: 'EMP002' };
    for (const [from, to] of Object.entries(legacy)) {
      if (await db.get('SELECT id FROM users WHERE employee_id = ?', [from]) && !(await db.get('SELECT id FROM users WHERE employee_id = ?', [to]))) {
        await db.run('UPDATE users SET employee_id = ? WHERE employee_id = ?', [to, from]);
      }
    }
  }

  // Ensure standard company departments exist (seeded once; admins can edit/delete afterwards).
  const hasStd = await db.get("SELECT COUNT(*) AS n FROM departments WHERE name IN ('Continuous Improvement', 'Quality Shopfloor', 'Warehouse Shopfloor')");
  if (Number(hasStd.n) === 0) {
    const dt = iso(0);
    for (const name of STANDARD_DEPARTMENTS) {
      if (!(await db.get('SELECT id FROM departments WHERE name = ?', [name]))) {
        await db.run('INSERT INTO departments (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [crypto.randomUUID(), name, dt, dt]);
      }
    }
  }

  const { n } = await db.get('SELECT COUNT(*) AS n FROM users');
  if (Number(n) > 0) return;

  const t = iso(0);
  const mkUser = async (employeeId, fullName, role, password, departmentId = null) => {
    const id = crypto.randomUUID();
    await db.run(
      `INSERT INTO users (id, employee_id, password_hash, full_name, role, status, department_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      [id, employeeId.toUpperCase(), await bcrypt.hash(password, 10), fullName, role, departmentId, t, t],
    );
    return id;
  };

  if (!config.seed.demo) {
    if (config.seed.developerId && config.seed.developerPassword) {
      await mkUser(config.seed.developerId, 'Developer', 'developer', config.seed.developerPassword);
      console.log(`[seed] created initial developer account: ${config.seed.developerId}`);
    } else {
      console.warn('[seed] no users exist. Set INITIAL_DEVELOPER_ID / INITIAL_DEVELOPER_PASSWORD to create the first account.');
    }
    return;
  }

  // ---- Demo data (local development) ----
  const dept = async (name, description) => {
    const id = crypto.randomUUID();
    await db.run('INSERT INTO departments (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [id, name, description, t, t]);
    return id;
  };
  const area = async (departmentId, name, description = '') => {
    const id = crypto.randomUUID();
    await db.run('INSERT INTO areas (id, department_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [id, departmentId, name, description, t, t]);
    return id;
  };

  const qc = await dept('QC (Quality Control)', 'ควบคุมคุณภาพระหว่างกระบวนการผลิต');
  const qa = await dept('QA (Quality Assurance)', 'รับรองคุณภาพและระบบมาตรฐาน');
  const qcRoast = await area(qc, 'ห้องคั่ว (Roasting)');
  const qcPack = await area(qc, 'สายการผลิตบรรจุ (Packing)');
  const qcWh = await area(qc, 'คลังวัตถุดิบ (Raw Material)');
  const qaLab = await area(qa, 'ห้องปฏิบัติการ (Lab)');
  const qaDoc = await area(qa, 'ห้องเอกสาร/มาตรฐาน');

  const dev = await mkUser(config.seed.developerId, 'ผู้พัฒนาระบบ', 'developer', config.seed.developerPassword);
  const admin = await mkUser('ADM001', 'สมศรี แอดมิน', 'admin', 'Admin@12345');
  const sup = await mkUser('SUP001', 'สมชาย หัวหน้างาน', 'supervisor', 'Super@12345', qc);
  const staff = await mkUser('EMP001', 'สมหญิง พนักงาน', 'staff', 'Staff@12345', qc);
  void dev; void admin;
  for (const a of [qcRoast, qcPack]) await db.run('INSERT INTO user_areas (user_id, area_id) VALUES (?, ?)', [staff, a]);
  for (const a of [qcRoast, qcPack, qcWh]) await db.run('INSERT INTO user_areas (user_id, area_id) VALUES (?, ?)', [sup, a]);

  const samples = [
    { d: 12, title: 'พบเศษโลหะปนในเมล็ดกาแฟหลังเครื่องคั่ว', sev: 'critical', status: 'closed', area: qcRoast, dept: qc, cat: 'สิ่งแปลกปลอม', photos: true, by: staff },
    { d: 9, title: 'ฉลากบนซองติดเอียงเกินเกณฑ์', sev: 'medium', status: 'resolved', area: qcPack, dept: qc, cat: 'บรรจุภัณฑ์', photos: true, by: staff },
    { d: 7, title: 'ถุงวัตถุดิบฉีกขาด พบการรั่วซึม', sev: 'high', status: 'in_progress', area: qcWh, dept: qc, cat: 'วัตถุดิบ', photos: false, by: sup },
    { d: 5, title: 'อุณหภูมิห้องเก็บตัวอย่างสูงกว่าเกณฑ์', sev: 'high', status: 'open', area: qaLab, dept: qa, cat: 'สภาพแวดล้อม', photos: false, by: sup },
    { d: 3, title: 'น้ำหนักบรรจุต่ำกว่า spec (ล็อต B-0412)', sev: 'medium', status: 'open', area: qcPack, dept: qc, cat: 'น้ำหนัก', photos: false, by: staff },
    { d: 1, title: 'เอกสารบันทึก CCP ไม่ครบลายเซ็น', sev: 'low', status: 'open', area: qaDoc, dept: qa, cat: 'เอกสาร', photos: false, by: sup },
  ];

  for (const s of samples) {
    const id = crypto.randomUUID();
    const created = iso(s.d);
    const resolved = ['resolved', 'closed'].includes(s.status) ? iso(s.d - 1, 15) : null;
    const isClosed = s.status === 'closed';
    await db.run(
      `INSERT INTO issues (id, issue_no, title, description, category, severity, status, department_id, area_id, reported_by, assigned_to, found_at, resolved_at, resolution_note, submitted_by, review_action, review_note, reviewed_by, reviewed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, `ISS-${created.slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`, s.title,
        'ข้อมูลตัวอย่างสำหรับทดสอบระบบ', s.cat, s.sev, s.status, s.dept, s.area, s.by, s.status === 'open' ? null : staff,
        created, resolved, resolved ? 'แก้ไขเรียบร้อยแล้ว' : null,
        resolved ? staff : null, isClosed ? 'approved' : null, isClosed ? 'ตรวจสอบความเรียบร้อยแล้ว' : null, isClosed ? admin : null, isClosed ? resolved : null,
        created, resolved || created],
    );
    if (s.photos) {
      for (const [phase, label, color] of [['before', 'BEFORE', '#c2410c'], ['after', 'AFTER', '#15803d']]) {
        const key = `issues/${id}/${phase}/${crypto.randomUUID()}.svg`;
        await storage.put(key, svg(label, color), 'image/svg+xml');
        await db.run(
          `INSERT INTO issue_photos (id, issue_id, phase, blob_key, file_name, content_type, size_bytes, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, 'image/svg+xml', ?, ?, ?)`,
          [crypto.randomUUID(), id, phase, key, `${phase}.svg`, 800, s.by, created],
        );
      }
    }
  }
  console.log('[seed] demo data created (see README for demo accounts)');
}

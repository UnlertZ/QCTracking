export const ROLES = ['staff', 'supervisor', 'admin', 'developer'];

export const ROLE_LABELS = {
  staff: 'พนักงาน',
  supervisor: 'หัวหน้างาน',
  admin: 'แอดมิน',
  developer: 'ผู้พัฒนา',
};

export const RANK = Object.fromEntries(ROLES.map((r, i) => [r, i]));

// permission -> minimum role required (roles are hierarchical)
export const PERMISSIONS = {
  'dashboard.view': { min: 'staff', label: 'ดูแดชบอร์ด' },
  'issue.view': { min: 'staff', label: 'ดูรายการปัญหา / รูป Before-After' },
  'issue.create': { min: 'staff', label: 'บันทึกปัญหา (ในพื้นที่ที่รับผิดชอบ)' },
  'issue.edit': { min: 'staff', label: 'แก้ไขปัญหา / อัปโหลดรูป (ของตนเอง)' },
  'issue.assign': { min: 'supervisor', label: 'มอบหมายผู้รับผิดชอบปัญหา' },
  'issue.close': { min: 'admin', label: 'ตรวจสอบและอนุมัติปิดงาน / ส่งกลับแก้ใหม่' },
  'issue.delete': { min: 'supervisor', label: 'ลบปัญหา (ในแผนกตนเอง)' },
  'user.view': { min: 'supervisor', label: 'ดูรายชื่อผู้ใช้งาน' },
  'user.manage': { min: 'admin', label: 'จัดการผู้ใช้งานและสิทธิ์' },
  'org.manage': { min: 'admin', label: 'เพิ่ม/ลบ แผนกและพื้นที่' },
  'export.issues': { min: 'admin', label: 'ส่งออกข้อมูลปัญหา / รายงานพร้อมรูป (Excel, CSV, PDF)' },
  'export.admin': { min: 'admin', label: 'ส่งออกข้อมูลผู้ใช้งาน / แผนก-พื้นที่ (Excel, CSV)' },
  'system.view': { min: 'developer', label: 'ดูข้อมูลระบบ / การเชื่อมต่อ' },
};

export const permissionsFor = (role) =>
  Object.entries(PERMISSIONS)
    .filter(([, v]) => RANK[role] >= RANK[v.min])
    .map(([k]) => k);

export const hasPerm = (role, perm) => !!PERMISSIONS[perm] && RANK[role] >= RANK[PERMISSIONS[perm].min];
export const isAtLeast = (role, min) => RANK[role] >= RANK[min];

export const ROLE_LABELS = {
  staff: 'พนักงาน',
  supervisor: 'หัวหน้างาน',
  admin: 'แอดมิน',
  developer: 'ผู้พัฒนา',
};
export const ROLES = Object.keys(ROLE_LABELS);
export const ROLE_RANK = Object.fromEntries(ROLES.map((r, i) => [r, i]));

export const STATUS_LABELS = { open: 'เปิดอยู่', in_progress: 'กำลังแก้ไข', resolved: 'รอตรวจสอบ', closed: 'ปิดงาน' };
export const SEVERITY_LABELS = { low: 'ต่ำ', medium: 'ปานกลาง', high: 'สูง', critical: 'วิกฤต' };
export const CATEGORIES = ['วัตถุดิบ', 'สิ่งแปลกปลอม', 'บรรจุภัณฑ์', 'น้ำหนัก', 'สุขลักษณะ (GMP)', 'สภาพแวดล้อม', 'เครื่องจักร', 'เอกสาร', 'อื่น ๆ'];

export const fmtDate = (iso, withTime = true) => {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleString('th-TH', {
    year: 'numeric', month: 'short', day: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
};

// datetime-local <-> ISO helpers
export const toLocalInput = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
export const fromLocalInput = (v) => new Date(v).toISOString();

// Downscale large camera photos before upload (saves bandwidth & storage).
export async function compressImage(file, maxSide = 1920, quality = 0.85) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 300 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

# QC/QA Issue Tracker

เว็บแอปสำหรับแผนก QC/QA — บันทึกปัญหาหน้างานพร้อมรูป **Before / After** แบ่งตาม **แผนก › พื้นที่**
Frontend: React (Vite) · Backend: Node.js (Express) · ช่วงพัฒนาเก็บข้อมูลในเครื่อง และสลับไปใช้ **Azure SQL + Azure Blob Storage** ได้ด้วย environment variable

## หน้าจอ

| หน้า | รายละเอียด |
|---|---|
| Login / Register | เข้าสู่ระบบด้วย **รหัสพนักงาน** + รหัสผ่าน (ไม่ใช้อีเมล · สมัครใหม่ต้องเลือกแผนก ไม่ต้องกรอกเบอร์โทร และ **รอแอดมินอนุมัติ** ก่อนเข้าใช้งาน) |
| Dashboard | KPI, แนวโน้ม, ความรุนแรง, สรุปตามแผนก/พื้นที่, ปัญหาล่าสุด — แยกดูและกรองตาม **ทั้งหมด / รายวัน / รายสัปดาห์ / รายเดือน** |
| งาน | รายการปัญหา (ค้นหา/กรองตามช่วงวัน/สัปดาห์/เดือน แผนก พื้นที่), บันทึกปัญหา, ถ่าย/อัปโหลดรูป Before/After, เปลี่ยนสถานะ, มอบหมายงาน |
| Account manager | ผู้ใช้งาน (เพิ่ม/แก้/ลบ/ระงับ/กำหนดสิทธิ์/พื้นที่), แผนก › พื้นที่ (เพิ่ม/แก้/ลบ), ตารางสิทธิ์, หน้าระบบ (ผู้พัฒนา) |
| Export | ส่งออก **Excel (.xlsx) / CSV** ของรายการปัญหา (ตามตัวกรองและวัน/สัปดาห์/เดือนที่เลือก), ผู้ใช้งาน และแผนก/พื้นที่ + **รายงานพร้อมรูป Before/After** สำหรับพิมพ์/บันทึกเป็น PDF |
| Profile | แก้ข้อมูล, รูปโปรไฟล์, เปลี่ยนรหัสผ่าน, ดูสิทธิ์ของตนเอง |

## สิทธิ์ 4 ระดับ (ลำดับขั้น)

| การดำเนินการ | พนักงาน | หัวหน้างาน | แอดมิน | ผู้พัฒนา |
|---|:-:|:-:|:-:|:-:|
| ดูแดชบอร์ด / ดูปัญหาและรูป | ✔ | ✔ | ✔ | ✔ |
| บันทึกปัญหา + อัปโหลดรูป (พื้นที่ที่ได้รับมอบหมาย / ของตนเอง) | ✔ | ✔ | ✔ | ✔ |
| มอบหมายผู้รับผิดชอบ, ลบปัญหา (แผนกตนเอง) | | ✔ | ✔ | ✔ |
| ดูรายชื่อผู้ใช้ (แผนกตนเอง) | | ✔ | ✔ | ✔ |
| ตรวจสอบและอนุมัติปิดงาน / ส่งกลับแก้ใหม่ | | | ✔ | ✔ |
| ส่งออกข้อมูลปัญหา (Excel/CSV) และรายงานพร้อมรูป (PDF) | | | ✔ | ✔ |
| ส่งออกข้อมูลผู้ใช้ และแผนก/พื้นที่ (Excel/CSV) | | | ✔ | ✔ |
| จัดการผู้ใช้/สิทธิ์, เพิ่ม-ลบ แผนกและพื้นที่ | | | ✔ | ✔ |
| หน้าข้อมูลระบบ, กำหนดสิทธิ์ผู้พัฒนา | | | | ✔ |

กฎสำคัญ: แอดมินกำหนดสิทธิ์ได้ไม่สูงกว่าตนเอง · ผู้ที่ไม่ใช่ผู้พัฒนาจะมองไม่เห็นบัญชีผู้พัฒนา และมอบหมายงานให้ผู้พัฒนาไม่ได้ · ต้องมีรูป After อย่างน้อย 1 รูป และกรอกรายละเอียดการแก้ไขก่อนส่งงาน (สถานะ "รอตรวจสอบ") · เฉพาะแอดมินขึ้นไปที่สามารถตรวจสอบและอนุมัติปิดงาน หรือส่งกลับไปแก้ใหม่พร้อมระบุเหตุผล · สิทธิ์ถูกตรวจที่ backend ทุก request (ไม่ใช่แค่ซ่อนเมนู)
นิยามสิทธิ์อยู่ที่ `backend/src/permissions.js` และขอบเขตพื้นที่ที่ `backend/src/scope.js`

## เริ่มใช้งาน (Local)

ต้องใช้ Node.js ≥ 22.5 (ใช้ `node:sqlite` ในตัว ไม่ต้อง compile)

```powershell
npm install
copy backend\.env.example backend\.env      # แก้ JWT_SECRET ตามต้องการ
npm run dev                                  # API :4000  +  Web :5173
```

เปิด http://localhost:5173 — ครั้งแรกระบบสร้างข้อมูลตัวอย่าง (`SEED_DEMO=true`):

| สิทธิ์ | รหัสพนักงาน | รหัสผ่าน |
|---|---|---|
| ผู้พัฒนา | DEV001 | Dev@12345 |
| แอดมิน | ADM001 | Admin@12345 |
| หัวหน้างาน (QC) | SUP001 | Super@12345 |
| พนักงาน (QC: ห้องคั่ว, บรรจุ) | EMP001 | Staff@12345 |

ข้อมูล local อยู่ที่ `backend/data/` (`qcqa.db` และ `uploads/`) — ลบโฟลเดอร์นี้เพื่อเริ่มใหม่

ทดสอบ API อัตโนมัติ (ต้องรัน server ก่อน): `npm run test:smoke`

## สถาปัตยกรรมที่รองรับการสลับ Local ⇄ Azure

```
routes ──► db (interface: all/get/run/batch/paginate)
              ├─ sqlite.js  (DB_PROVIDER=local)
              └─ mssql.js   (DB_PROVIDER=azure → Azure SQL)
routes ──► storage (interface: put/get/remove/ping)
              ├─ local.js   (STORAGE_PROVIDER=local → backend/data/uploads)
              └─ azure.js   (STORAGE_PROVIDER=azure → Blob container แบบ private)
```

- Schema มี 2 ไฟล์ที่เทียบเท่ากัน: `db/schema.sqlite.sql` และ `db/schema.mssql.sql` — รันอัตโนมัติตอน start (idempotent)
- ID เป็น UUID และเวลาเป็น ISO string ที่สร้างจาก app จึงไม่ติดความต่างของ SQL แต่ละ dialect
- รูปภาพเป็น private; frontend เรียก `/api/files/...` ซึ่งตรวจ login แล้ว stream ให้ (ใช้เหมือนกันทั้ง local และ Azure)

## ย้ายขึ้น Microsoft Azure

1. **Azure SQL Database** — สร้าง SQL server + database (เช่น tier Basic/Serverless) → เปิด Firewall ให้ App Service เข้าถึงได้ (Allow Azure services)
2. **Storage Account** — สร้าง Storage account (container `qcqa-photos` จะถูกสร้างอัตโนมัติแบบ private)
3. **App Service (Linux, Node 22/24)** — Build และ deploy ทั้งโปรเจกต์ (backend เสิร์ฟ frontend ที่ build แล้วให้ ไม่ต้องแยก host และไม่มีปัญหา CORS):
   ```powershell
   npm install
   npm run build          # สร้าง frontend/dist
   # deploy ทั้งโฟลเดอร์ (ไม่รวม node_modules/data) เช่น  az webapp up  หรือ GitHub Actions
   ```
   Startup command: `npm start`
4. ตั้งค่า **Application settings** ของ App Service:

   | Key | ค่า |
   |---|---|
   | `NODE_ENV` | `production` |
   | `JWT_SECRET` | สตริงสุ่มยาว ≥ 32 ตัวอักษร |
   | `DB_PROVIDER` | `azure` |
   | `AZURE_SQL_CONNECTION_STRING` | `Server=tcp:<server>.database.windows.net,1433;Database=<db>;User ID=...;Password=...;Encrypt=true;` |
   | `STORAGE_PROVIDER` | `azure` |
   | `AZURE_STORAGE_CONNECTION_STRING` | จาก Storage account › Access keys (หรือใช้ Managed Identity: ตั้ง `AZURE_STORAGE_ACCOUNT` + มอบ role *Storage Blob Data Contributor*) |
   | `AZURE_STORAGE_CONTAINER` | `qcqa-photos` |
   | `INITIAL_DEVELOPER_ID` / `INITIAL_DEVELOPER_PASSWORD` | บัญชีผู้พัฒนาคนแรก (สร้างเมื่อฐานข้อมูลว่าง) |
   | `SEED_DEMO` | `false` |

5. เข้าเว็บด้วยบัญชีผู้พัฒนา → เปลี่ยนรหัสผ่าน → แท็บ "ระบบ" จะแสดงสถานะการเชื่อมต่อ Azure SQL / Blob
6. ย้ายข้อมูลจาก local (ถ้าต้องการ): ใช้ Azure Data Studio/SSMS import ตารางจาก SQLite และ `az storage blob upload-batch -d qcqa-photos -s backend/data/uploads` (ชื่อ key เหมือนกัน)

ทดสอบกับ Azure จากเครื่อง dev ได้โดยใส่ค่าข้างต้นใน `backend/.env`

## โครงสร้างโปรเจกต์

```
backend/   Express API  (src/routes, src/db, src/storage, src/permissions.js, src/scope.js)
frontend/  React + Vite (src/pages, src/components)
```

-- Azure SQL Database / SQL Server schema (idempotent). Batches are separated by GO.
IF OBJECT_ID(N'dbo.departments', N'U') IS NULL
CREATE TABLE dbo.departments (
  id NVARCHAR(36) NOT NULL PRIMARY KEY,
  name NVARCHAR(200) NOT NULL UNIQUE,
  description NVARCHAR(1000) NULL,
  created_at NVARCHAR(32) NOT NULL,
  updated_at NVARCHAR(32) NOT NULL
);
GO

IF OBJECT_ID(N'dbo.areas', N'U') IS NULL
CREATE TABLE dbo.areas (
  id NVARCHAR(36) NOT NULL PRIMARY KEY,
  department_id NVARCHAR(36) NOT NULL REFERENCES dbo.departments(id),
  name NVARCHAR(200) NOT NULL,
  description NVARCHAR(1000) NULL,
  created_at NVARCHAR(32) NOT NULL,
  updated_at NVARCHAR(32) NOT NULL,
  CONSTRAINT uq_areas_dept_name UNIQUE (department_id, name)
);
GO

IF OBJECT_ID(N'dbo.users', N'U') IS NULL
CREATE TABLE dbo.users (
  id NVARCHAR(36) NOT NULL PRIMARY KEY,
  employee_id NVARCHAR(50) NOT NULL UNIQUE,
  password_hash NVARCHAR(200) NOT NULL,
  full_name NVARCHAR(200) NOT NULL,
  phone NVARCHAR(50) NULL,
  role NVARCHAR(20) NOT NULL DEFAULT 'staff',
  status NVARCHAR(20) NOT NULL DEFAULT 'active',
  department_id NVARCHAR(36) NULL REFERENCES dbo.departments(id),
  avatar_key NVARCHAR(400) NULL,
  created_at NVARCHAR(32) NOT NULL,
  updated_at NVARCHAR(32) NOT NULL,
  last_login_at NVARCHAR(32) NULL
);
GO

-- Migration: users.email -> users.employee_id (employee code replaces e-mail)
IF COL_LENGTH('dbo.users', 'email') IS NOT NULL AND COL_LENGTH('dbo.users', 'employee_id') IS NULL
  EXEC sp_rename 'dbo.users.email', 'employee_id', 'COLUMN';
GO

IF EXISTS (SELECT 1 FROM dbo.users WHERE employee_id LIKE '%@%')
  UPDATE dbo.users SET employee_id = UPPER(LEFT(employee_id, CHARINDEX('@', employee_id) - 1)) WHERE employee_id LIKE '%@%';
GO

IF OBJECT_ID(N'dbo.user_areas', N'U') IS NULL
CREATE TABLE dbo.user_areas (
  user_id NVARCHAR(36) NOT NULL REFERENCES dbo.users(id),
  area_id NVARCHAR(36) NOT NULL REFERENCES dbo.areas(id),
  CONSTRAINT pk_user_areas PRIMARY KEY (user_id, area_id)
);
GO

IF OBJECT_ID(N'dbo.issues', N'U') IS NULL
CREATE TABLE dbo.issues (
  id NVARCHAR(36) NOT NULL PRIMARY KEY,
  issue_no NVARCHAR(40) NOT NULL UNIQUE,
  title NVARCHAR(300) NOT NULL,
  description NVARCHAR(MAX) NULL,
  category NVARCHAR(100) NULL,
  severity NVARCHAR(20) NOT NULL DEFAULT 'medium',
  status NVARCHAR(20) NOT NULL DEFAULT 'open',
  department_id NVARCHAR(36) NOT NULL REFERENCES dbo.departments(id),
  area_id NVARCHAR(36) NOT NULL REFERENCES dbo.areas(id),
  reported_by NVARCHAR(36) NOT NULL REFERENCES dbo.users(id),
  assigned_to NVARCHAR(36) NULL REFERENCES dbo.users(id),
  found_at NVARCHAR(32) NOT NULL,
  resolved_at NVARCHAR(32) NULL,
  resolution_note NVARCHAR(MAX) NULL,
  submitted_by NVARCHAR(36) NULL REFERENCES dbo.users(id),
  review_action NVARCHAR(20) NULL,
  review_note NVARCHAR(MAX) NULL,
  reviewed_by NVARCHAR(36) NULL REFERENCES dbo.users(id),
  reviewed_at NVARCHAR(32) NULL,
  created_at NVARCHAR(32) NOT NULL,
  updated_at NVARCHAR(32) NOT NULL
);
GO

IF COL_LENGTH('dbo.issues', 'submitted_by') IS NULL
  ALTER TABLE dbo.issues ADD submitted_by NVARCHAR(36) NULL REFERENCES dbo.users(id);
GO
IF COL_LENGTH('dbo.issues', 'review_action') IS NULL
  ALTER TABLE dbo.issues ADD review_action NVARCHAR(20) NULL;
GO
IF COL_LENGTH('dbo.issues', 'review_note') IS NULL
  ALTER TABLE dbo.issues ADD review_note NVARCHAR(MAX) NULL;
GO
IF COL_LENGTH('dbo.issues', 'reviewed_by') IS NULL
  ALTER TABLE dbo.issues ADD reviewed_by NVARCHAR(36) NULL REFERENCES dbo.users(id);
GO
IF COL_LENGTH('dbo.issues', 'reviewed_at') IS NULL
  ALTER TABLE dbo.issues ADD reviewed_at NVARCHAR(32) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_issues_status' AND object_id = OBJECT_ID('dbo.issues'))
CREATE INDEX ix_issues_status ON dbo.issues(status);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_issues_area' AND object_id = OBJECT_ID('dbo.issues'))
CREATE INDEX ix_issues_area ON dbo.issues(area_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_issues_dept' AND object_id = OBJECT_ID('dbo.issues'))
CREATE INDEX ix_issues_dept ON dbo.issues(department_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_issues_created' AND object_id = OBJECT_ID('dbo.issues'))
CREATE INDEX ix_issues_created ON dbo.issues(created_at);
GO

IF OBJECT_ID(N'dbo.issue_photos', N'U') IS NULL
CREATE TABLE dbo.issue_photos (
  id NVARCHAR(36) NOT NULL PRIMARY KEY,
  issue_id NVARCHAR(36) NOT NULL REFERENCES dbo.issues(id),
  phase NVARCHAR(10) NOT NULL,
  blob_key NVARCHAR(400) NOT NULL,
  file_name NVARCHAR(260) NULL,
  content_type NVARCHAR(100) NULL,
  size_bytes INT NULL,
  caption NVARCHAR(500) NULL,
  uploaded_by NVARCHAR(36) NOT NULL REFERENCES dbo.users(id),
  created_at NVARCHAR(32) NOT NULL
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_photos_issue' AND object_id = OBJECT_ID('dbo.issue_photos'))
CREATE INDEX ix_photos_issue ON dbo.issue_photos(issue_id);
GO

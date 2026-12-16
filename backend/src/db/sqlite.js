// Local development database (SQLite via Node's built-in node:sqlite).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const norm = (params) => params.map((p) => (p === undefined ? null : p));
const plain = (row) => (row ? { ...row } : undefined);

export async function createSqliteDb({ file }) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  return {
    provider: 'local',
    label: `SQLite (${path.basename(file)})`,
    async all(sql, params = []) {
      return raw.prepare(sql).all(...norm(params)).map(plain);
    },
    async get(sql, params = []) {
      return plain(raw.prepare(sql).get(...norm(params)));
    },
    async run(sql, params = []) {
      const r = raw.prepare(sql).run(...norm(params));
      return { changes: Number(r.changes) };
    },
    // Execute several statements atomically.
    async batch(statements) {
      raw.exec('BEGIN');
      try {
        for (const s of statements) raw.prepare(s.sql).run(...norm(s.params || []));
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    // Dialect helper: append pagination to an ORDER BY query.
    paginate(sql, params, limit, offset) {
      return { sql: `${sql} LIMIT ? OFFSET ?`, params: [...params, limit, offset] };
    },
    isUniqueViolation(e) {
      return /UNIQUE constraint failed/i.test(e?.message || '');
    },
    async migrate() {
      raw.exec(fs.readFileSync(path.join(__dirname, 'schema.sqlite.sql'), 'utf8'));
      // Migration: users.email -> users.employee_id (employee code replaces e-mail)
      const cols = raw.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
      if (cols.includes('email') && !cols.includes('employee_id')) {
        raw.exec('ALTER TABLE users RENAME COLUMN email TO employee_id');
        raw.exec("UPDATE users SET employee_id = UPPER(substr(employee_id, 1, instr(employee_id, '@') - 1)) WHERE employee_id LIKE '%@%'");
      }
      // Migration: admin review / approval workflow columns on issues
      const issueCols = raw.prepare('PRAGMA table_info(issues)').all().map((c) => c.name);
      if (!issueCols.includes('submitted_by')) raw.exec('ALTER TABLE issues ADD COLUMN submitted_by TEXT REFERENCES users(id)');
      if (!issueCols.includes('review_action')) raw.exec('ALTER TABLE issues ADD COLUMN review_action TEXT');
      if (!issueCols.includes('review_note')) raw.exec('ALTER TABLE issues ADD COLUMN review_note TEXT');
      if (!issueCols.includes('reviewed_by')) raw.exec('ALTER TABLE issues ADD COLUMN reviewed_by TEXT REFERENCES users(id)');
      if (!issueCols.includes('reviewed_at')) raw.exec('ALTER TABLE issues ADD COLUMN reviewed_at TEXT');
    },
    async close() {
      raw.close();
    },
  };
}

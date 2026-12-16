// Azure SQL Database / SQL Server adapter (same interface as sqlite.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Convert "?" placeholders to @p0, @p1 ...
function toNamed(sqlText) {
  let i = 0;
  return sqlText.replace(/\?/g, () => `@p${i++}`);
}

export async function createMssqlDb(cfg) {
  const mssql = (await import('mssql')).default;

  let poolConfig;
  if (cfg.connectionString) {
    poolConfig = cfg.connectionString;
  } else {
    if (!cfg.server || !cfg.database) {
      throw new Error('Azure SQL: set AZURE_SQL_CONNECTION_STRING or AZURE_SQL_SERVER + AZURE_SQL_DATABASE (+ USER/PASSWORD)');
    }
    poolConfig = {
      server: cfg.server,
      database: cfg.database,
      user: cfg.user,
      password: cfg.password,
      options: { encrypt: cfg.encrypt, trustServerCertificate: false },
      pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    };
  }
  const pool = await new mssql.ConnectionPool(poolConfig).connect();

  const bind = (req, params) => {
    params.forEach((p, i) => req.input(`p${i}`, p === undefined ? null : p));
    return req;
  };

  return {
    provider: 'azure',
    label: 'Azure SQL Database',
    async all(sql, params = []) {
      const r = await bind(pool.request(), params).query(toNamed(sql));
      return r.recordset || [];
    },
    async get(sql, params = []) {
      const r = await bind(pool.request(), params).query(toNamed(sql));
      return r.recordset?.[0];
    },
    async run(sql, params = []) {
      const r = await bind(pool.request(), params).query(toNamed(sql));
      return { changes: r.rowsAffected?.reduce((a, b) => a + b, 0) || 0 };
    },
    async batch(statements) {
      const tx = new mssql.Transaction(pool);
      await tx.begin();
      try {
        for (const s of statements) {
          await bind(new mssql.Request(tx), s.params || []).query(toNamed(s.sql));
        }
        await tx.commit();
      } catch (e) {
        try { await tx.rollback(); } catch { /* ignore */ }
        throw e;
      }
    },
    paginate(sql, params, limit, offset) {
      return { sql: `${sql} OFFSET ? ROWS FETCH NEXT ? ROWS ONLY`, params: [...params, offset, limit] };
    },
    isUniqueViolation(e) {
      return e?.number === 2627 || e?.number === 2601;
    },
    async migrate() {
      const script = fs.readFileSync(path.join(__dirname, 'schema.mssql.sql'), 'utf8');
      const batches = script.split(/^\s*GO\s*$/im).map((s) => s.trim()).filter(Boolean);
      for (const b of batches) await pool.request().batch(b);
    },
    async close() {
      await pool.close();
    },
  };
}

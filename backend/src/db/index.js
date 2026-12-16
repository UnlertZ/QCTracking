import { config } from '../config.js';
import { createSqliteDb } from './sqlite.js';
import { createMssqlDb } from './mssql.js';

// The rest of the app only uses this object. Switch provider via DB_PROVIDER.
export let db;

export async function initDb() {
  db = config.dbProvider === 'azure'
    ? await createMssqlDb(config.azureSql)
    : await createSqliteDb({ file: config.local.sqliteFile });
  await db.migrate();
  return db;
}

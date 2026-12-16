import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(backendRoot, '.env'), quiet: true });
const isProd = process.env.NODE_ENV === 'production';

function bool(v, def = false) {
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
}

export const config = {
  isProd,
  port: Number(process.env.PORT || 4000),
  backendRoot,
  jwtSecret: process.env.JWT_SECRET || (isProd ? '' : 'dev-only-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  cookieName: 'qcqa_token',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 10),

  // ---- Provider switch: 'local' (dev) | 'azure' (Azure SQL / Azure Blob) ----
  dbProvider: (process.env.DB_PROVIDER || 'local').toLowerCase(),
  storageProvider: (process.env.STORAGE_PROVIDER || 'local').toLowerCase(),

  local: {
    sqliteFile: path.resolve(backendRoot, process.env.LOCAL_SQLITE_FILE || 'data/qcqa.db'),
    uploadDir: path.resolve(backendRoot, process.env.LOCAL_UPLOAD_DIR || 'data/uploads'),
  },

  azureSql: {
    connectionString: process.env.AZURE_SQL_CONNECTION_STRING || '',
    server: process.env.AZURE_SQL_SERVER || '',
    database: process.env.AZURE_SQL_DATABASE || '',
    user: process.env.AZURE_SQL_USER || '',
    password: process.env.AZURE_SQL_PASSWORD || '',
    encrypt: bool(process.env.AZURE_SQL_ENCRYPT, true),
  },

  azureBlob: {
    connectionString: process.env.AZURE_STORAGE_CONNECTION_STRING || '',
    accountName: process.env.AZURE_STORAGE_ACCOUNT || '',
    container: process.env.AZURE_STORAGE_CONTAINER || 'qcqa-photos',
  },

  seed: {
    demo: bool(process.env.SEED_DEMO, !isProd),
    developerId: process.env.INITIAL_DEVELOPER_ID || (isProd ? '' : 'DEV001'),
    developerPassword: process.env.INITIAL_DEVELOPER_PASSWORD || (isProd ? '' : 'Dev@12345'),
  },
};

export function assertConfig() {
  if (!config.jwtSecret || config.jwtSecret.length < 16) {
    throw new Error('JWT_SECRET must be set (>= 16 chars) in production');
  }
  if (!['local', 'azure'].includes(config.dbProvider)) throw new Error(`Invalid DB_PROVIDER: ${config.dbProvider}`);
  if (!['local', 'azure'].includes(config.storageProvider)) throw new Error(`Invalid STORAGE_PROVIDER: ${config.storageProvider}`);
}

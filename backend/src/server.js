import { config, assertConfig } from './config.js';
import { initDb } from './db/index.js';
import { initStorage } from './storage/index.js';
import { seed } from './seed.js';
import { createApp } from './app.js';

assertConfig();
const db = await initDb();
const storage = await initStorage();
await seed();

const app = createApp();
app.listen(config.port, () => {
  console.log(`QC/QA API listening on http://localhost:${config.port}`);
  console.log(`  database : ${db.label}`);
  console.log(`  storage  : ${storage.label}`);
});

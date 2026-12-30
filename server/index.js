import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApp } from './app.js';

const dir = process.env.QA_DATA || fileURLToPath(new URL('../data', import.meta.url));
mkdirSync(dir, { recursive: true, mode: 0o700 });
// Only this computer can connect unless QA_HOST is set, e.g. QA_HOST=0.0.0.0 for the office network.
const host = process.env.QA_HOST || '127.0.0.1', port = Number(process.env.PORT) || 3000;
createApp(openDb(join(dir, 'quick-accounts.db'))).listen(port, host, (err) => {
  if (err) throw err;
  console.log(`Quick Accounts is running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
});

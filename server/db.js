import { DatabaseSync } from 'node:sqlite';

export function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('preparer','approver','admin')), password TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS departments (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS doctors (id INTEGER PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, tin TEXT NOT NULL DEFAULT '',
      rate_bp INTEGER, account_no TEXT NOT NULL DEFAULT '', account_name TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS batches (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','generated','returned','approved')),
      pay_date TEXT NOT NULL DEFAULT '', return_reason TEXT NOT NULL DEFAULT '', layout TEXT,
      revision INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS apvs (id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
      department_id INTEGER NOT NULL REFERENCES departments(id), doctor_id INTEGER NOT NULL REFERENCES doctors(id),
      apv_no TEXT NOT NULL COLLATE NOCASE, apv_date TEXT NOT NULL, particulars TEXT NOT NULL,
      gross INTEGER NOT NULL CHECK (gross > 0), deductions INTEGER NOT NULL CHECK (deductions >= 0),
      UNIQUE (apv_no, doctor_id));
    CREATE TABLE IF NOT EXISTS payments (batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE CASCADE, doctor_id INTEGER NOT NULL REFERENCES doctors(id),
      doctor TEXT NOT NULL, tin TEXT NOT NULL, account_no TEXT NOT NULL, account_name TEXT NOT NULL, rate_bp INTEGER NOT NULL,
      gross INTEGER NOT NULL, tax INTEGER NOT NULL, deductions INTEGER NOT NULL, net INTEGER NOT NULL, PRIMARY KEY (batch_id, doctor_id));
    CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id),
      batch_id INTEGER, doctor_id INTEGER, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
    CREATE INDEX IF NOT EXISTS apvs_batch ON apvs(batch_id);
    CREATE INDEX IF NOT EXISTS events_batch ON events(batch_id);
  `);
  return db;
}

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

<?php
declare(strict_types=1);

function db(): PDO
{
    static $db = null;
    if ($db) return $db;
    if (!in_array('sqlite', PDO::getAvailableDrivers(), true)) throw new UserError('PHP’s SQLite extension is off. Turn on extension=pdo_sqlite in php.ini and restart the web server.', 500);
    $dir = getenv('QA_DATA') ?: dirname(__DIR__) . '/data';
    if (!is_dir($dir)) mkdir($dir, 0700, true);
    if (!is_writable($dir)) throw new UserError('The data folder can’t be written to. Give the web server permission to write there.', 500);
    $db = new PDO("sqlite:$dir/quick-accounts.sqlite", null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_TIMEOUT => 5,
    ]);
    $db->exec('PRAGMA foreign_keys = ON');
    if (!$db->query("SELECT 1 FROM sqlite_master WHERE name='events'")->fetch()) $db->exec("
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('preparer','approver','admin')), password TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS attempts (username TEXT PRIMARY KEY COLLATE NOCASE, count INTEGER NOT NULL, until INTEGER NOT NULL);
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
        CREATE INDEX IF NOT EXISTS apvs_batch ON apvs(batch_id);
        CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id),
          batch_id INTEGER, doctor_id INTEGER, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
        CREATE INDEX IF NOT EXISTS events_batch ON events(batch_id);
    ");
    if ((int) $db->query('PRAGMA user_version')->fetchColumn() < 1) $db->exec("
        BEGIN IMMEDIATE;
        ALTER TABLE doctors ADD COLUMN bank TEXT NOT NULL DEFAULT '';
        ALTER TABLE payments ADD COLUMN bank TEXT NOT NULL DEFAULT '';
        ALTER TABLE apvs ADD COLUMN taxed INTEGER NOT NULL DEFAULT 0;
        PRAGMA user_version = 1;
        COMMIT;
    ");
    if ((int) $db->query('PRAGMA user_version')->fetchColumn() < 2) $db->exec("
        BEGIN IMMEDIATE;
        CREATE TABLE bank_results (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, batch_id INTEGER NOT NULL REFERENCES batches(id), doctor_id INTEGER NOT NULL REFERENCES doctors(id),
          amount INTEGER NOT NULL, account_no TEXT NOT NULL, date TEXT NOT NULL, status TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('paid','pending','failed')));
        ALTER TABLE apvs ADD COLUMN result_id INTEGER REFERENCES bank_results(id);
        PRAGMA user_version = 2;
        COMMIT;
    ");
    return $db;
}

function q(string $sql, mixed ...$args): PDOStatement
{
    $s = db()->prepare($sql);
    $s->execute($args);
    return $s;
}
function row(string $sql, mixed ...$args): ?array { return q($sql, ...$args)->fetch() ?: null; }
function rows(string $sql, mixed ...$args): array { return q($sql, ...$args)->fetchAll(); }

/** All-or-nothing; takes the write lock first so checks and changes can't interleave. */
function transaction(callable $fn): mixed
{
    db()->exec('BEGIN IMMEDIATE');
    try { $r = $fn(); db()->exec('COMMIT'); return $r; } catch (Throwable $e) { db()->exec('ROLLBACK'); throw $e; }
}

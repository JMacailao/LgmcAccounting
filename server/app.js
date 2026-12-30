import express from 'express';
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { transaction } from './db.js';
import { compute, toBasisPoints, toCentavos } from './money.js';
import { APV_FIELDS, DOCTOR_FIELDS, UserError, matchColumns, nameKey, parseApvs, readRows, toDate } from './sheet.js';
import { BANK_FIELDS, DEFAULT_LAYOUT, buildBankFile } from './bankfile.js';

const scrypt = promisify(scryptCb);
const sha = (s) => createHash('sha256').update(s).digest('hex');
const now = () => new Date().toISOString();
const SESSION_MS = 12 * 3600e3;
const OPEN = ['draft', 'returned'];

async function hashPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 10 || pw.length > 200) throw new UserError('Use a password of at least 10 characters.');
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
async function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await scrypt(String(pw).slice(0, 200), Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'));
}
const text = (v, label, { max = 120, required = false } = {}) => {
  const s = String(v ?? '').trim();
  if (required && !s) throw new UserError(`${label} is required.`);
  if (s.length > max) throw new UserError(`${label} is too long.`);
  return s;
};

export function createApp(db) {
  const app = express();
  const get = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  const log = (user, action, { batch = null, doctor = null, detail = '' } = {}) =>
    run('INSERT INTO events (at,user_id,batch_id,doctor_id,action,detail) VALUES (?,?,?,?,?,?)', now(), user.id, batch, doctor, action, detail);
  const layout = () => JSON.parse(get("SELECT value FROM settings WHERE key='layout'")?.value ?? JSON.stringify(DEFAULT_LAYOUT));

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    });
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
  app.use('/api', express.json({ limit: '200kb' }));

  // ---- sign in ----
  const startSession = (res, user) => {
    const token = randomBytes(32).toString('hex');
    run('DELETE FROM sessions WHERE expires < ?', Date.now());
    run('INSERT INTO sessions VALUES (?,?,?)', sha(token), user.id, Date.now() + SESSION_MS);
    res.cookie('qa_session', token, { httpOnly: true, sameSite: 'strict', secure: process.env.QA_HTTPS === '1', maxAge: SESSION_MS });
  };
  const tokenOf = (req) => /(?:^|;\s*)qa_session=([0-9a-f]{64})/.exec(req.headers.cookie ?? '')?.[1];
  const needsSetup = () => !get('SELECT 1 FROM users LIMIT 1');
  const attempts = new Map();

  app.get('/api/session', (req, res) => {
    const t = tokenOf(req);
    const user = t && get('SELECT u.id,u.name,u.username,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1', sha(t), Date.now());
    res.json({ user: user || null, setup: needsSetup() });
  });
  app.post('/api/setup', async (req, res) => {
    const name = text(req.body?.name, 'Name', { required: true }), username = text(req.body?.username, 'Username', { required: true, max: 40 });
    const password = await hashPassword(req.body?.password);
    transaction(db, () => {
      if (!needsSetup()) throw new UserError('Quick Accounts is already set up. Sign in instead.', 409);
      run("INSERT INTO users (username,name,role,password) VALUES (?,?,'admin',?)", username, name, password);
    });
    startSession(res, get('SELECT * FROM users WHERE username=?', username));
    res.json({});
  });
  const dummy = hashPassword(randomBytes(16).toString('hex'));
  app.post('/api/login', async (req, res) => {
    const username = text(req.body?.username, 'Username', { max: 40 }), key = username.toLowerCase();
    const a = attempts.get(key);
    if (a && a.count >= 5 && a.until > Date.now()) throw new UserError('Too many attempts. Wait 5 minutes, then try again.', 429);
    if (attempts.size > 1000) attempts.clear();
    attempts.set(key, { count: (a?.until > Date.now() ? a.count : 0) + 1, until: Date.now() + 300e3 });
    const user = get('SELECT * FROM users WHERE username=? AND active=1', username);
    const ok = await checkPassword(req.body?.password ?? '', user?.password ?? await dummy);
    if (!user || !ok) throw new UserError('The username or password is incorrect.', 401);
    attempts.delete(key);
    startSession(res, user);
    res.json({});
  });
  app.post('/api/logout', (req, res) => {
    const t = tokenOf(req);
    if (t) run('DELETE FROM sessions WHERE token=?', sha(t));
    res.clearCookie('qa_session').json({});
  });

  app.use('/api', (req, res, next) => {
    const t = tokenOf(req);
    req.user = t && get('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1', sha(t), Date.now());
    if (!req.user) throw new UserError('Your session has ended. Sign in again.', 401);
    next();
  });
  const allow = (...roles) => (req, res, next) => {
    if (!roles.includes(req.user.role)) throw new UserError('Your account can’t do this. Ask an administrator.', 403);
    next();
  };
  const preparer = allow('preparer', 'admin'), approver = allow('approver', 'admin'), admin = allow('admin');

  // ---- batches ----
  const batchOf = (req, statuses) => {
    const b = get('SELECT * FROM batches WHERE id=?', Number(req.params.id) || 0);
    if (!b) throw new UserError('This batch no longer exists.', 404);
    if (statuses && !statuses.includes(b.status)) throw new UserError(`This batch is ${b.status === 'generated' ? 'waiting for approval' : b.status}, so it can’t be changed this way.`, 409);
    return b;
  };
  const touch = (id) => run('UPDATE batches SET revision=revision+1 WHERE id=?', id);
  const contributed = (batch, user) => !!get(`SELECT 1 FROM events WHERE user_id=? AND (
      (batch_id=? AND action IN ('created','imported','edited','generated'))
      OR (at>=? AND doctor_id IN (SELECT doctor_id FROM apvs WHERE batch_id=?)))`, user.id, batch.id, batch.created_at, batch.id);

  function details(batch, user) {
    const apvs = all(`SELECT a.*, d.name department, dr.name doctor, dr.rate_bp FROM apvs a JOIN departments d ON d.id=a.department_id
      JOIN doctors dr ON dr.id=a.doctor_id WHERE batch_id=? ORDER BY d.name, a.apv_no, dr.name`, batch.id);
    const frozen = !OPEN.includes(batch.status);
    const saved = new Map(all('SELECT * FROM payments WHERE batch_id=?', batch.id).map((p) => [p.doctor_id, p]));
    const live = new Map(all('SELECT * FROM doctors WHERE id IN (SELECT doctor_id FROM apvs WHERE batch_id=?)', batch.id).map((d) => [d.id, d]));
    const pay = new Map();
    for (const a of apvs) {
      if (frozen) { a.rate_bp = saved.get(a.doctor_id).rate_bp; a.doctor = saved.get(a.doctor_id).doctor; }
      const c = a.rate_bp == null ? { tax: null, net: null } : compute(a.gross, a.rate_bp, a.deductions);
      Object.assign(a, c);
      if (frozen) continue;
      const d = live.get(a.doctor_id);
      const p = pay.get(d.id) ?? { doctor_id: d.id, doctor: d.name, tin: d.tin, account_no: d.account_no, account_name: d.account_name || d.name, rate_bp: d.rate_bp, gross: 0, tax: 0, deductions: 0, net: 0 };
      p.gross += a.gross; p.deductions += a.deductions;
      if (c.tax == null) p.tax = p.net = null; else { p.tax += c.tax; p.net += c.net; }
      pay.set(d.id, p);
    }
    const payments = (frozen ? [...saved.values()] : [...pay.values()]).sort((a, b) => a.doctor.localeCompare(b.doctor));
    const problems = [];
    if (!frozen) for (const p of payments) {
      if (p.rate_bp == null) problems.push({ doctor_id: p.doctor_id, doctor: p.doctor, problem: 'No tax rate' });
      if (!p.account_no) problems.push({ doctor_id: p.doctor_id, doctor: p.doctor, problem: 'No bank account number' });
      if (p.net != null && p.net <= 0) problems.push({ doctor_id: p.doctor_id, doctor: p.doctor, problem: 'Nothing left to pay after deductions' });
    }
    const totals = { gross: 0, tax: 0, deductions: 0, net: 0 };
    for (const p of payments) for (const k of Object.keys(totals)) totals[k] = totals[k] == null || p[k] == null ? null : totals[k] + p[k]; // unknown, not understated
    const events = all('SELECT e.at,e.action,e.detail,u.name user FROM events e JOIN users u ON u.id=e.user_id WHERE batch_id=? ORDER BY e.id DESC', batch.id);
    return { ...batch, layout: batch.layout ? JSON.parse(batch.layout) : layout(), apvs, payments, problems, totals, events,
      can_approve: batch.status === 'generated' && user.role !== 'preparer' && !contributed(batch, user), contributed: contributed(batch, user) };
  }

  app.get('/api/batches', (req, res) => {
    res.json(all('SELECT * FROM batches ORDER BY id DESC LIMIT 200').map((b) => {
      const d = details(b, req.user);
      return { id: b.id, code: b.code, status: b.status, pay_date: b.pay_date, created_at: b.created_at, return_reason: b.return_reason, apvs: d.apvs.length,
        doctors: d.payments.length, departments: [...new Set(d.apvs.map((a) => a.department))], totals: d.totals, problems: d.problems.length };
    }));
  });
  app.get('/api/batches/:id', (req, res) => res.json(details(batchOf(req), req.user)));
  app.delete('/api/batches/:id', preparer, (req, res) => {
    transaction(db, () => { const b = batchOf(req, OPEN); run('DELETE FROM batches WHERE id=?', b.id); log(req.user, 'deleted', { batch: b.id, detail: b.code }); });
    res.json({});
  });
  app.patch('/api/apvs/:apv', preparer, (req, res) => {
    const deductions = req.body?.deductions === '' ? 0 : toCentavos(req.body?.deductions);
    if (deductions === null) throw new UserError('Enter deductions as an amount, such as 1,500.00.');
    transaction(db, () => {
      const a = get('SELECT * FROM apvs WHERE id=?', Number(req.params.apv) || 0);
      if (!a) throw new UserError('This APV is no longer in the batch.', 404);
      batchOf({ params: { id: a.batch_id } }, OPEN);
      run('UPDATE apvs SET deductions=? WHERE id=?', deductions, a.id);
      log(req.user, 'edited', { batch: a.batch_id, detail: `APV ${a.apv_no}: deductions ${(a.deductions / 100).toFixed(2)} to ${(deductions / 100).toFixed(2)}` });
      touch(a.batch_id);
    });
    res.json({});
  });
  app.delete('/api/apvs/:apv', preparer, (req, res) => {
    transaction(db, () => {
      const a = get('SELECT * FROM apvs WHERE id=?', Number(req.params.apv) || 0);
      if (!a) throw new UserError('This APV is no longer in the batch.', 404);
      batchOf({ params: { id: a.batch_id } }, OPEN);
      run('DELETE FROM apvs WHERE id=?', a.id);
      log(req.user, 'edited', { batch: a.batch_id, detail: `Removed APV ${a.apv_no}` });
      touch(a.batch_id);
    });
    res.json({});
  });
  app.post('/api/batches/:id/generate', preparer, (req, res) => {
    const pay_date = toDate(req.body?.pay_date);
    if (!pay_date) throw new UserError('Choose a payment date.');
    transaction(db, () => {
      const b = batchOf(req, OPEN);
      if (req.body.revision !== b.revision) throw new UserError('This batch changed while you were viewing it. Check the updated amounts, then try again.', 409);
      const d = details(b, req.user);
      if (!d.payments.length) throw new UserError('Import at least one APV first.');
      if (d.problems.length) throw new UserError(`${d.problems[0].doctor}: ${d.problems[0].problem.toLowerCase()}. Fix every problem before generating.`);
      run('DELETE FROM payments WHERE batch_id=?', b.id);
      for (const p of d.payments) run('INSERT INTO payments VALUES (?,?,?,?,?,?,?,?,?,?,?)', b.id, p.doctor_id, p.doctor, p.tin, p.account_no, p.account_name, p.rate_bp, p.gross, p.tax, p.deductions, p.net);
      run("UPDATE batches SET status='generated', pay_date=?, layout=?, return_reason='' WHERE id=?", pay_date, JSON.stringify(layout()), b.id);
      touch(b.id);
      log(req.user, 'generated', { batch: b.id, detail: `Net ${(d.totals.net / 100).toFixed(2)}` });
    });
    res.json({});
  });
  app.post('/api/batches/:id/reopen', preparer, (req, res) => {
    transaction(db, () => { const b = batchOf(req, ['generated']); run("UPDATE batches SET status='draft' WHERE id=?", b.id); touch(b.id); log(req.user, 'reopened', { batch: b.id }); });
    res.json({});
  });
  app.post('/api/batches/:id/:decision', approver, (req, res, next) => {
    const { decision } = req.params;
    if (!['approve', 'return'].includes(decision)) return next();
    transaction(db, () => {
      const b = batchOf(req, ['generated']);
      if (req.body?.revision !== b.revision) throw new UserError('This batch changed while you were viewing it. Review it again.', 409);
      if (decision === 'return') {
        const reason = text(req.body.reason, 'A reason', { required: true, max: 500 });
        run("UPDATE batches SET status='returned', return_reason=? WHERE id=?", reason, b.id);
        log(req.user, 'returned', { batch: b.id, detail: reason });
      } else {
        if (contributed(b, req.user)) throw new UserError('You helped prepare this batch, so someone else needs to approve it.', 403);
        run("UPDATE batches SET status='approved' WHERE id=?", b.id);
        log(req.user, 'approved', { batch: b.id });
      }
      touch(b.id);
    });
    res.json({});
  });
  app.get('/api/batches/:id/file', async (req, res) => {
    const b = batchOf(req, ['generated', 'approved']);
    const buf = await buildBankFile(b, all('SELECT * FROM payments WHERE batch_id=? ORDER BY doctor', b.id), JSON.parse(b.layout));
    log(req.user, 'downloaded', { batch: b.id, detail: b.status === 'approved' ? 'Approved file' : 'Unapproved copy' });
    res.attachment(`${b.status === 'approved' ? '' : 'NOT-APPROVED_'}SB_${b.code}.xlsx`)
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(buf);
  });

  // ---- import ----
  const rawFile = express.raw({ type: 'application/octet-stream', limit: '10mb' });
  const readUpload = (req) => readRows(Buffer.isBuffer(req.body) ? req.body : null, String(req.query.filename ?? ''));
  function review(rows, columns) {
    const match = matchColumns(rows, APV_FIELDS, columns);
    const items = match.missing.length ? [] : parseApvs(rows, match);
    const doctors = new Map(all('SELECT * FROM doctors').map((d) => [d.name_key, d]));
    const existing = db.prepare('SELECT b.code FROM apvs a JOIN batches b ON b.id=a.batch_id WHERE a.apv_no=? AND a.doctor_id=?');
    const seen = new Map();
    for (const it of items) {
      const d = doctors.get(nameKey(it.doctor));
      if (it.doctor && !d) { it.problems.push('Doctor isn’t in the list'); it.unknown = true; }
      if (d && it.apv_no) {
        it.doctor_id = d.id; it.doctor = d.name;
        const key = `${it.apv_no.toLowerCase()}|${d.id}`, prior = existing.get(it.apv_no, d.id);
        if (prior) it.problems.push(`Already in ${prior.code}`);
        else if (seen.has(key)) it.problems.push(`Same APV as row ${seen.get(key)}`);
        else seen.set(key, it.row);
      }
    }
    return { ...match, fields: Object.entries(APV_FIELDS).map(([key, f]) => ({ key, label: f.label, required: !!f.required })), items };
  }
  const columnsOf = (req) => {
    try { const c = JSON.parse(req.query.columns || '{}'); return c && typeof c === 'object' ? c : {}; } catch { throw new UserError('The column choices couldn’t be read.'); }
  };
  app.post('/api/import/preview', preparer, rawFile, async (req, res) => res.json(review(await readUpload(req), columnsOf(req))));
  app.post('/api/import', preparer, rawFile, async (req, res) => {
    const department = text(req.query.department, 'Department', { required: true, max: 80 });
    const filename = text(req.query.filename, 'File name', { max: 250 });
    const rows = await readUpload(req);
    const result = transaction(db, () => {
      const r = review(rows, columnsOf(req));
      const ready = r.items.filter((i) => !i.problems.length);
      if (!ready.length) throw new UserError('No rows are ready to import.');
      if (String(ready.length) !== req.query.expected) throw new UserError('Some rows changed since you reviewed them. Review the file again.', 409);
      run('INSERT OR IGNORE INTO departments (name) VALUES (?)', department);
      const dept = get('SELECT id FROM departments WHERE name=?', department).id;
      let batch;
      if (req.query.batch) batch = batchOf({ params: { id: req.query.batch } }, OPEN);
      else {
        const { lastInsertRowid } = run('INSERT INTO batches (code,created_at) VALUES (?,?)', randomBytes(8).toString('hex'), now());
        run('UPDATE batches SET code=? WHERE id=?', `PF-${new Date().getFullYear()}-${String(lastInsertRowid).padStart(4, '0')}`, lastInsertRowid);
        batch = get('SELECT * FROM batches WHERE id=?', lastInsertRowid);
        log(req.user, 'created', { batch: batch.id });
      }
      for (const i of ready) run('INSERT INTO apvs (batch_id,department_id,doctor_id,apv_no,apv_date,particulars,gross,deductions) VALUES (?,?,?,?,?,?,?,?)',
        batch.id, dept, i.doctor_id, i.apv_no, i.apv_date, i.particulars, i.gross, i.deductions);
      log(req.user, 'imported', { batch: batch.id, detail: `${ready.length} from ${department} (${filename})` });
      touch(batch.id);
      return { batch: batch.id, imported: ready.length };
    });
    res.json(result);
  });
  app.get('/api/departments', (req, res) => res.json(all('SELECT name FROM departments ORDER BY name').map((d) => d.name)));

  // ---- doctors ----
  const doctorInput = (b) => {
    const name = text(b?.name, 'Name', { required: true });
    const key = nameKey(name);
    if (!key) throw new UserError('Enter the doctor’s name.');
    const rate = String(b.rate ?? '').trim();
    const rate_bp = rate === '' ? null : toBasisPoints(rate);
    if (rate !== '' && rate_bp === null) throw new UserError('Enter the tax rate as a percentage, such as 10.');
    const account_no = String(b.account_no ?? '').replace(/[\s-]/g, '');
    if (!/^\d{0,30}$/.test(account_no)) throw new UserError('The account number can only contain digits.');
    return { name, key, rate_bp, account_no, tin: text(b.tin, 'TIN', { max: 30 }), account_name: text(b.account_name, 'Account name') };
  };
  const taken = (d, id = 0) => { if (get('SELECT 1 FROM doctors WHERE name_key=? AND id<>?', d.key, id)) throw new UserError(`${d.name} is already in the list.`, 409); };
  const addDoctor = (d, user) => {
    const { lastInsertRowid: id } = run('INSERT INTO doctors (name,name_key,tin,rate_bp,account_no,account_name) VALUES (?,?,?,?,?,?)', d.name, d.key, d.tin, d.rate_bp, d.account_no, d.account_name);
    log(user, 'doctor added', { doctor: id, detail: d.name });
  };
  app.get('/api/doctors', (req, res) => res.json(all('SELECT id,name,tin,rate_bp,account_no,account_name FROM doctors ORDER BY name COLLATE NOCASE')));
  app.post('/api/doctors', preparer, (req, res) => { const d = doctorInput(req.body); transaction(db, () => { taken(d); addDoctor(d, req.user); }); res.json({}); });
  app.put('/api/doctors/:id', preparer, (req, res) => {
    const d = doctorInput(req.body), id = Number(req.params.id) || 0;
    transaction(db, () => {
      const old = get('SELECT * FROM doctors WHERE id=?', id);
      if (!old) throw new UserError('This doctor no longer exists.', 404);
      taken(d, id);
      run('UPDATE doctors SET name=?,name_key=?,tin=?,rate_bp=?,account_no=?,account_name=? WHERE id=?', d.name, d.key, d.tin, d.rate_bp, d.account_no, d.account_name, id);
      const changed = ['name', 'tin', 'rate_bp', 'account_no', 'account_name'].filter((k) => old[k] !== d[k]);
      if (!changed.length) return;
      log(req.user, 'doctor changed', { doctor: id, detail: changed.map((k) => `${k}: ${old[k] ?? ''} to ${d[k] ?? ''}`).join('; ') });
      for (const b of all("SELECT DISTINCT b.id FROM batches b JOIN apvs a ON a.batch_id=b.id WHERE a.doctor_id=? AND b.status IN ('draft','returned')", id)) touch(b.id);
    });
    res.json({});
  });
  app.post('/api/doctors/import', preparer, rawFile, async (req, res) => {
    const rows = await readUpload(req), m = matchColumns(rows, DOCTOR_FIELDS);
    if (m.missing.length) throw new UserError('No Doctor column was found. Use the headings Doctor, TIN, Tax Rate, Account Number and Account Name.');
    const result = { added: 0, existing: 0, problems: [] };
    transaction(db, () => {
      for (let i = m.headerRow + 1; i < rows.length; i++) {
        const v = Object.fromEntries(Object.entries(m.map).map(([k, c]) => [k, rows[i][c] ?? '']));
        if (!v.name) continue;
        try {
          if (typeof v.account_no === 'number' && v.account_no > 999999999999999) throw new UserError('Format the account number column as Text; Excel has rounded it.');
          if (typeof v.rate === 'number' && v.rate > 0 && v.rate < 1) throw new UserError('Write the tax rate as a percentage, such as 10, not 0.10.');
          const d = doctorInput(v);
          if (get('SELECT 1 FROM doctors WHERE name_key=?', d.key)) result.existing++; else { addDoctor(d, req.user); result.added++; }
        } catch (e) { if (!(e instanceof UserError)) throw e; result.problems.push(`Row ${i + 1}: ${e.message}`); }
      }
    });
    res.json(result);
  });

  // ---- settings ----
  app.get('/api/settings', (req, res) => res.json({ layout: layout(), fields: BANK_FIELDS }));
  app.put('/api/settings/layout', admin, (req, res) => {
    const b = req.body ?? {};
    const sheet = text(b.sheet, 'Sheet name', { required: true, max: 31 });
    if (/[\\/*?:[\]]|^'|'$/.test(sheet)) throw new UserError('The sheet name contains a character Excel doesn’t allow.');
    if (!Array.isArray(b.columns) || !b.columns.length || b.columns.length > 30) throw new UserError('Add between 1 and 30 columns.');
    const columns = b.columns.map((c) => {
      if (!Object.hasOwn(BANK_FIELDS, c?.field)) throw new UserError('Choose what each column contains.');
      return { heading: text(c.heading, 'Heading', { max: 80 }), field: c.field };
    });
    for (const f of ['account_no', 'amount']) if (!columns.some((c) => c.field === f)) throw new UserError(`The file needs a column for ${BANK_FIELDS[f].toLowerCase()}.`);
    run("INSERT INTO settings VALUES ('layout',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify({ sheet, headings: !!b.headings, columns }));
    log(req.user, 'bank layout changed');
    res.json({});
  });
  app.get('/api/users', admin, (req, res) => res.json(all('SELECT id,username,name,role,active FROM users ORDER BY name')));
  app.post('/api/users', admin, async (req, res) => {
    const name = text(req.body?.name, 'Name', { required: true }), username = text(req.body.username, 'Username', { required: true, max: 40 }), role = req.body.role;
    if (!['preparer', 'approver', 'admin'].includes(role)) throw new UserError('Choose a role.');
    const password = await hashPassword(req.body.password);
    if (get('SELECT 1 FROM users WHERE username=?', username)) throw new UserError('That username is taken.', 409);
    run('INSERT INTO users (username,name,role,password) VALUES (?,?,?,?)', username, name, role, password);
    log(req.user, 'user added', { detail: `${username} (${role})` });
    res.json({});
  });
  app.patch('/api/users/:id', admin, async (req, res) => {
    const id = Number(req.params.id) || 0;
    if (!get('SELECT 1 FROM users WHERE id=?', id)) throw new UserError('This person no longer exists.', 404);
    if (req.body?.password !== undefined) {
      run('UPDATE users SET password=? WHERE id=?', await hashPassword(req.body.password), id);
      log(req.user, 'password reset', { detail: String(id) });
    }
    if (req.body?.active !== undefined) {
      if (id === req.user.id) throw new UserError('You can’t turn off your own account.');
      run('UPDATE users SET active=? WHERE id=?', req.body.active ? 1 : 0, id);
      log(req.user, req.body.active ? 'user turned on' : 'user turned off', { detail: String(id) });
    }
    run('DELETE FROM sessions WHERE user_id=? AND user_id<>?', id, req.user.id);
    res.json({});
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'This file is larger than 10 MB.' });
    if (err instanceof UserError || (err.status >= 400 && err.status < 500)) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server. Nothing was saved. Try again.' });
  });
  return app;
}

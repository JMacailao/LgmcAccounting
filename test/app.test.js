import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { compute, toBasisPoints, toCentavos } from '../server/money.js';
import { APV_FIELDS, matchColumns, nameKey, parseCsv, readRows, toDate } from '../server/sheet.js';

test('money is exact', () => {
  assert.equal(toCentavos('₱ 1,234.50'), 123450);
  assert.equal(toCentavos(1.005 * 1000), 100500);
  assert.equal(toCentavos(0.29), 29);
  for (const bad of ['', 'abc', '-5', '1,23', '1.234', '(500)', -1, NaN]) assert.equal(toCentavos(bad), null, String(bad));
  assert.deepEqual(compute(733333, 1000), { tax: 73333, net: 660000 });
  assert.deepEqual(compute(1005, 1000, 5), { tax: 101, net: 899 });
  assert.equal(toBasisPoints('7.5%'), 750);
  assert.equal(toBasisPoints('101'), null);
});

test('names and dates', () => {
  assert.equal(nameKey('Dr. María Santos, M.D.'), nameKey('SANTOS, MARIA'));
  assert.notEqual(nameKey('Maria L. Santos'), nameKey('Maria Santos'));
  assert.equal(toDate('2/3/2026'), '2026-02-03');
  assert.equal(toDate('2/30/2026'), null);
  assert.deepEqual(parseCsv('a,b\r\n"x, ""y""",2'), [['a', 'b'], ['x, "y"', '2']]);
});

test('reads xlsx with titles, formulas and dates', async () => {
  const b = new ExcelJS.Workbook(), s = b.addWorksheet('x');
  s.addRow(['Hospital']); s.addRow([]); s.addRow(['APV No.', 'Date', 'Physician', 'Amount']);
  s.addRow(['1', new Date(Date.UTC(2026, 0, 5)), 'A', { formula: '1+1', result: 2 }]);
  const rows = await readRows(Buffer.from(await b.xlsx.writeBuffer()), 'a.xlsx');
  const m = matchColumns(rows, APV_FIELDS);
  assert.equal(m.headerRow, 2); assert.deepEqual(m.missing, []);
  assert.deepEqual(rows[3], ['1', '2026-01-05', 'A', 2]);
});

test('whole workflow', async (t) => {
  const server = createApp(openDb(':memory:')).listen(0);
  await new Promise((r) => server.once('listening', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const client = () => {
    let cookie = '';
    return async (method, path, body, status = 200) => {
      const raw = Buffer.isBuffer(body);
      const r = await fetch(base + path, { method, headers: { cookie, ...(body ? { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' } : {}) }, body: body && (raw ? body : JSON.stringify(body)) });
      if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
      const out = r.headers.get('content-type').includes('json') ? await r.json() : { name: r.headers.get('content-disposition'), buf: Buffer.from(await r.arrayBuffer()) };
      assert.equal(r.status, status, `${method} ${path}: ${JSON.stringify(out.error)}`);
      return out;
    };
  };
  const pw = 'correct-horse-1', admin = client(), prep = client(), appr = client(), anon = client();
  await anon('GET', '/batches', undefined, 401);
  await admin('POST', '/setup', { name: 'Admin', username: 'admin', password: pw });
  await anon('POST', '/setup', { name: 'X', username: 'x', password: pw }, 409);
  await admin('POST', '/users', { name: 'P', username: 'prep', role: 'preparer', password: pw });
  await admin('POST', '/users', { name: 'A', username: 'appr', role: 'approver', password: pw });
  await prep('POST', '/login', { username: 'prep', password: 'wrong' }, 401);
  await prep('POST', '/login', { username: 'prep', password: pw });
  await appr('POST', '/login', { username: 'appr', password: pw });

  const file = (n) => readFileSync(new URL(`../samples/${n}`, import.meta.url));
  assert.equal((await prep('POST', '/doctors/import?filename=d.csv', file('doctors.csv'))).added, 4);
  const p = await prep('POST', '/import/preview?filename=r.csv', file('apv-radiology.csv'));
  assert.deepEqual(p.items.map((i) => i.problems.length), [0, 0, 0, 1, 1]);
  await appr('POST', '/import?filename=r.csv&department=Radiology&expected=3', file('apv-radiology.csv'), 403);
  await prep('POST', '/import?filename=r.csv&department=Radiology&expected=5', file('apv-radiology.csv'), 409);
  const { batch } = await prep('POST', '/import?filename=r.csv&department=Radiology&expected=3', file('apv-radiology.csv'));
  await prep('POST', `/import?filename=s.csv&department=Surgery&expected=2&batch=${batch}`, file('apv-surgery.csv'));
  await prep('POST', '/import?filename=s.csv&department=Other&expected=2', file('apv-surgery.csv'), 400);

  let d = await prep('GET', `/batches/${batch}`);
  // Santos 2,500.00+733.33; Reyes 922.53+750.00; Cruz 6,000.00
  assert.deepEqual(d.totals, { gross: 12578383, tax: 1090586, deductions: 250000, net: 11237797 });
  await prep('GET', `/batches/${batch}/file`, undefined, 409);
  await prep('POST', `/batches/${batch}/generate`, { pay_date: '2026-12-31', revision: 0 }, 409);
  await prep('POST', `/batches/${batch}/generate`, { pay_date: '2026-12-31', revision: d.revision });
  await prep('PATCH', `/apvs/${d.apvs[0].id}`, { deductions: '1' }, 409);
  await prep('POST', `/batches/${batch}/approve`, { revision: d.revision + 1 }, 403);

  d = await appr('GET', `/batches/${batch}`);
  await appr('POST', `/batches/${batch}/return`, { revision: d.revision }, 400);
  await appr('POST', `/batches/${batch}/return`, { revision: d.revision, reason: 'Check Cruz' });
  // The administrator edits, so can no longer approve.
  await admin('PATCH', `/apvs/${d.apvs[0].id}`, { deductions: '100' });
  d = await prep('GET', `/batches/${batch}`);
  await prep('POST', `/batches/${batch}/generate`, { pay_date: '2026-12-31', revision: d.revision });
  // Later bank detail changes must not alter the frozen batch.
  const santos = (await prep('GET', '/doctors')).find((x) => x.name.startsWith('Santos'));
  await prep('PUT', `/doctors/${santos.id}`, { ...santos, rate: '5', account_no: '999' });
  d = await appr('GET', `/batches/${batch}`);
  await admin('POST', `/batches/${batch}/approve`, { revision: d.revision }, 403);
  const open = async (f) => { const b = new ExcelJS.Workbook(); await b.xlsx.load(f.buf); return b.worksheets[0]; };
  let f = await prep('GET', `/batches/${batch}/file`);
  assert.match(f.name, /NOT-APPROVED/); assert.match(String((await open(f)).getCell('A1').value), /NOT APPROVED/);
  await appr('POST', `/batches/${batch}/approve`, { revision: d.revision });
  f = await prep('GET', `/batches/${batch}/file`);
  assert.doesNotMatch(f.name, /NOT-APPROVED/);
  const s = await open(f);
  assert.equal(s.getCell('A1').value, 'Account Number');
  assert.equal(s.getCell('A4').value, '0000012345678');
  let sum = 0; for (let i = 2; i <= s.rowCount; i++) sum += Math.round(s.getCell(i, 3).value * 100);
  assert.equal(sum, d.totals.net); assert.equal(sum, 11237797 - 10000);
  await prep('DELETE', `/batches/${batch}`, undefined, 409);
});

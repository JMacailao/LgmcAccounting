// Browser-only stand-in for public/api.php, used by quick-accounts-test.html.
// Follows the same rules, but keeps everything in this browser. For trying the app out, not for real payments.
{
const KEY = 'quick-accounts-test-v1';
// Money is always whole centavos; rates are basis points (5% = 500).

/** Parse a peso amount into centavos. Returns null when it isn't a plain non-negative amount. */
function toCentavos(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    const c = Math.round(Number((value * 100).toFixed(4)));
    return Number.isSafeInteger(c) ? c : null;
  }
  const s = String(value ?? '').replace(/₱|PHP|\s/gi, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(s)) return null;
  const [pesos, cents = ''] = s.replaceAll(',', '').split('.');
  const c = Number(pesos) * 100 + Number(cents.padEnd(2, '0'));
  return Number.isSafeInteger(c) ? c : null;
}

/** Parse a percentage such as "10" or "7.5%" into basis points. */
function toBasisPoints(value) {
  const s = String(value ?? '').trim().replace(/\s*%$/, '');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const bp = Math.round(Number(s) * 100);
  return bp <= 10000 ? bp : null;
}

function compute(gross, rateBp, deductions = 0) {
  const tax = Number((BigInt(gross) * BigInt(rateBp) + 5000n) / 10000n);
  return { tax, net: gross - tax - deductions };
}

class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const APV_FIELDS = {
  apv_no: { label: 'APV number', required: true, names: ['apv no', 'apv number', 'apv', 'apv #', 'voucher no', 'voucher number', 'document no', 'document number'] },
  apv_date: { label: 'Date', names: ['date', 'apv date', 'voucher date', 'document date'] },
  doctor: { label: 'Doctor', required: true, names: ['doctor', 'doctor name', 'physician', 'physician name', 'payee', 'name of doctor', 'name'] },
  gross: { label: 'Gross PF', required: true, names: ['gross pf', 'gross', 'pf', 'pf amount', 'professional fee', 'gross amount', 'amount'] },
  deductions: { label: 'Other deductions', names: ['other deductions', 'deductions', 'deduction', 'less'] },
  particulars: { label: 'Patient', names: ['patient', 'patient name', 'particulars', 'description', 'remarks'] },
  paid: { label: 'Paid amount', names: ['paid amount', 'amount paid', 'paid'] },
  balance: { label: 'Balance', names: ['balance', 'balance due', 'unpaid'] },
};
const DOCTOR_FIELDS = {
  name: { label: 'Doctor', required: true, names: ['doctor', 'doctor name', 'name', 'physician', 'payee'] },
  tin: { label: 'TIN', names: ['tin', 'tin no'] },
  rate: { label: 'Tax rate', names: ['tax rate', 'tax rate %', 'rate', 'ewt', 'ewt rate', 'withholding tax rate'] },
  account_no: { label: 'Account number', names: ['account no', 'account number', 'destination account no', 'destination account number', 'acct no', 'bank account', 'sb account no'] },
  account_name: { label: 'Account name', names: ['account name', 'acct name'] },
  bank: { label: 'Bank', names: ['destination bank', 'bank', 'bank name'] },
};
// A monthly PF summary: one tab per department, amounts already after tax.
const SUMMARY_FIELDS = {
  date: { label: 'Date', names: ['date'] }, name: { label: 'Payment to', required: true, names: ['payment to', 'name', 'medical professional', 'doctor', 'payee'] },
  amount: { label: 'Amount', required: true, names: ['amount'] }, remarks: { label: 'Remarks', required: true, names: ['remarks'] },
};

const norm = (s) => String(s ?? '').toLowerCase().replace(/[._:()]/g, ' ').replace(/\s+/g, ' ').trim();

function parseCsv(text) {
  const rows = [];
  let row = [], cur = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else cur += ch;
    } else if (ch === '"' && !cur.trim()) { quoted = true; cur = ''; }
    else if (ch === sep) { row.push(cur.trim()); cur = ''; }
    else if (ch === '\n') { row.push(cur.trim()); rows.push(row); row = []; cur = ''; }
    else if (ch !== '\r') cur += ch;
  }
  if (quoted) throw new UserError('This CSV has an unclosed quotation mark, so it can’t be read safely. Save it again from Excel.');
  if (cur || row.length) { row.push(cur.trim()); rows.push(row); }
  return rows;
}

/** Printed reports often place a heading a column or two away from its data; move each heading over the data. */
function alignHeadings(rows, at) {
  const heads = rows[at] ?? [], filled = new Set();
  for (const r of rows.slice(at + 1, at + 51)) r.forEach((v, i) => { if (v !== '') filled.add(i); });
  const cols = heads.flatMap((h, i) => (String(h).trim() ? [i] : [])), out = Array(Math.max(heads.length, ...[...filled].map((i) => i + 1))).fill('');
  cols.forEach((c, n) => {
    let to = c;
    if (!filled.has(c)) {
      const from = n ? cols[n - 1] + 1 : 0, until = (cols[n + 1] ?? out.length) - 1;
      const near = [...filled].filter((i) => i >= from && i <= until && out[i] === '').sort((a, b) => Math.abs(a - c) - Math.abs(b - c) || a - b);
      to = near[0] ?? c;
    }
    out[to] = String(heads[c]).replace(/\s+/g, ' ').trim();
  });
  return out.map((h, i) => h || (filled.has(i) ? `Column ${i + 1}` : ''));
}

/** Find the heading row and match columns to fields. `chosen` overrides guesses: { field: columnIndex | null }. */
function matchColumns(rows, fields, chosen = {}) {
  const guess = (row) => {
    const heads = row.map(norm), map = {}, used = new Set();
    for (const [key, f] of Object.entries(fields)) {
      const col = f.names.map((n) => heads.findIndex((h, i) => h === n && !used.has(i))).find((i) => i >= 0);
      if (col !== undefined) { map[key] = col; used.add(col); }
    }
    return map;
  };
  let best = 0, bestScore = -1;
  rows.slice(0, 25).forEach((row, i) => {
    const filled = row.filter((v) => v !== '').length;
    const score = Object.keys(guess(row)).length * 100 + (filled > 1 ? 1 : 0);
    if (score > bestScore) { best = i; bestScore = score; }
  });
  const headings = alignHeadings(rows, best), map = guess(headings);
  for (const key of Object.keys(fields)) {
    if (!(key in chosen)) continue;
    if (Number.isInteger(chosen[key]) && chosen[key] >= 0) map[key] = chosen[key]; else delete map[key];
  }
  const missing = Object.entries(fields).filter(([k, f]) => f.required && !(k in map)).map(([, f]) => f.label);
  return { headerRow: best, headings, map, missing };
}

/** "Cruz, Ana, MD - Surgeon" is a role on one bill, not part of the name. */
const ROLE = /\b(M\.?\s?D\.?|R\.?\s?N\.?)(?:\s*[-–]\s*([\p{L} ]+)|\s+(attending|surgeon|clinical))$/iu;
const withoutRole = (n) => String(n ?? '').trim().replace(ROLE, '$1').trim();
const roleOf = (n) => { const m = ROLE.exec(String(n).trim()), r = (m?.[3] ?? m?.[2] ?? '').trim().toLowerCase(); return r && r[0].toUpperCase() + r.slice(1); };
const withoutTitle = (n) => withoutRole(n).replace(/[\s,]+(M\.?\s?D\.?|R\.?\s?N\.?)$/iu, '').trim();

/** "Dr. Maria Santos, MD" and "SANTOS, MARIA" are the same person. */
function nameKey(name) {
  return withoutRole(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/\bM\.\s?D\b\.?/g, ' ').replace(/[^A-Z0-9]+/g, ' ').split(' ')
    .filter((w) => w && !['DR', 'DRA', 'MD', 'RN'].includes(w)).sort().join(' ');
}

/** ISO dates pass through; text dates are read month first. Returns '' for blank, null if unreadable. */
function toDate(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  let m, y, mo, d;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [, y, mo, d] = m;
  else if ((m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/))) [, mo, d, y] = m;
  else return null;
  const dt = new Date(Date.UTC(+y, mo - 1, +d));
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === +d ? dt.toISOString().slice(0, 10) : null;
}

/** Amount on the report's own total line, to check nothing was missed. */
function reportTotal(rows, m) {
  if (!('gross' in m.map)) return null;
  for (let i = rows.length - 1; i > m.headerRow; i--) if (rows[i].some((v) => /^\s*(grand )?total\b/i.test(String(v)))) return toCentavos(rows[i][m.map.gross] ?? '') || null;
  return null;
}

/** Turn sheet rows into APV rows, each with its own list of problems. */
function parseApvs(rows, match) {
  const out = [];
  for (let i = match.headerRow + 1; i < rows.length; i++) {
    const at = (f) => (f in match.map ? rows[i][match.map[f]] ?? '' : '');
    const apv_no = String(at('apv_no')).trim(), doctor = String(at('doctor')).trim();
    if (!rows[i].some((v) => v !== '')) continue;
    // Totals and signature lines have neither an APV number nor a doctor to pay.
    if (!apv_no && (!doctor || /^(grand |sub)?\s*total/i.test(doctor))) {
      if (toCentavos(at('gross')) && !rows[i].some((v) => /total/i.test(String(v))))
        out.push({ row: i + 1, apv_no, doctor, gross: toCentavos(at('gross')), billed: toCentavos(at('gross')), paid: 0, deductions: 0, apv_date: '', particulars: '', problems: ['No APV number or doctor'] });
      continue;
    }
    if (/^(grand |sub)?\s*total\b/i.test(apv_no)) continue;
    const problems = [];
    const billed = toCentavos(at('gross'));
    let gross = billed;
    const rawDed = at('deductions');
    const deductions = rawDed === '' || rawDed === '-' ? 0 : toCentavos(rawDed);
    const apv_date = toDate(at('apv_date'));
    if (!apv_no || apv_no === '#ERROR') problems.push('No APV number');
    if (!doctor || doctor === '#ERROR') problems.push('No doctor');
    if (!gross) problems.push('Gross PF isn’t a valid amount');
    if (deductions === null) problems.push('Deductions isn’t a valid amount');
    // Paid means already paid to the doctor, so only the rest is owed.
    const paid = ['', '-'].includes(at('paid')) ? 0 : toCentavos(at('paid'));
    if (paid === null || (gross && paid > gross)) problems.push('Paid amount isn’t valid');
    else if (gross && paid === gross) problems.push('Already paid in full');
    else if (gross) {
      gross -= paid;
      if (at('balance') !== '' && toCentavos(at('balance')) !== gross) problems.push('Balance doesn’t match PF less paid');
    }
    if (apv_date === null) problems.push('Date isn’t readable');
    out.push({ row: i + 1, apv_no, doctor, gross, billed, paid, deductions, apv_date: apv_date ?? '', particulars: String(at('particulars')), problems });
  }
  return out;
}

/** Same reading of a monthly PF summary as parse_summary() in app/import.php; null if the file isn't one. */
function parseSummary(sheets) {
  const items = [], tabs = [], skipped = [], isTotal = (r) => r.some((v) => /^\s*(grand )?total\b/i.test(String(v)));
  let report_total = null;
  for (const { name, rows } of sheets) {
    const m = matchColumns(rows, SUMMARY_FIELDS);
    if (m.missing.length) {
      let found = null;
      for (const r of rows) if (/^\s*(grand )?total/i.test(String(r[0] ?? ''))) found = toCentavos(r[1] ?? '') ?? found;
      if (found == null) skipped.push(name);
      report_total = found ?? report_total;
      continue;
    }
    const lines = [], seen = new Map(), payeeOf = (r) => String(r[m.map.name] ?? '').trim();
    let total = null;
    for (let i = m.headerRow + 1; i < rows.length; i++) {
      const at = (f) => (f in m.map ? rows[i][m.map[f]] ?? '' : ''), payee = payeeOf(rows[i]);
      if (at('amount') === '' && !payee) continue;
      const amount = toCentavos(at('amount'));
      if (isTotal(rows[i]) || (!payee && !rows.slice(i + 1).some(payeeOf))) { total ??= amount; continue; }
      const date = toDate(at('date')), role = roleOf(payee), problems = [];
      let id = (String(at('remarks')).replace(/\s+/g, ' ').trim() || name) + (role ? ` (${role})` : '');
      const key = `${id.toLowerCase()}|${nameKey(payee)}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
      if (seen.get(key) > 1) id += ` #${seen.get(key)}`;
      if (!payee || payee === '#ERROR') problems.push('No name');
      if (!amount) problems.push('Amount isn’t valid');
      lines.push({ row: i + 1, department: name, apv_no: id, doctor: payee, gross: amount, billed: amount, paid: 0, deductions: 0, apv_date: date ?? '', particulars: '', taxed: 1, problems });
    }
    if (!lines.length) { skipped.push(name); continue; }
    tabs.push({ name, lines: lines.length, sum: lines.reduce((s, x) => s + (x.gross ?? 0), 0), total });
    items.push(...lines);
  }
  return tabs.length ? { items, tabs, skipped, report_total } : null;
}

const BANK_FIELDS = {
  account_no: 'Account number', account_name: 'Account name', bank: 'Destination bank', amount: 'Net amount', reference: 'Batch reference',
  doctor: 'Doctor', tin: 'TIN', pay_date: 'Payment date', blank: 'Blank column',
};
const DEFAULT_LAYOUT = { sheet: 'Sheet1', headings: true, columns: [
  { heading: 'Account Number', field: 'account_no' }, { heading: 'Account Name', field: 'account_name' }, { heading: 'Destination Bank', field: 'bank' },
  { heading: 'Amount', field: 'amount' }, { heading: 'Reference', field: 'reference' }] };
const PEOPLE = [
  { id: 1, name: 'Paula', role: 'preparer' }, { id: 2, name: 'Alex', role: 'approver' }, { id: 3, name: 'Admin', role: 'admin' },
];
const SAMPLES = /*SAMPLES*/{};
const sampleFile = (name) => new File([name.endsWith('.xlsx') ? Uint8Array.from(atob(SAMPLES[name]), (c) => c.charCodeAt(0)) : SAMPLES[name]], name);

// ---- Excel files ----
const broken = () => new UserError('This Excel file can’t be opened. Save it again in Excel and retry.');
async function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map();
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw broken();
  let p = v.getUint32(end + 16, true), total = 0;
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw broken();
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    if ((total += v.getUint32(p + 24, true)) > 100 * 1024 * 1024) throw new UserError('This workbook is too large to read. Split it into smaller files.');
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = bytes.subarray(from, from + size);
    files.set(name, async () => {
      if (method === 0) return new TextDecoder().decode(data);
      if (method !== 8) throw broken();
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    });
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}
const kids = (el, tag) => [...(el?.getElementsByTagNameNS('*', tag) ?? [])];
async function readXlsx(bytes) {
  const zip = await unzip(bytes);
  const xml = async (name) => {
    if (!zip.has(name)) return null;
    const d = new DOMParser().parseFromString(await zip.get(name)(), 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw broken();
    return d;
  };
  const textOf = (el) => kids(el, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');
  const book = await xml('xl/workbook.xml'), rels = await xml('xl/_rels/workbook.xml.rels');
  if (!book || !rels) throw broken();
  const target = new Map(kids(rels, 'Relationship').map((r) => { const t = r.getAttribute('Target'); return [r.getAttribute('Id'), t.startsWith('/') ? t.slice(1) : `xl/${t}`]; }));
  const strings = kids(await xml('xl/sharedStrings.xml'), 'si').map(textOf);
  const styles = await xml('xl/styles.xml');
  const custom = new Map(kids(styles, 'numFmt').map((f) => [+f.getAttribute('numFmtId'), f.getAttribute('formatCode')]));
  const kinds = kids(kids(styles, 'cellXfs')[0], 'xf').map((x) => {
    const id = +x.getAttribute('numFmtId'), code = (custom.get(id) ?? '').replace(/"[^"]*"|\\.|\[(?!h|m|s)[^\]]*\]|_./gi, '');
    if (id === 9 || id === 10 || code.includes('%')) return 'percent';
    return (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) || /[yd]/i.test(code) ? 'date' : '';
  });
  const epoch = ['1', 'true'].includes(kids(book, 'workbookPr')[0]?.getAttribute('date1904')) ? 24107 : 25569;
  const cell = (c) => {
    const child = (n) => [...c.childNodes].find((k) => k.localName === n), type = c.getAttribute('t');
    if (child('is')) return textOf(child('is')).trim();
    if (type === 'e') return '#ERROR';
    const v = child('v')?.textContent ?? '';
    if (v === '') return child('f') && type !== 'str' ? '#ERROR' : '';
    if (type === 's') return (strings[+v] ?? '#ERROR').trim();
    if (type === 'str' || type === 'b') return v.trim();
    if (type === 'd') return v.slice(0, 10);
    const n = Number(v), kind = kinds[+c.getAttribute('s')];
    if (!Number.isFinite(n)) return '#ERROR';
    if (kind === 'date') return n > 0 && n < 2958466 ? new Date((Math.floor(n) - epoch) * 864e5).toISOString().slice(0, 10) : '#ERROR';
    return kind === 'percent' ? `${Number((n * 100).toFixed(2))}%` : n;
  };
  const sheets = [];
  for (const s of kids(book, 'sheet')) {
    if (!['visible', null].includes(s.getAttribute('state'))) continue;
    const id = [...s.attributes].find((a) => a.localName === 'id' && a.prefix)?.value, d = await xml(target.get(id));
    const rows = [];
    let n = 0;
    for (const r of kids(d, 'row')) {
      n = +r.getAttribute('r') || n + 1;
      if (n > 20000) throw new UserError('This sheet has more than 20,000 rows. Split it into smaller files.');
      const row = [];
      let col = -1;
      for (const c of kids(r, 'c')) {
        const ref = /^([A-Z]{1,3})\d+$/.exec(c.getAttribute('r') ?? '');
        col = ref ? [...ref[1]].reduce((t, ch) => t * 26 + ch.charCodeAt(0) - 64, 0) - 1 : col + 1;
        const v = cell(c);
        if (v !== '') row[col] = v;
      }
      if (row.length) rows[n - 1] = Array.from(row, (v) => v ?? '');
    }
    if (rows.length) sheets.push({ name: s.getAttribute('name').trim(), rows: Array.from(rows, (r) => r ?? []) });
  }
  if (sheets.length) return sheets;
  throw new UserError('This workbook has no rows.');
}
async function readSheets(blob, filename) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (!bytes.length) throw new UserError('This file is empty.');
  if (/\.csv$/i.test(filename)) {
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('windows-1252').decode(bytes); }
    return [{ name: 'CSV', rows: parseCsv(text) }];
  }
  if (!/\.xlsx$/i.test(filename)) throw new UserError('Use an .xlsx or .csv file. For an older .xls file, choose Save As in Excel and pick .xlsx.');
  try { return await readXlsx(bytes); } catch (e) { throw e instanceof UserError ? e : broken(); }
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const parts = [], central = [];
  let at = 0;
  for (const [name, body] of Object.entries(files)) {
    const n = new TextEncoder().encode(name), b = new TextEncoder().encode(body), crc = crc32(b);
    const head = (sig, extra) => {
      const v = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)), o = extra ? 2 : 0;
      v.setUint32(0, sig, true); if (extra) v.setUint16(4, 20, true);
      v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 0x800, true); v.setUint16(12 + o, 33, true);
      v.setUint32(14 + o, crc, true); v.setUint32(18 + o, b.length, true); v.setUint32(22 + o, b.length, true); v.setUint16(26 + o, n.length, true);
      if (extra) v.setUint32(42, at, true);
      return new Uint8Array(v.buffer);
    };
    central.push(head(0x02014b50, true), n);
    parts.push(head(0x04034b50, false), n, b);
    at += 30 + n.length + b.length;
  }
  const size = central.reduce((s, x) => s + x.length, 0), count = central.length / 2, end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function bankFile(batch, payments, layout) {
  const rows = [];
  if (batch.status !== 'approved') rows.push([['NOT APPROVED. DO NOT UPLOAD TO THE BANK', 2]]);
  if (layout.headings) rows.push(layout.columns.map((c) => [c.heading, 1]));
  for (const p of payments) {
    const v = { ...p, amount: (p.net / 100).toFixed(2), reference: batch.code, pay_date: batch.pay_date, blank: '' };
    rows.push(layout.columns.map((c) => [v[c.field], c.field === 'amount' ? 3 : 0]));
  }
  return writeXlsx(layout.sheet, rows, layout.columns.map((c) => (/name|doctor|bank/.test(c.field) ? 34 : 20)));
}
function writeXlsx(sheet, rows, widths) {
  const e = (s) => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const strings = [];
  const ref = (c, r) => (c >= 26 ? String.fromCharCode(64 + Math.floor(c / 26)) : '') + String.fromCharCode(65 + (c % 26)) + (r + 1);
  const data = rows.map((cells, r) => `<row r="${r + 1}">${cells.map(([v, s], c) => (v === '' ? '' : s === 3 ? `<c r="${ref(c, r)}" s="3"><v>${v}</v></c>` : `<c r="${ref(c, r)}" s="${s}" t="s"><v>${strings.push(v) - 1}</v></c>`)).join('')}</row>`).join('');
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pkg = 'http://schemas.openxmlformats.org/package/2006', ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const font = (x) => `<font>${x}<name val="Calibri"/></font>`, xf = (n, f) => `<xf numFmtId="${n}" fontId="${f}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`;
  return zip({
    '[Content_Types].xml': `${head}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${ct}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${ct}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${ct}.sharedStrings+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${head}<workbook ${main} xmlns:r="${rel}"><sheets><sheet name="${e(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/><Relationship Id="rId3" Type="${rel}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/styles.xml': `${head}<styleSheet ${main}><fonts count="3">${font('<sz val="11"/>')}${font('<b/><sz val="11"/>')}${font('<b/><sz val="11"/><color rgb="FFC00000"/>')}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">${xf(49, 0)}${xf(0, 1)}${xf(0, 2)}${xf(2, 0)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/sharedStrings.xml': `${head}<sst ${main} count="${strings.length}" uniqueCount="${strings.length}">${strings.map((s) => `<si><t xml:space="preserve">${e(s)}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': `${head}<worksheet ${main}><cols>${cols}</cols><sheetData>${data}</sheetData></worksheet>`,
  });
}

// ---- saved data ----
let memory = null, me = PEOPLE[0]; // used when the browser won't let the page save
const now = () => new Date().toISOString();
const OPEN = ['draft', 'returned'];
function load() {
  try { memory = localStorage.getItem(KEY) ?? memory; } catch { /* keep the copy in memory */ }
  if (memory) return JSON.parse(memory);
  const s = { next: 1, doctors: [], batches: [], apvs: [], payments: [], events: [], departments: [], layout: null };
  importDoctors(s, parseCsv(SAMPLES['doctors.csv']));
  return s;
}
function save(s) {
  memory = JSON.stringify(s);
  try { localStorage.setItem(KEY, memory); } catch { /* keep the copy in memory */ }
}
const text = (v, label, max = 120, required = false) => {
  const s = String(v ?? '').trim();
  if (required && !s) throw new UserError(`${label} is required.`);
  if (s.length > max) throw new UserError(`${label} is too long.`);
  return s;
};
const log = (s, action, batch_id = null, detail = '', doctor_id = null) => s.events.push({ id: s.next++, at: now(), user_id: me.id, batch_id, doctor_id, action, detail });

function doctorInput(b) {
  const name = text(b.name, 'Name', 120, true), name_key = nameKey(name), rate = String(b.rate ?? '').trim(), rate_bp = rate === '' ? null : toBasisPoints(rate);
  if (!name_key) throw new UserError('Enter the doctor’s name.');
  if (rate !== '' && rate_bp === null) throw new UserError('Enter the tax rate as a percentage, such as 10.');
  const account_no = String(b.account_no ?? '').replace(/[\s-]/g, '');
  if (!/^\d{0,30}$/.test(account_no)) throw new UserError('The account number can only contain digits.');
  return { name, name_key, tin: text(b.tin, 'TIN', 30), rate_bp, account_no, account_name: text(b.account_name, 'Account name'), bank: text(b.bank, 'Bank') };
}
function saveDoctor(s, b, id) {
  const d = doctorInput(b);
  if (s.doctors.some((x) => x.name_key === d.name_key && x.id !== id)) throw new UserError(`${d.name} is already in the list.`);
  if (!id) { d.id = s.next++; s.doctors.push(d); log(s, 'doctor added', null, d.name, d.id); return; }
  const old = s.doctors.find((x) => x.id === id);
  if (!Object.keys(d).some((k) => d[k] !== old[k])) return;
  Object.assign(old, d);
  log(s, 'doctor changed', null, d.name, id);
  touchOpen(s, id);
}
function touchOpen(s, id) {
  for (const b of s.batches) if (OPEN.includes(b.status) && s.apvs.some((a) => a.batch_id === b.id && a.doctor_id === id)) b.revision++;
}
const TRACKER_FIELDS = {
  name: { label: 'Name', required: true, names: ['name', 'batch no', 'batch name'] },
  account_no: { label: 'Destination Account No.', required: true, names: ['destination account no', 'destination account number'] },
  bank: { label: 'Destination Bank', required: true, names: ['destination bank'] }, status: { label: 'Status', required: true, names: ['status'] },
  date: { label: 'Date Created', names: ['date created', 'date'] },
};
const personKey = (n) => nameKey(withoutRole(n).replace(/(?:[\s,.]+(?:MD|M\.\s?D|RN|RMT|RM|RRT|RXT|RT|NA|PTRP|OTRP|RPM|RPSY|DPDS|O\.?D))+[\s.]*$/iu, ''));
const bare = (n) => n.replace(/^0+/, '');
function samePerson(x, y) {
  if (x === y) return true;
  let [a, b] = [x.split(' '), y.split(' ')], full = 0;
  if (a.length > b.length) [a, b] = [b, a];
  a = a.filter((w) => { const at = b.indexOf(w); if (at < 0) return true; b.splice(at, 1); full += w.length > 1; return false; });
  for (const w of a) {
    const at = b.findIndex((v) => v[0] === w[0] && Math.min(v.length, w.length) === 1);
    if (at < 0) return false;
    b.splice(at, 1);
  }
  return full >= 2;
}
/** Same rules as app/tracker.php. */
function readTracker(sheets) {
  const lines = []; let unnamed = 0, found = false;
  for (const { rows } of sheets) {
    const m = matchColumns(rows, TRACKER_FIELDS);
    if (m.missing.length) continue;
    found = true;
    for (const r of rows.slice(m.headerRow + 1)) {
      const at = (f) => (f in m.map ? r[m.map[f]] ?? '' : '');
      if (typeof at('account_no') === 'number' && !(at('account_no') < 1e15)) continue;
      const account_no = String(at('account_no')).replace(/[\s'’-]/g, ''), bank = String(at('bank')).replace(/\s+/g, ' ').trim().toUpperCase();
      if (!/^\d{6,30}$/.test(account_no) || bare(account_no).length < 6 || !bank) continue;
      const name = withoutRole(at('name')), key = personKey(name);
      if (!key) { unnamed++; continue; }
      lines.push({ name, key, account_no, bank, status: String(at('status')).trim(), date: toDate(at('date')) || '' });
    }
  }
  return found ? { lines, unnamed } : null;
}
function reviewTracker(sheets, doctors) {
  const t = readTracker(sheets);
  if (!t) return { tracker: false };
  const people = new Map(), users = new Map();
  const use = (no, key, name) => { const u = users.get(bare(no)) ?? users.set(bare(no), new Map()).get(bare(no)); if (!u.has(key)) u.set(key, name); };
  for (const l of t.lines) { (people.get(l.key) ?? people.set(l.key, []).get(l.key)).push(l); use(l.account_no, l.key, l.name); }
  for (const d of doctors) if (d.account_no) use(d.account_no, personKey(d.name), d.name);
  const look = (key) => {
    const keys = new Set([key]), options = new Map();
    for (const l of people.get(key)) for (const k of users.get(bare(l.account_no)).keys()) if (people.has(k) && samePerson(key, k)) keys.add(k);
    for (const k of keys) for (const l of people.get(k)) {
      const id = `${bare(l.account_no)}|${l.bank}`, o = options.get(id) ?? options.set(id, { bank: l.bank, paid: 0, last: '', status: '', forms: new Map() }).get(id);
      o.forms.set(l.account_no, (o.forms.get(l.account_no) ?? 0) + 1);
      if (/processed/i.test(l.status)) o.paid++;
      if (l.date >= o.last) { o.last = l.date; o.status = l.status; }
    }
    const reasons = options.size > 1 ? [`${options.size} different accounts`] : [], out = [];
    for (const o of options.values()) {
      const account_no = [...o.forms].sort((a, b) => b[1] - a[1])[0][0], end = account_no.slice(-4), others = [...users.get(bare(account_no))].filter(([k]) => !samePerson(key, k)).map(([, n]) => n);
      if (others.length) reasons.push(`Account ending ${end} is also used by ${others.slice(0, 3).join(', ')}${others.length > 3 ? ` and ${others.length - 3} more` : ''}`);
      if (/invalid|blocked/i.test(o.status)) reasons.push(`Last payment to the account ending ${end} failed: ${o.status}`);
      else if (!o.paid) reasons.push(`No completed payment to the account ending ${end}`);
      out.push({ account_no, bank: o.bank, paid: o.paid, last: o.last });
    }
    return { reasons, options: out.sort((a, b) => b.paid - a.paid || (b.last > a.last) - (b.last < a.last)) };
  };
  const r = { tracker: true, lines: t.lines.length, unnamed: t.unnamed, items: [], on_file: 0, missing: [] }, listed = [];
  for (const d of doctors) {
    const key = personKey(d.name); listed.push(key);
    if (d.account_no && d.bank && !people.has(key)) { r.on_file++; continue; }
    let found;
    if (people.has(key)) found = look(key);
    else {
      const like = [...people.keys()].filter((k) => samePerson(key, k));
      if (!like.length) { r.missing.push(d.name); continue; }
      found = { reasons: [`The tracker has a similar name: ${like.map((k) => people.get(k)[0].name).join('; ')}`], options: [] };
      for (const x of like.map(look)) {
        for (const o of x.options) if (!found.options.some((y) => JSON.stringify(y) === JSON.stringify(o))) found.options.push(o);
        found.reasons = [...new Set([...found.reasons, ...x.reasons])];
      }
    }
    const item = { name: d.name, new: false, ...found };
    if (d.account_no) {
      const match = found.options.filter((o) => bare(o.account_no) === bare(d.account_no));
      if (!match.length) { r.items.push({ ...item, state: 'differs', account_no: d.account_no, bank: d.bank }); continue; }
      if (d.bank) { r.on_file++; continue; }
      item.options = match.map((o) => ({ ...o, account_no: d.account_no })); // keep the number exactly as it is on file
    }
    r.items.push({ ...item, state: item.reasons.length ? 'check' : 'ready' });
  }
  const kept = [];
  for (const key of [...people.keys()].filter((k) => !listed.some((x) => samePerson(k, x))).sort((a, b) => b.length - a.length)) {
    if (kept.some((k) => samePerson(key, k) && people.get(key).some((l) => users.get(bare(l.account_no)).has(k)))) continue;
    kept.push(key);
    const x = look(key);
    r.items.push({ name: people.get(key).at(-1).name, new: true, ...x, state: x.reasons.length ? 'check' : 'ready' });
  }
  r.items.sort((a, b) => a.name.localeCompare(b.name));
  return r;
}
/** Fill in only what is missing, so a list can never replace a bank account already on file. */
function fillBlanks(s, old, d) {
  const now = { ...old }, keys = ['tin', 'rate_bp', 'account_no', 'account_name', 'bank'];
  if (!old.account_no && d.account_no && d.bank) now.bank = ''; // a bank and its account are filled in together
  for (const k of keys) if ((k !== 'bank' || !now.account_no || now.account_no === d.account_no) && (now[k] == null || now[k] === '') && d[k] != null && d[k] !== '') now[k] = d[k];
  if (keys.every((k) => (now[k] ?? '') === (old[k] ?? ''))) return false;
  Object.assign(old, now); log(s, 'doctor changed', null, old.name, old.id); touchOpen(s, old.id);
  return true;
}
function saveAccounts(s, items) {
  const r = { added: 0, updated: 0, existing: 0 };
  if (!Array.isArray(items) || !items.length) throw new UserError('There are no accounts to fill in.');
  for (const i of items) {
    const d = doctorInput({ name: i.name, account_no: i.account_no, bank: i.bank }), old = s.doctors.find((x) => x.name_key === d.name_key);
    if (!d.account_no || !d.bank) throw new UserError(`${d.name} needs both a bank and an account number.`);
    if (old) r[fillBlanks(s, old, d) ? 'updated' : 'existing']++; else { saveDoctor(s, i); r.added++; }
  }
  return r;
}

function importDoctors(s, rows) {
  const m = matchColumns(rows, DOCTOR_FIELDS), r = { added: 0, updated: 0, existing: 0, problems: [] };
  if (m.missing.length) throw new UserError('No Doctor column was found. Use the headings Doctor, TIN, Tax Rate, Account Number, Account Name and Destination Bank.');
  for (let i = m.headerRow + 1; i < rows.length; i++) {
    const v = Object.fromEntries(Object.entries(m.map).map(([k, c]) => [k, rows[i][c] ?? '']));
    if (!v.name) continue;
    try {
      if (typeof v.account_no === 'number' && v.account_no >= 1e15) throw new UserError('Format the account number column as Text; Excel has rounded it.');
      if (typeof v.rate === 'number' && v.rate > 0 && v.rate < 1) throw new UserError('Write the tax rate as a percentage, such as 10, not 0.10.');
      const d = doctorInput(v), old = s.doctors.find((x) => x.name_key === d.name_key);
      if (!old) { saveDoctor(s, v); r.added++; continue; }
      r[fillBlanks(s, old, d) ? 'updated' : 'existing']++;
    } catch (e) { if (!(e instanceof UserError)) throw e; r.problems.push(`Row ${i + 1}: ${e.message}`); }
  }
  return r;
}

function findBatch(s, id, statuses) {
  const b = s.batches.find((x) => x.id === +id);
  if (!b) throw new UserError('This batch no longer exists.');
  if (statuses && !statuses.includes(b.status)) throw new UserError(`This batch is ${b.status === 'generated' ? 'waiting for approval' : b.status}, so it can’t be changed this way.`);
  return b;
}
function contributed(s, b) {
  const doctors = new Set(s.apvs.filter((a) => a.batch_id === b.id).map((a) => a.doctor_id));
  return s.events.some((e) => e.user_id === me.id && ((e.batch_id === b.id && ['created', 'imported', 'edited', 'generated', 'sent for approval'].includes(e.action)) || (e.at >= b.created_at && doctors.has(e.doctor_id))));
}
const RESULT_FIELDS = {
  ref: { label: 'Local Ref. No.', required: true, names: ['local ref no', 'local reference no', 'local ref number', 'reference no', 'reference number', 'ref no'] },
  amount: { label: 'Amount', required: true, names: ['amount'] }, account_no: { label: 'Destination Account No.', required: true, names: ['destination account no', 'destination account number'] },
  date: { label: 'Date Created', required: true, names: ['date created', 'transaction date', 'date'] }, status: { label: 'Status', required: true, names: ['status'] },
  name: { label: 'Name', names: ['name'] }, reason: { label: 'Reason', names: ['reason', 'remarks'] },
};
const payState = (t) => (/invalid|blocked|reject|disapproved|fail|cancel/i.test(t) ? 'failed' : /\bprocessed\b/i.test(t) ? 'paid' : 'pending');
/** Same rules as app/bankresult.php. */
function readResults(sheets) {
  const lines = []; let found = false;
  for (const { rows } of sheets) {
    const m = matchColumns(rows, RESULT_FIELDS);
    if (m.missing.length) continue;
    found = true;
    for (const x of rows.slice(m.headerRow + 1)) {
      const at = (f) => (f in m.map ? x[m.map[f]] ?? '' : ''), ref = String(at('ref')).trim(), amount = toCentavos(at('amount'));
      const account_no = typeof at('account_no') === 'number' && !(at('account_no') < 1e15) ? '' : String(at('account_no')).replace(/[\s'’-]/g, '');
      if (!ref || !amount || !/^\d+$/.test(account_no)) continue;
      const status = String(at('status')).trim();
      lines.push({ ref, amount, account_no, date: toDate(at('date')) || '', status, state: payState(status), name: String(at('name')).trim(), reason: String(at('reason')).trim() });
    }
  }
  if (!found) throw new UserError('This doesn’t look like a Security Bank result. It needs the headings Local Ref. No., Amount, Destination Account No., Date Created and Status.');
  return lines.sort((a, b) => (a.date > b.date) - (a.date < b.date));
}
function payableGroups(apvs, reason) {
  const depts = new Map();
  for (const a of apvs) depts.set(a.department, [...(depts.get(a.department) ?? []), a]);
  const named = (d) => reason.toLowerCase().includes(d.toLowerCase()), list = [...depts].sort(([a], [b]) => named(b) - named(a)).map(([, l]) => l);
  return [...list, ...list.flat().map((a) => [a]), ...(list.length > 1 ? [apvs] : [])];
}
const localDay = (d) => new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10);
function reviewResults(s, sheets) {
  const lines = readResults(sheets), batches = s.batches.filter((b) => b.status === 'approved').map((b) => ({ ...details(s, b), approved: localDay(new Date(s.events.findLast((e) => e.batch_id === b.id && e.action === 'approved').at)) }));
  if (!batches.length) throw new UserError('No batch has been approved yet. The bank result is matched to approved batches.');
  const known = new Map((s.results ?? []).map((r) => { const b = batches.find((x) => x.id === r.batch_id); return [r.ref, { ...r, batch: b.code, doctor: b.payments.find((p) => p.doctor_id === r.doctor_id).doctor }]; }));
  const out = { items: [], same: 0, earlier: 0, other: 0 };
  for (const l of lines) {
    const old = known.get(l.ref);
    if (old) {
      if (old.status === l.status) { out.same++; continue; }
      for (const b of batches) for (const a of b.apvs) if (a.pay_ref === l.ref) a.pay_state = l.state;
      out.items.push({ ...l, type: 'update', doctor: old.doctor, batch: old.batch, batch_id: old.batch_id, doctor_id: old.doctor_id, covers: `Was: ${old.status}`, apvs: [] });
      old.status = l.status; continue;
    }
    let to = batches.flatMap((b) => b.payments.filter((p) => bare(p.account_no) === bare(l.account_no)).map((p) => ({ b, p })));
    if (!to.length) { out.other++; continue; }
    to = to.filter(({ b }) => l.date && l.date >= b.approved);
    if (!to.length) { out.earlier++; continue; }
    if (l.name) {
      const named = to.filter(({ p }) => samePerson(personKey(p.doctor), personKey(l.name)));
      if (!named.length) { out.items.push({ ...l, type: 'problem', doctor: to[0].p.doctor, covers: `The bank names ${l.name}, but this account belongs to ${to[0].p.doctor}` }); continue; }
      to = named;
    }
    const find = (states) => {
      const hits = new Map();
      for (const { b, p } of to) {
        const g = payableGroups(b.apvs.filter((a) => a.doctor_id === p.doctor_id && states.includes(a.pay_state)), l.reason).find((x) => x.length && x.reduce((n, a) => n + a.net, 0) === l.amount);
        if (g && !hits.has(p.doctor_id)) hits.set(p.doctor_id, { b, p, g });
      }
      return [...hits.values()];
    };
    const hits = find(['', 'failed']);
    if (hits.length !== 1) {
      const covers = hits.length ? 'Several doctors share this account and are owed this amount' : find(['paid', 'pending']).length ? (l.state === 'failed' ? 'This amount already has another payment' : 'This amount already has a payment. Possible double payment') : 'The amount doesn’t match what is owed';
      out.items.push({ ...l, type: 'problem', doctor: [...new Set(to.map(({ p }) => p.doctor))].join(' or '), covers }); continue;
    }
    const { b, p, g } = hits[0];
    for (const a of g) { a.pay_state = l.state; a.pay_ref = l.ref; }
    const item = { ...l, type: 'match', doctor: p.doctor, batch: b.code, batch_id: b.id, doctor_id: p.doctor_id, covers: [...new Set(g.map((a) => a.department))].join(', '), apvs: g.map((a) => a.id) };
    known.set(l.ref, { ...item }); out.items.push(item);
  }
  return out;
}
function importResults(s, sheets, query) {
  const ready = reviewResults(s, sheets).items.filter((i) => i.type !== 'problem'), counts = new Map();
  if (!ready.length) throw new UserError('No payments are ready to import.');
  if (String(ready.length) !== query.get('expected')) throw new UserError('Some payments changed since you reviewed them. Review the file again.');
  s.results ??= [];
  for (const { ref, batch_id, doctor_id, amount, account_no, date, status, state, type, apvs } of ready) {
    if (type === 'update') Object.assign(s.results.find((r) => r.ref === ref), { status, state, date });
    else {
      const id = s.next++;
      s.results.push({ id, ref, batch_id, doctor_id, amount, account_no, date, status, state });
      for (const a of s.apvs) if (apvs.includes(a.id)) a.result_id = id;
    }
    counts.set(batch_id, (counts.get(batch_id) ?? 0) + 1);
  }
  for (const [b, n] of counts) log(s, 'bank result imported', b, `${n} ${n === 1 ? 'payment' : 'payments'} (${query.get('filename')})`);
  return { imported: ready.length, batch: ready[0].batch_id };
}
function summaryFile(b) {
  const states = { paid: 'Paid', pending: 'Pending', failed: 'Failed', '': 'Not paid yet' }, depts = new Map(), lines = new Map();
  for (const a of b.apvs) {
    const d = depts.get(a.department) ?? depts.set(a.department, {}).get(a.department), k = `${a.department}|${a.doctor_id}|${a.result_id ?? ''}`;
    d[a.pay_state] = (d[a.pay_state] ?? 0) + a.net;
    lines.set(k, { ...a, net: (lines.get(k)?.net ?? 0) + a.net });
  }
  const num = (c) => [(c / 100).toFixed(2), 3], head = (h) => h.map((x) => [x, 1]), sum = (o) => Object.values(o).reduce((x, y) => x + y, 0), total = {};
  const row = (name, o, style) => [[name, style], num(sum(o)), ...Object.keys(states).map((k) => num(o[k] ?? 0)), num(sum(o) - (o.paid ?? 0))];
  const signed = (label, action) => {
    const e = b.events.find((x) => x.action === action), part = (o) => new Date(e.at).toLocaleString('en-US', { timeZone: 'Asia/Manila', ...o });
    return e ? [[label, 1], [e.user, 0], [`${part({ month: 'long', day: 'numeric', year: 'numeric' })}, ${part({ hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' ')}`, 0]] : [];
  };
  const rows = [[[`PF SUMMARY ${b.code}`, 1]], signed('PREPARED BY', 'sent for approval'), signed('APPROVED BY', 'approved'), [], head(['PF', 'AMOUNT', 'PAID', 'PENDING', 'FAILED', 'NOT PAID YET', 'BALANCE'])];
  for (const [name, o] of [...depts].sort(([x], [y]) => x.localeCompare(y))) { rows.push(row(name, o, 0)); for (const k in o) total[k] = (total[k] ?? 0) + o[k]; }
  rows.push(row('TOTAL', total, 1), [], head(['PF', 'DOCTOR', 'AMOUNT', 'STATUS', 'LOCAL REF. NO.', 'DATE', 'DESTINATION BANK', 'DESTINATION ACCOUNT NO.', 'BANK STATUS']));
  for (const l of [...lines.values()].sort((x, y) => x.department.localeCompare(y.department) || x.doctor.localeCompare(y.doctor))) {
    const p = b.payments.find((x) => x.doctor_id === l.doctor_id);
    rows.push([[l.department, 0], [l.doctor, 0], num(l.net), ...[states[l.pay_state], l.pay_ref, l.bank_date, p.bank, p.account_no, l.bank_status].map((v) => [v, 0])]);
  }
  return writeXlsx('SUMMARY', rows, [24, 34, 16, 16, 20, 16, 34, 24, 34]);
}
/** A made-up bank result for the newest approved batch: the first one fails and the last is pending, then a second one settles them. */
function sampleResult() {
  const s = load(), b = s.batches.filter((x) => x.status === 'approved').at(-1);
  if (!b) throw new UserError('Approve a batch first.');
  const d = details(s, b), groups = new Map(), first = d.bank.unpaid === d.totals.net, line = (v) => v.map((x) => `"${x}"`).join(',');
  const rows = (s.results ?? []).filter((r) => r.batch_id === b.id && r.state === 'pending').map((r) => [r.ref, '', '0000000000001', r.amount / 100, r.account_no, r.date, 'Posted / Processed', '']);
  for (const a of d.apvs) if (!a.pay_state || a.pay_state === 'failed') { const k = `${a.doctor_id}|${a.department}`; groups.set(k, { ...a, net: (groups.get(k)?.net ?? 0) + a.net }); }
  [...groups.values()].forEach((g, i, all) => rows.push([`PN-TEST-${b.id}-${(s.results?.length ?? 0) + i + 1}`, '', '0000000000001', (g.net / 100).toFixed(2), d.payments.find((p) => p.doctor_id === g.doctor_id).account_no, localDay(new Date()),
    first && all.length > 1 && i === 0 ? 'Posted / Invalid Destination Account Number' : first && all.length > 1 && i === all.length - 1 ? 'Pending for Verification/Approval' : 'Posted / Processed', `PF ${g.department}`]));
  return new File([[line(['Local Ref. No.', 'Batch No', 'Funding Account No.', 'Amount', 'Destination Account No.', 'Date Created', 'Status', 'Reason']), ...rows.map(line)].join('\n')], 'sample-bank-result.csv');
}

function details(s, b) {
  const frozen = !OPEN.includes(b.status), pay = new Map();
  if (frozen) for (const p of s.payments) if (p.batch_id === b.id) pay.set(p.doctor_id, p);
  const apvs = s.apvs.filter((a) => a.batch_id === b.id).map((a) => {
    const d = s.doctors.find((x) => x.id === a.doctor_id);
    if (!pay.has(d.id)) pay.set(d.id, { doctor_id: d.id, doctor: d.name, tin: d.tin, account_no: d.account_no, account_name: d.account_name || withoutTitle(d.name), bank: d.bank ?? '', needs_rate: false, rate_bp: d.rate_bp, gross: 0, tax: 0, deductions: 0, net: 0 });
    const p = pay.get(d.id), rate = a.taxed ? 0 : p.rate_bp; // some amounts are already after tax
    if (!a.taxed) p.needs_rate = true;
    const c = rate == null ? { tax: null, net: null } : compute(a.gross, rate, a.deductions);
    if (!frozen) {
      p.gross += a.gross; p.deductions += a.deductions;
      if (c.tax == null || p.tax == null) p.tax = p.net = null; else { p.tax += c.tax; p.net += c.net; }
    }
    const x = (s.results ?? []).find((q) => q.id === a.result_id);
    return { ...a, ...c, doctor: p.doctor, rate_bp: p.rate_bp, pay_state: x?.state ?? '', pay_ref: x?.ref ?? '', bank_date: x?.date ?? '', bank_status: x?.status ?? '' };
  }).sort((x, y) => x.doctor.localeCompare(y.doctor) || x.apv_date.localeCompare(y.apv_date) || x.apv_no.localeCompare(y.apv_no));
  const payments = [...pay.values()].sort((x, y) => x.doctor.localeCompare(y.doctor)), problems = [], totals = { gross: 0, tax: 0, deductions: 0, net: 0 };
  for (const p of payments) {
    for (const k of Object.keys(totals)) totals[k] = totals[k] == null || p[k] == null ? null : totals[k] + p[k];
    const say = (problem) => !frozen && problems.push({ doctor_id: p.doctor_id, doctor: p.doctor, problem });
    if (p.needs_rate && p.rate_bp == null) say('No tax rate');
    if (!p.account_no) say('No bank account number');
    if (!p.bank) say('No bank');
    if (p.net != null && p.net <= 0) say('Nothing left to pay after deductions');
  }
  const events = s.events.filter((e) => e.batch_id === b.id).reverse().map((e) => ({ ...e, user: PEOPLE.find((p) => p.id === e.user_id).name }));
  const bank = { paid: 0, pending: 0, failed: 0, unpaid: 0 };
  if (b.status === 'approved') for (const a of apvs) bank[a.pay_state || 'unpaid'] += a.net;
  const doubles = (s.results ?? []).filter((q) => q.batch_id === b.id && q.state === 'paid' && !apvs.some((a) => a.result_id === q.id)).map((q) => ({ ref: q.ref, amount: q.amount, doctor: pay.get(q.doctor_id).doctor }));
  return { ...b, apvs, payments, problems, totals, bank, doubles, events, can_approve: b.status === 'generated' && me.role !== 'preparer' && !contributed(s, b) };
}
function review(s, sheets, columns) {
  const { rows } = sheets[0], sum = sheets.length > 1 ? parseSummary(sheets) : null, m = matchColumns(rows, APV_FIELDS, columns);
  if (sum) m.missing = [];
  const items = sum?.items ?? (m.missing.length ? [] : parseApvs(rows, m)), seen = new Map();
  for (const it of items) {
    const d = s.doctors.find((x) => x.name_key === nameKey(it.doctor));
    if (!d) { if (it.doctor) { it.problems.push('Doctor isn’t in the list'); it.unknown = true; it.doctor = withoutRole(it.doctor); } continue; }
    it.doctor_id = d.id; it.doctor = d.name;
    if (!it.apv_no) continue;
    const no = it.apv_no.toLowerCase(), key = `${no}|${d.id}`, prior = s.apvs.find((a) => a.doctor_id === d.id && a.apv_no.toLowerCase() === no);
    if (prior) it.problems.push(`Already in ${findBatch(s, prior.batch_id).code}`);
    else if (seen.has(key)) it.problems.push(`Same APV as row ${seen.get(key)}`);
    else seen.set(key, it.row);
  }
  return { ...m, items, tabs: sum?.tabs ?? null, skipped: sum?.skipped ?? [], report_total: sum ? sum.report_total : reportTotal(rows, m), fields: Object.entries(APV_FIELDS).map(([key, f]) => ({ key, label: f.label, required: !!f.required })) };
}

/** Each call works on its own copy of the data, saved only if nothing went wrong. */
async function call(method, path, body) {
  const [route, search = ''] = path.split('?'), query = new URLSearchParams(search);
  if (route === '/session') return { user: me, setup: false };
  if (route === '/users') return [];
  const sheets = body instanceof Blob ? await readSheets(body, query.get('filename') ?? '') : null;
  const b = body ? (sheets ? body : JSON.parse(JSON.stringify(body))) : {}, s = load();
  const prepare = () => { if (me.role === 'approver') throw new UserError('The director can’t do this. Switch to the preparer.'); };
  const same = (batch) => { if (b.revision !== batch.revision) throw new UserError('This batch changed while you were viewing it. Check it again.'); };
  const [, kind, id, action] = route.split('/');
  const run = () => {
    if (route === '/batches') return [...s.batches].reverse().map((x) => {
      const d = details(s, x);
      return { id: x.id, code: x.code, status: x.status, pay_date: x.pay_date, apvs: d.apvs.length, doctors: d.payments.length, departments: [...new Set(d.apvs.map((a) => a.department))], totals: d.totals, bank: d.bank, problems: d.problems.length };
    });
    if (route === '/departments') return s.departments;
    if (route === '/settings') return { layout: s.layout ?? DEFAULT_LAYOUT, fields: BANK_FIELDS };
    if (kind === 'batches' && method === 'GET') return details(s, findBatch(s, id));
    if (method === 'GET' && route === '/doctors') return [...s.doctors].sort((x, y) => x.name.localeCompare(y.name));
    if (kind === 'batches' && (action === 'approve' || action === 'return')) {
      if (me.role === 'preparer') throw new UserError('A preparer can’t do this. Switch to the director.');
      const x = findBatch(s, id, ['generated']); same(x);
      if (action === 'return') { x.return_reason = text(b.reason, 'A reason', 500, true); x.status = 'returned'; log(s, 'returned', x.id, x.return_reason); }
      else {
        if (contributed(s, x)) throw new UserError('You helped prepare this batch, so someone else needs to approve it.');
        x.status = 'approved'; log(s, 'approved', x.id);
      }
      x.revision++; return {};
    }
    prepare();
    if (route === '/import/preview') return review(s, sheets, JSON.parse(query.get('columns') || '{}'));
    if (route === '/import') {
      const department = text(query.get('department'), 'Department', 80), r = review(s, sheets, JSON.parse(query.get('columns') || '{}')), ready = r.items.filter((i) => !i.problems.length);
      if (!r.tabs && !department) throw new UserError('Department is required.');
      if (!ready.length) throw new UserError('No rows are ready to import.');
      if (String(ready.length) !== query.get('expected')) throw new UserError('Some rows changed since you reviewed them. Review the file again.');
      const dept = (n) => s.departments.find((d) => d.toLowerCase() === n.toLowerCase()) ?? (s.departments.push(n), n);
      let x;
      if (query.get('batch')) x = findBatch(s, query.get('batch'), OPEN);
      else {
        s.batchNo = (s.batchNo ?? 0) + 1;
        x = { id: s.batchNo, code: `PF-${new Date().getFullYear()}-${String(s.batchNo).padStart(4, '0')}`, status: 'draft', pay_date: '', return_reason: '', layout: null, revision: 0, created_at: now() };
        s.batches.push(x); log(s, 'created', x.id);
      }
      for (const i of ready) s.apvs.push({ id: s.next++, batch_id: x.id, department: dept(i.department ?? department), taxed: i.taxed ?? 0, doctor_id: i.doctor_id, apv_no: i.apv_no, apv_date: i.apv_date, particulars: i.particulars, gross: i.gross, deductions: i.deductions });
      log(s, 'imported', x.id, `${ready.length} from ${r.tabs ? `${new Set(ready.map((i) => i.department)).size} departments` : department} (${query.get('filename')})`); x.revision++;
      return { batch: x.id, imported: ready.length };
    }
    if (route === '/doctors/names') {
      const names = b.names.filter((n) => { const d = doctorInput({ name: n }); if (s.doctors.some((x) => x.name_key === d.name_key)) return false; saveDoctor(s, { name: n }); return true; });
      return { added: names.length };
    }
    if (route === '/bank/preview') return reviewResults(s, sheets);
    if (route === '/bank/import') return importResults(s, sheets, query);
    if (route === '/doctors/tracker') return reviewTracker(sheets, s.doctors);
    if (route === '/doctors/accounts') return saveAccounts(s, b.items);
    if (route === '/doctors/import') {
      if (readTracker(sheets)) throw new UserError('This is a payment tracker. Review its accounts before saving them.');
      return importDoctors(s, sheets[0].rows);
    }
    if (kind === 'doctors') { saveDoctor(s, b, id ? +id : undefined); return {}; }
    if (kind === 'apvs') {
      const a = s.apvs.find((x) => x.id === +id);
      if (!a) throw new UserError('This APV is no longer in the batch.');
      const x = findBatch(s, a.batch_id, OPEN);
      if (method === 'DELETE') { s.apvs = s.apvs.filter((y) => y !== a); log(s, 'edited', x.id, `Removed APV ${a.apv_no}`); }
      else {
        const d = b.deductions === '' ? 0 : toCentavos(b.deductions);
        if (d === null) throw new UserError('Enter deductions as an amount, such as 1,500.00.');
        log(s, 'edited', x.id, `APV ${a.apv_no}: deductions ${(a.deductions / 100).toFixed(2)} to ${(d / 100).toFixed(2)}`); a.deductions = d;
      }
      x.revision++; return {};
    }
    if (kind === 'batches' && method === 'DELETE') {
      const x = findBatch(s, id, OPEN);
      s.batches = s.batches.filter((y) => y !== x); s.apvs = s.apvs.filter((a) => a.batch_id !== x.id); s.payments = s.payments.filter((p) => p.batch_id !== x.id);
      log(s, 'deleted', x.id, x.code); return {};
    }
    if (action === 'generate') {
      const x = findBatch(s, id, OPEN), date = localDay(new Date()); same(x);
      const d = details(s, x);
      if (!d.payments.length) throw new UserError('Import at least one APV first.');
      if (d.problems.length) throw new UserError(`${d.problems[0].doctor}: ${d.problems[0].problem.toLowerCase()}. Fix every problem before sending for approval.`);
      if (!(s.layout ?? DEFAULT_LAYOUT).columns.some((c) => c.field === 'bank') && d.payments.some((p) => !/security bank/i.test(p.bank))) throw new UserError('Some doctors are paid through other banks, but the payment list has no Destination bank column. An administrator can add it in Settings.');
      s.payments = [...s.payments.filter((p) => p.batch_id !== x.id), ...d.payments.map((p) => ({ ...p, batch_id: x.id }))];
      Object.assign(x, { status: 'generated', pay_date: date, return_reason: '', layout: s.layout ?? DEFAULT_LAYOUT }); x.revision++;
      log(s, 'sent for approval', x.id, `Net ${(d.totals.net / 100).toFixed(2)}`); return {};
    }
    if (action === 'reopen') { const x = findBatch(s, id, ['generated']); x.status = 'draft'; x.revision++; log(s, 'reopened', x.id); return {}; }
    if (route === '/settings/layout') {
      if (me.role !== 'admin') throw new UserError('Switch to the administrator to change this.');
      const sheet = text(b.sheet, 'Sheet name', 31, true);
      if (/[\\/*?:[\]]|^'|'$/.test(sheet)) throw new UserError('The sheet name contains a character Excel doesn’t allow.');
      if (!b.columns.length || b.columns.length > 30) throw new UserError('Add between 1 and 30 columns.');
      for (const f of ['account_no', 'amount']) if (!b.columns.some((c) => c.field === f)) throw new UserError(`The file needs a column for ${BANK_FIELDS[f].toLowerCase()}.`);
      s.layout = { sheet, headings: !!b.headings, columns: b.columns.map((c) => ({ heading: text(c.heading, 'Heading', 80), field: c.field })) };
      log(s, 'bank layout changed'); return {};
    }
    throw new UserError('Not found.');
  };
  const out = run();
  if (method !== 'GET' && route !== '/import/preview') save(s);
  return out;
}

async function download(id, kind) {
  const s = load(), b = findBatch(s, id, ['generated', 'approved']), ok = b.status === 'approved';
  const sum = kind === 'summary', data = sum ? summaryFile(details(s, b)) : bankFile(b, details(s, b).payments, b.layout), filename = sum ? `PF_SUMMARY_${b.code}.xlsx` : `${ok ? '' : 'NOT-APPROVED_'}SB_${b.code}.xlsx`;
  if (window.claude?.use) { // opened from its claude.ai link, where pages can't start a download themselves
    const d = await window.claude.use('downloads');
    if (!d) throw new Error('This view can’t save files. Download the test page and open it on your computer instead.');
    try { await d.save({ filename, data }); } catch { throw new Error('The file wasn’t saved.'); }
  } else {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: filename });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  if (sum) return;
  log(s, 'downloaded', b.id, ok ? 'Approved file' : 'Unapproved copy'); save(s);
}

window.qaLocal = {
  call, download, people: PEOPLE,
  be: (id) => { me = PEOPLE.find((p) => p.id === +id); },
  reset: () => { memory = null; try { localStorage.removeItem(KEY); } catch { /* nothing saved */ } },
  result: sampleResult,
  tracker: () => sampleFile('payment-tracker.xlsx'),
  samples: [['Monthly summary', 'pf-summary.xlsx'], ['Cash PF', 'apv-cash-pf.csv'], ['Radiology', 'apv-radiology.csv'], ['Surgery', 'apv-surgery.csv']].map(([dept, name]) => ({ dept, file: () => sampleFile(name) })),
};
}

import ExcelJS from 'exceljs';
import { toCentavos } from './money.js';

export class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export const APV_FIELDS = {
  apv_no: { label: 'APV number', required: true, names: ['apv no', 'apv number', 'apv', 'apv #', 'voucher no', 'voucher number'] },
  apv_date: { label: 'Date', names: ['date', 'apv date', 'voucher date'] },
  doctor: { label: 'Doctor', required: true, names: ['doctor', 'doctor name', 'physician', 'physician name', 'payee', 'name of doctor', 'name'] },
  gross: { label: 'Gross PF', required: true, names: ['gross pf', 'gross', 'pf', 'pf amount', 'professional fee', 'gross amount', 'amount'] },
  deductions: { label: 'Other deductions', names: ['other deductions', 'deductions', 'deduction', 'less'] },
  particulars: { label: 'Particulars', names: ['particulars', 'patient', 'patient name', 'description', 'remarks'] },
};
export const DOCTOR_FIELDS = {
  name: { label: 'Doctor', required: true, names: ['doctor', 'doctor name', 'name', 'physician', 'payee'] },
  tin: { label: 'TIN', names: ['tin', 'tin no'] },
  rate: { label: 'Tax rate', names: ['tax rate', 'tax rate %', 'rate', 'ewt', 'ewt rate', 'withholding tax rate'] },
  account_no: { label: 'Account number', names: ['account no', 'account number', 'acct no', 'bank account', 'sb account no'] },
  account_name: { label: 'Account name', names: ['account name', 'acct name'] },
};

const norm = (s) => String(s ?? '').toLowerCase().replace(/[._:()]/g, ' ').replace(/\s+/g, ' ').trim();

function cellValue(cell) {
  let v = cell.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('error' in v) return '#ERROR';
    if ('result' in v) v = v.result;
    else if ('formula' in v || 'sharedFormula' in v) return '#ERROR'; // formula with no saved result
    else if (v.richText) v = v.richText.map((t) => t.text).join('');
    else if ('text' in v) v = v.text?.richText ? v.text.richText.map((t) => t.text).join('') : v.text;
    if (v && typeof v === 'object' && v.error) return '#ERROR';
  }
  if (v instanceof Date) return Number.isNaN(+v) ? '#ERROR' : v.toISOString().slice(0, 10);
  if (typeof v === 'number') {
    // A percent-formatted 0.1 is what the person sees as 10%.
    if (/%/.test(cell.numFmt || '')) return `${Number((v * 100).toFixed(2))}%`;
    return v;
  }
  return v == null ? '' : String(v).trim();
}

export function parseCsv(text) {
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

/** Read the first sheet that has data as rows of plain values. rows[i] is spreadsheet row i + 1. */
export async function readRows(buffer, filename) {
  if (!buffer?.length) throw new UserError('This file is empty.');
  if (/\.csv$/i.test(filename)) return parseCsv(new TextDecoder().decode(buffer));
  if (!/\.xlsx$/i.test(filename)) throw new UserError('Use an .xlsx or .csv file. For an older .xls file, choose Save As in Excel and pick .xlsx.');
  const book = new ExcelJS.Workbook();
  try { await book.xlsx.load(buffer); } catch { throw new UserError('This Excel file can’t be opened. Save it again in Excel and retry.'); }
  const sheet = book.worksheets.find((s) => s.state === 'visible' && s.actualRowCount > 0);
  if (!sheet) throw new UserError('This workbook has no rows.');
  if (sheet.rowCount > 20000) throw new UserError('This sheet has more than 20,000 rows. Split it into smaller files.');
  const rows = Array.from({ length: sheet.rowCount }, () => []);
  sheet.eachRow((r, n) => r.eachCell((c, k) => { rows[n - 1][k - 1] = cellValue(c); }));
  return rows.map((r) => Array.from(r, (v) => v ?? ''));
}

/** Find the heading row and match columns to fields. `chosen` overrides guesses: { field: columnIndex | null }. */
export function matchColumns(rows, fields, chosen = {}) {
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
  const map = guess(rows[best] ?? []);
  for (const key of Object.keys(fields)) {
    if (!(key in chosen)) continue;
    if (Number.isInteger(chosen[key]) && chosen[key] >= 0) map[key] = chosen[key]; else delete map[key];
  }
  const headings = Array.from(rows[best] ?? [], (h, i) => String(h || `Column ${i + 1}`));
  const missing = Object.entries(fields).filter(([k, f]) => f.required && !(k in map)).map(([, f]) => f.label);
  return { headerRow: best, headings, map, missing };
}

/** "Dr. Maria Santos, MD" and "SANTOS, MARIA" are the same person. */
export function nameKey(name) {
  return String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/\bM\.\s?D\b\.?/g, ' ').replace(/[^A-Z0-9]+/g, ' ').split(' ')
    .filter((w) => w && !['DR', 'DRA', 'MD'].includes(w)).sort().join(' ');
}

/** ISO dates pass through; text dates are read month first. Returns '' for blank, null if unreadable. */
export function toDate(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  let m, y, mo, d;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [, y, mo, d] = m;
  else if ((m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/))) [, mo, d, y] = m;
  else return null;
  const dt = new Date(Date.UTC(+y, mo - 1, +d));
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === +d ? dt.toISOString().slice(0, 10) : null;
}

/** Turn sheet rows into APV rows, each with its own list of problems. */
export function parseApvs(rows, match) {
  const out = [];
  for (let i = match.headerRow + 1; i < rows.length; i++) {
    const at = (f) => (f in match.map ? rows[i][match.map[f]] ?? '' : '');
    const apv_no = String(at('apv_no')).trim(), doctor = String(at('doctor')).trim();
    if (!rows[i].some((v) => v !== '')) continue;
    // Totals and signature lines have neither an APV number nor a doctor to pay.
    if (!apv_no && (!doctor || /^(grand |sub)?\s*total/i.test(doctor))) {
      if (toCentavos(at('gross')) && !rows[i].some((v) => /total/i.test(String(v))))
        out.push({ row: i + 1, apv_no, doctor, gross: toCentavos(at('gross')), deductions: 0, apv_date: '', particulars: '', problems: ['No APV number or doctor'] });
      continue;
    }
    if (/^(grand |sub)?\s*total\b/i.test(apv_no)) continue;
    const problems = [];
    const gross = toCentavos(at('gross'));
    const rawDed = at('deductions');
    const deductions = rawDed === '' || rawDed === '-' ? 0 : toCentavos(rawDed);
    const apv_date = toDate(at('apv_date'));
    if (!apv_no || apv_no === '#ERROR') problems.push('No APV number');
    if (!doctor || doctor === '#ERROR') problems.push('No doctor');
    if (!gross) problems.push('Gross PF isn’t a valid amount');
    if (deductions === null) problems.push('Deductions isn’t a valid amount');
    if (apv_date === null) problems.push('Date isn’t readable');
    out.push({ row: i + 1, apv_no, doctor, gross, deductions, apv_date: apv_date ?? '', particulars: String(at('particulars')), problems });
  }
  return out;
}

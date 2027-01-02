// ---- small helpers ----
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const out = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(out).join('') : v === false || v == null ? '' : esc(v));
const html = (parts, ...vals) => new Safe(parts.reduce((s, p, i) => s + p + (i < vals.length ? out(vals[i]) : ''), ''));
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const pesoFmt = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (c) => (c == null ? '–' : pesoFmt.format(c / 100));
const pct = (bp) => (bp == null ? '–' : `${bp / 100}%`);
const day = (s) => (s ? new Date(`${s}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '–');
const when = (s) => new Date(s).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const plural = (n, w, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10); };

const icons = {
  start: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  import: '<path d="M12 4v11m-4-4 4 4 4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  compute: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 7h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01"/>',
  summary: '<path d="M4 20V4M4 20h16M8.5 16v-4M13 16V8M17.5 16v-6"/>',
  bank: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M10 4v16"/>',
  approval: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5.5-6.5"/>',
  doctors: '<circle cx="12" cy="8" r="4"/><path d="M4 20c.8-4 4-6 8-6s7.200 2 8 6"/>',
  options: '<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/>',
  minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  side: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
};
const icon = (n) => new Safe(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${icons[n]}</svg>`);

let user = null, renderId = 0;
const local = window.qaLocal; // set only in the browser-only test version (demo/)
const canPrepare = () => user.role !== 'approver', canApprove = () => user.role !== 'preparer';

async function api(method, path, body) {
  const raw = body instanceof Blob;
  if (raw && body.size > 5 * 1024 * 1024) throw new Error('This file is larger than 5 MB. Split it into smaller files.');
  if (local) return local.call(method, path, body);
  let r;
  try {
    r = await fetch(`api.php${path}`, { method, body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      headers: body === undefined ? {} : { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' } });
  } catch { throw new Error('Quick Accounts can’t be reached. Check your connection and try again.'); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && user) { user = null; $('#sheet').close(); boot(); }
  if (!r.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), Math.max(4000, msg.length * 70));
}
/** Run an action from a button, blocking double clicks and reporting errors. */
const act = (btn, fn) => btn?.addEventListener('click', async () => {
  btn.disabled = true;
  try { await fn(); } catch (e) { toast(e.message); } finally { btn.disabled = false; }
});
function sheet({ title, body, action, danger, submit }) {
  const d = $('#sheet');
  d.innerHTML = html`<form><h2 id="sheet-title">${title}</h2>${body}<p class="err" role="alert"></p>
    <div class="actions"><button type="button" data-cancel>Cancel</button><button class="${danger ? 'danger' : 'primary'}">${action}</button></div></form>`;
  $('[data-cancel]', d).onclick = () => d.close();
  $('form', d).onsubmit = async (e) => {
    e.preventDefault();
    const b = $('.actions button:last-child', d);
    b.disabled = true; $('.err', d).textContent = '';
    try { await submit(Object.fromEntries(new FormData(e.target))); d.close(); } catch (x) { $('.err', d).textContent = x.message; } finally { b.disabled = false; }
  };
  d.showModal();
}

// ---- sign in ----
async function boot() {
  let s;
  try { s = await api('GET', '/session'); } catch (e) { $('#root').innerHTML = html`<div class="auth"><p>${e.message}</p></div>`; return; }
  if (s.user) { user = s.user; shell(); return route(); }
  document.title = 'Quick Accounts';
  $('#root').innerHTML = html`<div class="auth"><form>
    <header><img src="icon.svg" alt=""><h1>Quick Accounts</h1><p class="dim">${s.setup ? 'Create the first administrator account to get started.' : 'Doctors’ professional fee payments'}</p></header>
    ${s.setup && html`<label class="f">Your name<input name="name" autocomplete="name" required></label>`}
    <label class="f">Username<input name="username" autocomplete="username" autocapitalize="none" required></label>
    <label class="f">Password<input name="password" type="password" autocomplete="${s.setup ? 'new-password' : 'current-password'}" required>${s.setup && html`<small>At least 8 characters or numbers</small>`}</label>
    <p class="err" role="alert"></p><button class="primary">${s.setup ? 'Create Account' : 'Sign In'}</button></form></div>`;
  $('.auth form').onsubmit = async (e) => {
    e.preventDefault();
    const b = $('button', e.target); b.disabled = true;
    try { await api('POST', s.setup ? '/setup' : '/login', Object.fromEntries(new FormData(e.target))); await boot(); }
    catch (x) { $('.err', e.target).textContent = x.message; b.disabled = false; }
  };
  $('.auth input').focus();
}

// ---- shell ----
const FLOW = [
  ['import', 'Import APV', 'Add each department’s APV file'],
  ['compute', 'Auto Compute', 'Tax and net PF for each doctor'],
  ['approval', 'Director Approval', 'The director approves or returns the PF'],
  ['bank', 'Security Bank', 'Pay by hand, then import the bank’s result'],
  ['summary', 'Summary', 'What was paid, by department'],
];
const ROLES = { admin: 'Administrator', preparer: 'Preparer', approver: 'Director' };
function shell() {
  const link = ([k, l]) => html`<a class="nav" href="#${k}" data-nav="${k}">${icon(k)}${l}<span class="n"></span></a>`;
  $('#root').innerHTML = html`<div class="shell"><nav class="side" id="side" aria-label="Main">
      <div class="brand"><img src="icon.svg" alt="">Quick Accounts</div>
      ${link(['start', 'Start'])}<div class="group">PF payment</div>${FLOW.map(link)}
      <div class="group">Manage</div>${link(['doctors', 'Doctors'])}${user.role === 'admin' && link(['options', 'Settings'])}
      ${local ? html`<div class="me test"><p class="dim">Test version. Data stays in this browser, so use made-up data only.</p><label class="f">Testing as<select id="who">${local.people.map((p) => html`<option value="${p.id}" ${p.id === user.id && 'selected'}>${ROLES[p.role]}</option>`)}</select></label><button id="reset">Reset Test Data</button></div>` : html`<div class="me"><div><b>${user.name}</b><br><span class="dim">${ROLES[user.role]}</span></div><button class="plain" id="out">Sign Out</button></div>`}
    </nav><div class="scrim"></div><main tabindex="-1"></main></div>`;
  act($('#out'), async () => { await api('POST', '/logout', {}); user = null; location.hash = ''; boot(); });
  $('.scrim').onclick = closeSide;
  if (!local) return;
  $('#who').onchange = (e) => { local.be(e.target.value); boot(); };
  $('#reset').onclick = () => sheet({ title: 'Reset test data?', body: html`<p>All batches are removed and the sample doctors come back.</p>`, action: 'Reset', danger: true, submit: async () => { local.reset(); location.hash = '#start'; route(); } });
  $('main').addEventListener('click', (e) => {
    const a = e.target.closest('a[download]');
    if (!a) return;
    e.preventDefault();
    local.download(+a.getAttribute('href').split('/')[2], a.getAttribute('href').split('/')[3]).catch((x) => toast(x.message));
  });
}
const narrow = matchMedia('(max-width: 860px)');
function syncToggle() {
  const s = $('.shell'), b = $('#toggle');
  if (b) b.setAttribute('aria-expanded', narrow.matches ? s.classList.contains('open') : !s.classList.contains('closed'));
}
function closeSide() { $('.shell')?.classList.remove('open'); syncToggle(); }
narrow.addEventListener('change', closeSide);
addEventListener('scroll', () => document.documentElement.classList.toggle('scrolled', scrollY > 6), { passive: true });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('.shell.open')) { closeSide(); $('#toggle').focus(); } });

function page(title, body, actions) {
  document.title = `${title} – Quick Accounts`;
  $('main').innerHTML = html`<div class="bar"><button class="icon" id="toggle" aria-label="Sidebar" aria-controls="side">${icon('side')}</button><h1>${title}</h1><div class="end">${actions}</div></div><div class="stack">${body}</div>`;
  $('#toggle').onclick = () => {
    $('.shell').classList.toggle(narrow.matches ? 'open' : 'closed'); syncToggle();
    if ($('.shell').classList.contains('open')) $('.side a').focus();
  };
  syncToggle();
}
const STATUS = { draft: ['Draft', ''], returned: ['Returned', 'red'], generated: ['Waiting for approval', 'orange'], approved: ['Approved', 'green'] };
const badge = (s) => html`<span class="badge ${STATUS[s][1]}">${STATUS[s][0]}</span>`;
const empty = (title, text, action) => html`<div class="panel empty"><h2>${title}</h2><p>${text}</p>${action}</div>`;
const importBtn = () => canPrepare() && html`<a class="btn primary" href="#import">Import APV</a>`;
const summary = (t) => html`<dl class="panel sum">${[['PF amount', t.gross], ['Withholding tax', t.tax], ['Other deductions', t.deductions], ['Net to pay', t.net]].map(([k, v]) => html`<div><dt>${k}</dt><dd>${v == null ? '–' : `₱${money(v)}`}</dd></div>`)}</dl>`;
const history = (events) => html`<section class="panel"><header><h2>History</h2></header><ul class="log">${events.map((e) => html`<li><span>${e.action[0].toUpperCase() + e.action.slice(1)} by ${e.user}${e.detail && html` <span class="dim">· ${e.detail}</span>`}</span><span class="dim nowrap">${when(e.at)}</span></li>`)}</ul></section>`;
const paymentTable = (b) => html`<section class="panel"><header><h2>Payments</h2><span class="dim">${plural(b.payments.length, 'doctor')}</span></header><div class="scroll"><table>
  <thead><tr><th class="who">Doctor<th>Account number<th>Bank<th>Account name<th class="num">PF amount<th class="num">Tax<th class="num">Deductions<th class="num">Net</tr></thead>
  <tbody>${b.payments.map((p) => html`<tr><td>${p.doctor}<td class="nowrap">${p.account_no || html`<span class="badge red">Missing</span>`}<td>${p.bank || html`<span class="badge red">Missing</span>`}<td>${p.account_name}<td class="num">${money(p.gross)}<td class="num">${money(p.tax)}<td class="num">${money(p.deductions)}<td class="num">${money(p.net)}</tr>`)}</tbody>
  <tfoot><tr><td colspan="4">Total<td class="num">${money(b.totals.gross)}<td class="num">${money(b.totals.tax)}<td class="num">${money(b.totals.deductions)}<td class="num">${money(b.totals.net)}</tr></tfoot></table></div></section>`;

/** Every patient, grouped under the doctor being paid. */
function apvTable(b, edit) {
  const groups = b.payments.map((p) => ({ p, apvs: b.apvs.filter((a) => a.doctor_id === p.doctor_id) }));
  const patients = groups.some((g) => g.apvs.some((a) => a.particulars)); // a monthly summary names none
  return html`<div class="scroll"><table><thead><tr>${patients && html`<th>Patient`}<th>APV number<th>Date<th>Department<th class="num">PF amount<th class="num">Rate<th class="num">Tax<th class="num">Deductions<th class="num">Net${edit && html`<th><span class="dim">Remove</span>`}</tr></thead>
    ${groups.map(({ p, apvs }) => html`<tbody><tr class="grp"><th scope="rowgroup" colspan="${patients ? 4 : 3}">${p.doctor} <span class="dim">${apvs.some((a) => a.particulars) ? plural(new Set(apvs.map((a) => a.particulars || a.apv_no)).size, 'patient') : plural(apvs.length, 'line')}</span></th><td class="num">${money(p.gross)}<td class="num">${apvs.every((a) => a.taxed) ? '' : pct(p.rate_bp)}<td class="num">${money(p.tax)}<td class="num">${money(p.deductions)}<td class="num">${money(p.net)}${edit && html`<td>`}</tr>
      ${apvs.map((a) => html`<tr>${patients && html`<td>${a.particulars || '–'}`}<td>${a.apv_no}<td class="nowrap">${day(a.apv_date)}<td>${a.department}<td class="num">${money(a.gross)}<td class="num">${a.taxed ? 'After tax' : pct(a.rate_bp)}<td class="num">${money(a.tax)}<td class="num">${edit ? html`<input class="num" inputmode="decimal" data-ded="${a.id}" value="${money(a.deductions)}" aria-label="Deductions for APV ${a.apv_no}, ${p.doctor}">` : money(a.deductions)}<td class="num">${money(a.net)}${edit && html`<td><button class="remove" data-rm="${a.id}" data-no="${a.apv_no}" aria-label="Remove APV ${a.apv_no}, ${p.doctor}" title="Remove">${icon('minus')}</button>`}</tr>`)}</tbody>`)}</table></div>`;
}

/** Load the batch in the address, or the most relevant one for this step. */
async function pickBatch(step, id, statuses) {
  const list = await api('GET', '/batches');
  const chosen = id ? list.find((b) => b.id === +id) : list.find((b) => statuses.includes(b.status)) ?? list[0];
  if (!chosen && !id) return {};
  return { batch: await api('GET', `/batches/${id || chosen.id}`),
    picker: html`<select id="pick" aria-label="Batch" data-step="${step}">${list.map((b) => html`<option value="${b.id}" ${b.id === chosen?.id && 'selected'}>${b.code} – ${STATUS[b.status][0]}</option>`)}</select>` };
}
function problemsNote(b) {
  if (!b.problems.length) return false;
  const by = new Map();
  for (const p of b.problems) by.set(p.doctor_id, { ...p, list: [...(by.get(p.doctor_id)?.list ?? []), p.problem.toLowerCase()] });
  const items = [...by.values()];
  const list = html`<ul>${items.map((p) => html`<li>${p.doctor}: ${p.list.join(', ')} ${canPrepare() && p.list.some((x) => x.startsWith('no ')) && html`<button class="plain" data-fix="${p.doctor_id}" aria-label="Edit ${p.doctor}">Edit Doctor</button>`}</li>`)}</ul>`;
  return html`<div class="note red" role="group" aria-label="Problems"><b>${plural(items.length, 'doctor')} to fix before sending for approval</b>
    ${items.length > 5 ? html`<span>Fill them all in at once by importing your doctors list on the <a href="#doctors">Doctors</a> page, or edit them here.</span><details><summary>Show doctors</summary>${list}</details>` : list}</div>`;
}
const returnedNote = (b) => b.status === 'returned' && html`<div class="note red"><b>Returned by the director</b><span>${b.return_reason}</span></div>`;
function bindFixes() {
  $$('[data-fix]').forEach((x) => act(x, async () => doctorSheet((await api('GET', '/doctors')).find((d) => d.id === +x.dataset.fix))));
}

// ---- pages ----
const pages = {
  async start() {
    const list = await api('GET', '/batches');
    const next = (b) => ({ draft: ['compute', 'Compute'], returned: ['compute', 'Correct'], generated: ['approval', canApprove() ? 'Review' : 'View'], approved: b.bank.paid === b.totals.net ? ['summary', 'Summary'] : ['bank', 'Pay'] })[b.status];
    return () => page('Start', html`
      <ol class="flow">${FLOW.map(([k, l, d]) => html`<li><a href="#${k}">${icon(k)}<b>${l}</b><span>${d}</span></a></li>`)}</ol>
      ${list.length ? html`<section class="panel"><header><h2>Batches</h2></header><div class="scroll"><table><thead><tr><th>Batch<th>Status<th>Departments<th class="num">APVs<th class="num">Net to pay<th><span class="dim">Next</span></tr></thead>
        <tbody>${list.map((b) => html`<tr><td class="nowrap"><b>${b.code}</b><td>${b.status === 'approved' && b.bank.paid === b.totals.net ? html`<span class="badge green">Paid</span>` : badge(b.status)}<td>${b.departments.length > 4 ? `${b.departments.length} departments` : b.departments.join(', ') || '–'}<td class="num">${b.apvs}<td class="num">${money(b.totals.net)}<td><a class="btn" href="#${next(b)[0]}-${b.id}" aria-label="${next(b)[1]} ${b.code}">${next(b)[1]}</a></tr>`)}</tbody></table></div></section>`
      : empty('No batches yet', 'Add your doctors with their tax rates and bank accounts, then import an APV file to start a batch.', canPrepare() && html`<a class="btn" href="#doctors">Add Doctors</a>`)}`, importBtn());
  },

  async import(id) {
    if (!canPrepare()) return () => page('Import APV', empty('Only preparers can import', 'Your account approves batches. Open Director Approval to see what’s waiting.', html`<a class="btn" href="#approval">Open Director Approval</a>`));
    const [list, depts] = await Promise.all([api('GET', '/batches'), api('GET', '/departments')]);
    const open = list.filter((b) => ['draft', 'returned'].includes(b.status));
    return () => {
      page('Import APV', html`<section class="panel pad"><div class="fields">
          <label class="f">Department<input id="dept" list="depts" maxlength="80" autocomplete="off"><small>Not needed for a monthly summary file</small></label><datalist id="depts">${depts.map((d) => html`<option value="${d}">`)}</datalist>
          <label class="f">Add to<select id="batch"><option value="">New batch</option>${open.map((b) => html`<option value="${b.id}" ${b.id === +id && 'selected'}>${b.code} (${plural(b.apvs, 'APV')})</option>`)}</select><small>One batch can hold several departments</small></label></div>
        <label class="drop"><input type="file" accept=".xlsx,.csv">${icon('import')}<b id="fname">Choose or drop the APV file</b><span class="dim">Excel (.xlsx) or CSV, up to 5 MB</span></label>
        ${local && html`<div class="row"><span class="dim">No file yet? Try a sample:</span>${local.samples.map((x, i) => html`<button data-sample="${i}">${x.dept}</button>`)}</div>`}</section>
        <div id="preview" class="stack" aria-live="polite"></div>`);
      let file, columns = {}, seq = 0;
      const drop = $('.drop'), input = $('input[type=file]');
      const q = (o) => new URLSearchParams(o).toString();
      const load = async () => {
        const n = ++seq, box = $('#preview');
        $('#fname').textContent = file.name;
        try {
          const r = await api('POST', `/import/preview?${q({ filename: file.name, columns: JSON.stringify(columns) })}`, file);
          if (n === seq && box.isConnected) show(r);
        } catch (e) { if (n === seq) box.innerHTML = html`<div class="note red" role="alert">${e.message}</div>`; }
      };
      reloadPreview = () => file && $('#preview') ? load() : null;
      const take = (f) => { if (f) { file = f; columns = {}; load(); } };
      input.onchange = () => take(input.files[0]);
      $$('[data-sample]').forEach((x) => { x.onclick = () => { const p = local.samples[x.dataset.sample]; $('#dept').value = p.dept; take(p.file()); }; });
      drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave = () => drop.classList.remove('over');
      drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files[0]); };
      function show(r) {
        const ready = r.items.filter((i) => !i.problems.length), bad = r.items.length - ready.length;
        const names = [...new Set(r.items.filter((i) => i.unknown).map((i) => i.doctor))], read = r.items.reduce((s, i) => s + (i.billed ?? 0), 0);
        $('#preview').innerHTML = html`
          ${r.tabs ? html`<div class="note warn"><b>Monthly PF summary with ${plural(r.tabs.length, 'department')}</b><span>Amounts are already after tax, so no tax will be deducted. Don’t also import the detailed reports for the same month, or doctors will be paid twice.</span></div>
            ${r.skipped.length ? html`<div class="note warn"><b>${plural(r.skipped.length, 'tab')} not read</b><span>${r.skipped.join(', ')}. Each needs the headings Payment to, Amount and Remarks.</span></div>` : ''}
            <details class="panel"><summary>Departments</summary><div class="scroll"><table><thead><tr><th>Department<th class="num">Lines<th class="num">Sum of lines<th class="num">Total in file<th class="num">Difference</tr></thead><tbody>${r.tabs.map((t) => html`<tr><td>${t.name}<td class="num">${t.lines}<td class="num">${money(t.sum)}<td class="num">${money(t.total)}<td class="num">${t.total == null ? '–' : money(t.sum - t.total)}</tr>`)}</tbody></table></div></details>` : ''}
          <details class="panel" ${r.tabs && 'hidden'} ${r.missing.length > 0 && 'open'}><summary>Match columns</summary><div class="pad"><div class="fields">${r.fields.map((f) => html`<label class="f">${f.label}${f.required && ' (required)'}<select data-col="${f.key}"><option value="">Not in this file</option>${r.headings.map((h, i) => h && html`<option value="${i}" ${r.map[f.key] === i && 'selected'}>${h}</option>`)}</select></label>`)}</div></div></details>
          ${r.missing.length ? html`<div class="note red">Choose the column for: ${r.missing.join(', ')}.</div>`
          : !r.items.length ? empty('No APVs found', 'This file has headings but no APV rows under them. Check the column matches or choose another file.')
          : html`${names.length > 0 && html`<div class="note warn"><b>${plural(names.length, 'doctor')} not in your list yet</b><span>Add them now, then fill in their bank accounts${r.tabs ? '' : ' and tax rates'} before sending for approval.</span><div><button id="addall">Add ${plural(names.length, 'Doctor')}</button></div></div>`}
            ${r.report_total != null && (r.report_total !== read && Math.abs(r.report_total - read) < 100 ? html`<div class="note">The rows add up to ₱${money(read)}. The file’s total is ₱${money(r.report_total)}, a difference of ${money(Math.abs(read - r.report_total))}, usually from rounding.</div>` : r.report_total === read ? html`<div class="note green">All rows add up to the report’s total of ₱${money(read)}.</div>` : html`<div class="note red">The rows add up to ₱${money(read)}, but the report’s total is ₱${money(r.report_total)}. Check the file before importing.</div>`)}
            <section class="panel"><header><h2>${ready.length} of ${plural(r.items.length, 'row')} ready</h2><button class="primary" id="go" ${!ready.length && 'disabled'}>Import ${plural(ready.length, 'APV')}</button></header>
            ${bad > 0 && html`<p class="pad dim">Rows with a problem won’t be imported. Fix them and import the file again; rows already imported are skipped.</p>`}
            <div class="scroll"><table><thead><tr><th>Row<th>APV number<th>Date<th class="who">Doctor<th>${r.tabs ? 'Department' : 'Patient'}<th class="num">PF to pay<th class="num">Deductions<th>Status</tr></thead><tbody>${r.items.map((i) => html`<tr><td>${i.row}<td>${i.apv_no || '–'}<td class="nowrap">${day(i.apv_date)}<td>${i.doctor || '–'}<td>${i.particulars || i.department || '–'}<td class="num">${money(i.gross)}<td class="num">${money(i.deductions)}<td><div class="row">${i.problems.length ? i.problems.map((p) => html`<span class="badge red">${p}</span>`) : html`<span class="badge green">Ready</span>`}${i.paid > 0 && !i.problems.length && html`<span class="badge">Less ${money(i.paid)} already paid</span>`}${i.unknown && html`<button data-add="${i.doctor}" aria-label="Add ${i.doctor}">Add Doctor</button>`}</div></tr>`)}</tbody>
            <tfoot><tr><td colspan="5">Ready to import<td class="num">${money(ready.reduce((s, i) => s + i.gross, 0))}<td class="num">${money(ready.reduce((s, i) => s + i.deductions, 0))}<td></tr></tfoot></table></div></section>`}`;
        $$('[data-col]').forEach((s) => { s.onchange = () => { columns = Object.fromEntries($$('[data-col]').map((x) => [x.dataset.col, x.value === '' ? null : +x.value])); load(); }; });
        $$('[data-add]').forEach((b) => { b.onclick = () => doctorSheet({ name: b.dataset.add }); });
        act($('#addall'), async () => { const x = await api('POST', '/doctors/names', { names }); toast(`${plural(x.added, 'doctor')} added`); await load(); });
        act($('#go'), async () => {
          const department = $('#dept').value.trim();
          if (!department && !r.tabs) { $('#dept').focus(); throw new Error('Enter the department first.'); }
          const res = await api('POST', `/import?${q({ filename: file.name, columns: JSON.stringify(columns), department, batch: $('#batch').value, expected: ready.length })}`, file);
          toast(`${plural(res.imported, 'APV')} imported and computed`);
          location.hash = `#compute-${res.batch}`;
        });
      }
    };
  },

  async compute(id) {
    const { batch: b, picker } = await pickBatch('compute', id, ['returned', 'draft']);
    if (!b) return () => page('Auto Compute', empty('Nothing to compute', 'Import an APV file and the tax and net PF are worked out for you.', importBtn()));
    const edit = canPrepare() && ['draft', 'returned'].includes(b.status);
    return () => {
      page('Auto Compute', html`<div class="row between"><div class="row"><h2>${b.code}</h2>${badge(b.status)}</div>${edit && html`<div class="row"><button class="plain danger" id="del">Delete Batch</button><a class="btn" href="#import-${b.id}">Add Another Department</a></div>`}</div>
        ${returnedNote(b)}${problemsNote(b)}${summary(b.totals)}
        <section class="panel"><header><h2>Doctors and patients</h2><span class="dim">Net = PF amount − tax − deductions</span></header>${b.apvs.length ? apvTable(b, edit) : html`<p class="pad dim">This batch has no APVs left.</p>`}</section>${history(b.events)}`,
      html`${picker}${edit && b.apvs.length > 0 && html`<button class="primary" id="send" ${b.problems.length > 0 && 'disabled'}>Send for Approval</button>`}${b.status === 'generated' && html`${canPrepare() && html`<button id="reopen">Edit Again</button>`}<a class="btn primary" href="#approval-${b.id}">Go to Approval</a>`}`);
      bindFixes();
      if ($('#send')) $('#send').onclick = () => sheet({ title: `Send ${b.code} for approval?`, body: html`<p>₱${money(b.totals.net)} to ${plural(b.payments.length, 'doctor')}. Amounts and bank details are locked while the director reviews them.</p>`, action: 'Send', submit: async () => { await api('POST', `/batches/${b.id}/generate`, { revision: b.revision }); toast('Sent to the director'); location.hash = `#approval-${b.id}`; } });
      act($('#reopen'), async () => { await api('POST', `/batches/${b.id}/reopen`, {}); await route(true); });
      $$('[data-ded]').forEach((i) => { i.onchange = async () => {
        try { await api('PATCH', `/apvs/${i.dataset.ded}`, { deductions: i.value }); await route(true); } catch (e) { i.value = i.defaultValue; toast(e.message); }
      }; });
      $$('[data-rm]').forEach((x) => { x.onclick = () => sheet({ title: `Remove APV ${x.dataset.no}?`, body: html`<p>It leaves this batch and can be imported again later.</p>`, action: 'Remove', danger: true, submit: async () => { await api('DELETE', `/apvs/${x.dataset.rm}`); route(true); } }); });
      const del = $('#del');
      if (del) del.onclick = () => sheet({ title: `Delete ${b.code}?`, body: html`<p>Its ${plural(b.apvs.length, 'APV')} will be removed. You can’t undo this, but the files can be imported again.</p>`, action: 'Delete', danger: true, submit: async () => { await api('DELETE', `/batches/${b.id}`); location.hash = '#start'; } });
    };
  },

  async approval(id) {
    const { batch: b, picker } = await pickBatch('approval', id, ['generated']);
    if (!b) return () => page('Director Approval', empty('Nothing to approve', 'Batches appear here once they are sent for approval from Auto Compute.'));
    return () => {
      const wait = b.status === 'generated';
      page('Director Approval', html`<div class="row"><h2>${b.code}</h2>${badge(b.status)}</div>
        ${b.status === 'approved' && html`<div class="note green"><b>Approved</b><span>Pay the doctors in Security Bank, then import the bank’s result.</span></div>`}${returnedNote(b)}
        ${b.status === 'draft' && html`<div class="note">This batch isn’t ready for approval. Send it from Auto Compute first.</div>`}
        ${wait && !b.can_approve && html`<div class="note">${canApprove() ? 'You helped prepare this batch, so someone else needs to approve it.' : 'Waiting for the director. Your account prepares batches and can’t approve them.'}</div>`}
        ${summary(b.totals)}${paymentTable(b)}
        <section class="panel"><header><h2>Doctors and patients</h2><span class="dim">${plural(b.apvs.length, 'APV')}</span></header>${apvTable(b, false)}</section>${history(b.events)}`,
      html`${picker}${wait && canApprove() && html`<button id="ret">Return</button>`}${b.can_approve && html`<button class="primary" id="ok">Approve</button>`}${b.status === 'approved' && html`<a class="btn primary" href="#bank-${b.id}">Go to Security Bank</a>`}`);
      const ok = $('#ok'), ret = $('#ret');
      if (ok) ok.onclick = () => sheet({ title: `Approve ${b.code}?`, body: html`<p>₱${money(b.totals.net)} to ${plural(b.payments.length, 'doctor')}. The batch can’t be changed after approval.</p>`, action: 'Approve', submit: async () => { await api('POST', `/batches/${b.id}/approve`, { revision: b.revision }); toast('Batch approved'); stay(); } });
      if (ret) ret.onclick = () => sheet({ title: `Return ${b.code}?`, body: html`<label class="f">What needs to change?<textarea name="reason" rows="3" maxlength="500" required></textarea></label>`, action: 'Return', submit: async (v) => { await api('POST', `/batches/${b.id}/return`, { ...v, revision: b.revision }); toast('Batch returned to the preparer'); stay(); } });
      const stay = () => { if (location.hash === `#approval-${b.id}`) route(); else location.hash = `#approval-${b.id}`; };
    };
  },

  async bank(id) {
    const { batch: b, picker } = await pickBatch('bank', id, ['approved']);
    if (!b || b.status !== 'approved') return () => page('Security Bank', empty('Nothing to pay yet', 'Batches appear here after the director approves them.', html`<a class="btn" href="#approval">Open Director Approval</a>`), picker);
    return () => {
      const rows = payLines(b), left = b.totals.net - b.bank.paid;
      page('Security Bank', html`<div class="row"><h2>${b.code}</h2>${left ? badge(b.status) : html`<span class="badge green">Paid</span>`}</div>
        ${left > 0 && html`<div class="note"><b>Pay these by hand in Security Bank, then import its result</b><span>Send one payment per line, or one total per doctor. The result is matched by account number and amount, so pay the exact amounts shown.</span></div>`}${doublesNote(b)}
        ${bankTotals(b)}
        ${canPrepare() && html`<section class="panel pad"><div class="row between"><div><h2>Security Bank result</h2><p class="dim">The bank’s transaction list with Local Ref. No., Amount, Destination Account No., Date Created and Status</p></div>
          <div class="row">${local && html`<button id="sres">Sample Result</button>`}<button class="primary" id="res">Import Result</button><input type="file" id="resf" accept=".xlsx,.csv" hidden></div></div></section>`}
        <section class="panel"><header><h2>Payments</h2><span class="dim">${plural(rows.length, 'line')}</span></header>${payTable(rows)}</section>`,
      html`${picker}<a class="btn" href="api.php/batches/${b.id}/file" download>Download List</a><a class="btn" href="#summary-${b.id}">Summary</a>`);
      if (!canPrepare()) return;
      const take = async (f) => {
        if (!f) return;
        try { resultReview(await api('POST', `/bank/preview?${new URLSearchParams({ filename: f.name })}`, f), f); } catch (x) { toast(x.message); if ($('#resf')) $('#resf').value = ''; }
      };
      $('#res').onclick = () => $('#resf').click();
      $('#resf').onchange = (e) => take(e.target.files[0]);
      if (local) $('#sres').onclick = () => { try { take(local.result()); } catch (x) { toast(x.message); } };
    };
  },

  async summary(id) {
    const { batch: b, picker } = await pickBatch('summary', id, ['approved']);
    if (!b || b.status !== 'approved') return () => page('Summary', empty('No summary yet', 'The summary is made from an approved batch and Security Bank’s result.', html`<a class="btn" href="#bank">Open Security Bank</a>`), picker);
    return () => {
      const by = new Map();
      for (const a of b.apvs) { const d = by.get(a.department) ?? by.set(a.department, { all: 0, paid: 0, pending: 0, failed: 0, unpaid: 0 }).get(a.department); d.all += a.net; d[a.pay_state || 'unpaid'] += a.net; }
      const cells = (d) => html`<td class="num">${money(d.all)}<td class="num">${money(d.paid)}<td class="num">${money(d.pending)}<td class="num">${money(d.failed)}<td class="num">${money(d.unpaid)}<td class="num">${money(d.all - d.paid)}`;
      const rows = payLines(b), open = rows.filter((r) => r.state !== 'paid');
      page('Summary', html`<div class="row"><h2>${b.code}</h2>${b.bank.paid === b.totals.net ? html`<span class="badge green">Paid</span>` : html`<span class="badge orange">₱${money(b.totals.net - b.bank.paid)} balance</span>`}</div>${doublesNote(b)}${bankTotals(b)}
        <section class="panel"><header><h2>By department</h2></header><div class="scroll"><table><thead><tr><th>PF<th class="num">Amount<th class="num">Paid<th class="num">Pending<th class="num">Failed<th class="num">Not paid yet<th class="num">Balance</tr></thead>
          <tbody>${[...by].sort(([x], [y]) => x.localeCompare(y)).map(([n, d]) => html`<tr><td>${n}${cells(d)}</tr>`)}</tbody><tfoot><tr><td>Total${cells({ all: b.totals.net, ...b.bank })}</tr></tfoot></table></div></section>
        ${open.length > 0 && html`<section class="panel"><header><h2>Still to settle</h2><span class="dim">${plural(open.length, 'line')}</span></header>${payTable(open)}</section>`}
        ${open.length < rows.length && html`<section class="panel"><header><h2>Paid</h2><span class="dim">${plural(rows.length - open.length, 'line')}</span></header>${payTable(rows.filter((r) => r.state === 'paid'))}</section>`}${history(b.events)}`,
      html`${picker}<a class="btn primary" href="api.php/batches/${b.id}/summary" download>Download Summary</a>`);
    };
  },

  async doctors() {
    const list = await api('GET', '/doctors');
    return () => {
      page('Doctors', list.length ? html`<input type="search" id="find" aria-label="Search doctors" placeholder="Search name, TIN or account number"><section class="panel"><div class="scroll"><table><thead><tr><th class="who">Doctor<th>TIN<th class="num">Tax rate<th>Account number<th>Bank<th>Account name${canPrepare() && html`<th><span class="dim">Edit</span>`}</tr></thead>
        <tbody>${list.map((d) => html`<tr data-s="${`${d.name} ${d.tin} ${d.account_no}`.toLowerCase()}"><td>${d.name}<td class="nowrap">${d.tin || '–'}<td class="num">${d.rate_bp == null ? html`<span class="badge red">Missing</span>` : pct(d.rate_bp)}<td>${d.account_no || html`<span class="badge red">Missing</span>`}<td>${d.bank || html`<span class="badge red">Missing</span>`}<td>${d.account_name || '–'}${canPrepare() && html`<td><button data-ed="${d.id}" aria-label="Edit ${d.name}">Edit</button>`}</tr>`)}</tbody></table></div><p class="pad dim" id="none" hidden>No doctors match your search.</p></section>`
        : empty('No doctors yet', 'Import a list with the headings Doctor, TIN, Tax Rate, Account Number, Account Name and Destination Bank, or add doctors one at a time. The payment tracker works too: it fills in banks and account numbers.'),
      canPrepare() && html`${local && html`<button id="trk">Sample Tracker</button>`}<button id="imp">Import List</button><input type="file" id="impf" accept=".xlsx,.csv" hidden><button class="primary" id="add">Add Doctor</button>`);
      const find = $('#find');
      if (find) find.oninput = () => { const s = find.value.trim().toLowerCase(); let n = 0; $$('[data-s]').forEach((r) => { r.hidden = !r.dataset.s.includes(s); n += !r.hidden; }); $('#none').hidden = n > 0; };
      $$('[data-ed]').forEach((x) => { x.onclick = () => doctorSheet(list.find((d) => d.id === +x.dataset.ed)); });
      if (!canPrepare()) return;
      $('#add').onclick = () => doctorSheet({});
      $('#imp').onclick = () => $('#impf').click();
      const take = async (f) => {
        if (!f) return;
        try {
          const file = `?${new URLSearchParams({ filename: f.name })}`, t = await api('POST', `/doctors/tracker${file}`, f);
          if (t.tracker) return trackerReview(t);
          const r = await api('POST', `/doctors/import${file}`, f);
          await route(true);
          toast(`${plural(r.added, 'doctor')} added${r.updated ? `, ${r.updated} filled in` : ''}${r.existing ? `, ${r.existing} already complete and left unchanged` : ''}`);
          if (r.problems.length) $('.stack').insertAdjacentHTML('afterbegin', html`<div class="note red" role="alert"><b>${plural(r.problems.length, 'row')} not added</b><ul>${r.problems.map((p) => html`<li>${p}</li>`)}</ul></div>`);
        } catch (x) { toast(x.message); $('#impf').value = ''; }
      };
      $('#impf').onchange = (e) => take(e.target.files[0]);
      if (local) $('#trk').onclick = () => take(local.tracker());
    };
  },

  async options() {
    if (user.role !== 'admin') return () => page('Settings', empty('Administrators only', 'Ask an administrator to change settings.'));
    const [s, users] = await Promise.all([api('GET', '/settings'), api('GET', '/users')]);
    return () => {
      page('Settings', html`<section class="panel"><header><h2>Payment list</h2><button class="primary" id="save">Save Layout</button></header><div class="pad">
          <p class="note">The columns of the Excel list you download on the Security Bank page. It is for paying by hand; nothing is sent to the bank.</p>
          <div class="fields"><label class="f">Sheet name<input id="sname" maxlength="31" value="${s.layout.sheet}"></label></div><label class="c"><input type="checkbox" id="heads" ${s.layout.headings && 'checked'}>Include a heading row</label></div>
          <div class="scroll"><table><thead><tr><th>Heading<th>Contains<th><span class="dim">Order</span></tr></thead><tbody id="cols"></tbody></table></div><div class="pad"><div><button id="addcol">Add Column</button></div></div></section>
        <section class="panel" ${local && 'hidden'}><header><h2>People</h2><button id="adduser">Add Person</button></header><div class="scroll"><table><thead><tr><th>Name<th>Username<th>Role<th>Status<th><span class="dim">Manage</span></tr></thead><tbody>${users.map((u) => html`<tr><td>${u.name}<td>${u.username}<td>${ROLES[u.role]}<td>${u.active ? 'Active' : 'Off'}<td><div class="row"><button data-pw="${u.id}" aria-label="Reset password for ${u.name}">Reset Password</button>${u.id !== user.id && html`<button data-on="${u.id}" data-v="${u.active ? '' : '1'}" aria-label="Turn ${u.active ? 'off' : 'on'} ${u.name}">${u.active ? 'Turn Off' : 'Turn On'}</button>`}</div></tr>`)}</tbody></table></div></section>`);
      let cols = s.layout.columns;
      const read = () => { cols = $$('#cols tr').map((r) => ({ heading: $('input', r).value, field: $('select', r).value })); };
      const draw = () => {
        $('#cols').innerHTML = html`${cols.map((c, i) => html`<tr><td><input aria-label="Heading ${i + 1}" maxlength="80" value="${c.heading}"><td><select aria-label="Column ${i + 1} contains">${Object.entries(s.fields).map(([k, l]) => html`<option value="${k}" ${k === c.field && 'selected'}>${l}</option>`)}</select><td class="nowrap"><button class="icon" data-up="${i}" aria-label="Move column ${i + 1} up" ${i === 0 && 'disabled'}>↑</button><button class="icon" data-dn="${i}" aria-label="Move column ${i + 1} down" ${i === cols.length - 1 && 'disabled'}>↓</button><button class="plain danger" data-x="${i}" aria-label="Remove column ${i + 1}">Remove</button></tr>`)}`;
        const move = (a, b) => { read(); [cols[a], cols[b]] = [cols[b], cols[a]]; draw(); $$('#cols input')[b].focus(); };
        $$('[data-up]').forEach((x) => { x.onclick = () => move(+x.dataset.up, +x.dataset.up - 1); });
        $$('[data-dn]').forEach((x) => { x.onclick = () => move(+x.dataset.dn, +x.dataset.dn + 1); });
        $$('[data-x]').forEach((x) => { x.onclick = () => { read(); cols.splice(+x.dataset.x, 1); draw(); $('#addcol').focus(); }; });
      };
      draw();
      $('#addcol').onclick = () => { read(); cols.push({ heading: '', field: 'blank' }); draw(); $$('#cols input').at(-1).focus(); };
      act($('#save'), async () => { read(); await api('PUT', '/settings/layout', { sheet: $('#sname').value, headings: $('#heads').checked, columns: cols }); toast('Layout saved. New files will use it.'); });
      const pw = html`<label class="f">Password<input name="password" type="password" autocomplete="new-password" minlength="8" required><small>At least 8 characters or numbers</small></label>`;
      $('#adduser').onclick = () => sheet({ title: 'Add Person', action: 'Add', body: html`<label class="f">Name<input name="name" required></label><label class="f">Username<input name="username" autocapitalize="none" autocomplete="off" maxlength="40" required></label><label class="f">Role<select name="role"><option value="preparer">Preparer: imports, computes and pays</option><option value="approver">Director: approves or returns</option><option value="admin">Administrator: everything</option></select></label>${pw}`, submit: async (v) => { await api('POST', '/users', v); route(true); } });
      $$('[data-pw]').forEach((x) => { x.onclick = () => sheet({ title: 'Reset Password', action: 'Reset', body: pw, submit: async (v) => { await api('PATCH', `/users/${x.dataset.pw}`, v); toast('Password reset'); } }); });
      $$('[data-on]').forEach((x) => act(x, async () => { await api('PATCH', `/users/${x.dataset.on}`, { active: !!x.dataset.v }); route(true); }));
    };
  },
};

const BANKS = ['SECURITY BANK CORPORATION', 'BANK OF THE PHILIPPINE ISLANDS', 'BDO UNIBANK, INC.', 'METROPOLITAN BANK AND TRUST COMPANY', 'CHINA BANKING CORPORATION', 'LAND BANK OF THE PHILIPPINES',
  'RIZAL COMMERCIAL BANKING CORPORATION', 'UNION BANK OF THE PHILIPPINES', 'PHILIPPINE NATIONAL BANK', 'PHILIPPINE SAVINGS BANK', 'BANK OF COMMERCE', 'EAST WEST BANKING CORPORATION', 'ASIA UNITED BANK CORPORATION',
  'GOTYME BANK CORPORATION', 'MARIBANK PHILIPPINES INC. (A RURAL BANK)', 'GLOBE XCHANGE, INC. (GCASH)'];
/** One line per doctor and department, as they are paid; split further only when the bank handled its parts differently. */
function payLines(b) {
  const lines = new Map();
  for (const a of b.apvs) {
    const k = `${a.doctor_id}|${a.department}|${a.pay_ref}`, l = lines.get(k);
    if (l) l.net += a.net; else lines.set(k, { p: b.payments.find((p) => p.doctor_id === a.doctor_id), department: a.department, net: a.net, state: a.pay_state, ref: a.pay_ref, date: a.bank_date, status: a.bank_status });
  }
  return [...lines.values()];
}
const PAID = { paid: ['Paid', 'green'], pending: ['Pending', 'orange'], failed: ['Failed', 'red'], '': ['Not paid yet', ''] };
const payTable = (rows) => html`<div class="scroll"><table><thead><tr><th class="who">Doctor<th>Bank<th>Account number<th>Department<th class="num">Amount<th>Status<th>Bank reference<th>Date</tr></thead><tbody>
  ${rows.map((r) => html`<tr><td>${r.p.doctor}<td>${r.p.bank}<td class="nowrap">${r.p.account_no}<td>${r.department}<td class="num">${money(r.net)}<td><span class="badge ${PAID[r.state][1]}">${PAID[r.state][0]}</span>${r.state === 'failed' && html`<div class="dim">${r.status}</div>`}<td class="nowrap">${r.ref || '–'}<td class="nowrap">${day(r.date)}</tr>`)}</tbody>
  <tfoot><tr><td colspan="4">Total<td class="num">${money(rows.reduce((s, r) => s + r.net, 0))}<td colspan="3"></tr></tfoot></table></div>`;
const bankTotals = (b) => html`<dl class="panel sum">${[['Net to pay', b.totals.net], ['Paid', b.bank.paid], ['Pending', b.bank.pending], ['Failed', b.bank.failed], ['Not paid yet', b.bank.unpaid]].map(([k, v]) => html`<div><dt>${k}</dt><dd>₱${money(v)}</dd></div>`)}</dl>`;
const doublesNote = (b) => b.doubles.length > 0 && html`<div class="note red"><b>Possible double payment</b><ul>${b.doubles.map((d) => html`<li>${d.doctor}: ₱${money(d.amount)} under ${d.ref}, already paid under another reference</li>`)}</ul></div>`;

/** Security Bank's result, matched to approved batches. Nothing is saved until Import is pressed. */
function resultReview(r, file) {
  const ready = r.items.filter((i) => i.type !== 'problem'), bad = r.items.filter((i) => i.type === 'problem');
  const skipped = [[r.same, 'already imported'], [r.earlier, 'dated before the batch was approved'], [r.other, 'to accounts not in an approved batch']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`);
  const table = (list) => html`<div class="scroll"><table><thead><tr><th>Bank reference<th>Date<th class="who">Doctor<th class="num">Amount<th>Bank status<th>Result</tr></thead><tbody>
    ${list.map((i) => html`<tr><td class="nowrap">${i.ref}<td class="nowrap">${day(i.date)}<td>${i.doctor}<td class="num">${money(i.amount)}<td><span class="badge ${PAID[i.state][1]}">${PAID[i.state][0]}</span><div class="dim">${i.status}</div><td>${i.batch && `${i.batch} · `}${i.covers}</tr>`)}</tbody></table></div>`;
  page('Security Bank', html`${skipped.length > 0 && html`<div class="note"><b>Skipped payments</b><span>${skipped.join('; ')}</span></div>`}
    ${bad.length > 0 && html`<section class="panel"><header><h2>${bad.length} to check</h2><span class="dim">Not imported</span></header>${table(bad)}</section>`}
    <section class="panel"><header><h2>${plural(ready.length, 'payment')} matched</h2></header>${ready.length > 0 && table(ready)}</section>`,
  html`<button id="rcancel">Cancel</button><button class="primary" id="rsave" ${!ready.length && 'disabled'}>Import ${plural(ready.length, 'Payment')}</button>`);
  $('#rcancel').onclick = () => route(true);
  act($('#rsave'), async () => {
    const x = await api('POST', `/bank/import?${new URLSearchParams({ filename: file.name, expected: ready.length })}`, file);
    toast(`${plural(x.imported, 'payment')} imported`);
    location.hash = `#summary-${x.batch}`;
  });
}

/** Accounts found in the payment tracker. Nothing is saved until Fill In is pressed. */
function trackerReview(t) {
  const of = (state) => t.items.filter((i) => i.state === state), account = (o) => `${o.bank} ${o.account_no}`;
  const picks = new Map(), fresh = t.items.filter((i) => i.new).length;
  let add = !t.items.some((i) => !i.new && i.state !== 'differs');
  const draw = () => {
    const show = (i) => add || !i.new, ready = of('ready').filter(show), check = of('check').filter(show), differs = of('differs');
    const chosen = () => [...ready.map((i) => ({ name: i.name, ...i.options[0] })), ...check.filter((i) => picks.has(i)).map((i) => ({ name: i.name, ...i.options[picks.get(i)] }))];
    page('Doctors', html`<div class="note"><b>Payment tracker: review before saving</b><span>Only blank details are filled in. An account number already on the Doctors page is never replaced.</span>
        ${t.unnamed > 0 && html`<span>${plural(t.unnamed, 'payment')} skipped because the Name column is empty.</span>`}</div>
      ${fresh > 0 && html`<label class="c"><input type="checkbox" id="fresh" ${add && 'checked'}> Also add ${plural(fresh, 'person', 'people')} not on the Doctors page</label>`}
      ${check.length > 0 && html`<section class="panel"><header><h2>${check.length} to check</h2><span class="dim">Left blank unless you choose an account</span></header><div class="scroll"><table><thead><tr><th class="who">Doctor<th>Why<th>Account to use</tr></thead><tbody>
        ${check.map((i) => html`<tr><td>${i.name}${i.new && html` <span class="badge">New</span>`}<td>${i.reasons.map((r) => html`<div>${r}</div>`)}<td><select data-pick="${t.items.indexOf(i)}" aria-label="Account for ${i.name}"><option value="">Leave blank</option>${i.options.map((o, n) => html`<option value="${n}" ${picks.get(i) === n && 'selected'}>${account(o)} (${o.paid} paid${o.last ? `, last ${day(o.last)}` : ''})</option>`)}</select></tr>`)}</tbody></table></div></section>`}
      ${differs.length > 0 && html`<section class="panel"><header><h2>${differs.length} different from the Doctors page</h2><span class="dim">Not changed</span></header><div class="scroll"><table><thead><tr><th class="who">Doctor<th>On the Doctors page<th>In the tracker</tr></thead><tbody>
        ${differs.map((i) => html`<tr><td>${i.name}<td>${account(i)}<td>${i.options.map((o) => html`<div>${account(o)}</div>`)}</tr>`)}</tbody></table></div></section>`}
      <section class="panel"><header><h2>${ready.length} ready to fill in</h2><span class="dim">${t.on_file ? `${t.on_file} already on file` : ''}</span></header>${ready.length > 0 && html`<div class="scroll"><table><thead><tr><th class="who">Doctor<th>Bank<th>Account number<th class="num">Paid<th>Last payment</tr></thead><tbody>
        ${ready.map((i) => html`<tr><td>${i.name}${i.new && html` <span class="badge">New</span>`}<td>${i.options[0].bank}<td>${i.options[0].account_no}<td class="num">${i.options[0].paid}<td class="nowrap">${day(i.options[0].last)}</tr>`)}</tbody></table></div>`}</section>
      ${t.missing.length > 0 && html`<details class="panel"><summary>${plural(t.missing.length, 'doctor')} not found in the tracker</summary><div class="pad">${t.missing.join('; ')}</div></details>`}`,
      html`<button id="tcancel">Cancel</button><button class="primary" id="tsave"></button>`);
    const count = () => { const n = chosen().length; $('#tsave').textContent = `Fill In ${plural(n, 'Account')}`; $('#tsave').disabled = !n; };
    count();
    if (fresh) $('#fresh').onchange = (e) => { add = e.target.checked; draw(); $('#fresh').focus(); };
    $$('[data-pick]').forEach((x) => { x.onchange = () => { const i = t.items[x.dataset.pick]; if (x.value === '') picks.delete(i); else picks.set(i, +x.value); count(); }; });
    $('#tcancel').onclick = () => route(true);
    act($('#tsave'), async () => {
      const r = await api('POST', '/doctors/accounts', { items: chosen().map(({ name, account_no, bank }) => ({ name, account_no, bank })) });
      await route(true);
      toast(`${plural(r.updated, 'doctor')} filled in${r.added ? `, ${r.added} added` : ''}`);
    });
  };
  draw();
}
let reloadPreview = () => null;
function doctorSheet(d) {
  sheet({ title: d.id ? 'Edit Doctor' : 'Add Doctor', action: 'Save', body: html`<label class="f">Name<input name="name" value="${d.name}" maxlength="120" required></label>
    <div class="fields"><label class="f">TIN<input name="tin" value="${d.tin}" maxlength="30"></label><label class="f">Tax rate (%)<input name="rate" inputmode="decimal" value="${d.rate_bp == null ? '' : d.rate_bp / 100}"></label></div>
    <label class="f">Bank<input name="bank" list="banks" maxlength="120" value="${d.bank}"></label><datalist id="banks">${BANKS.map((b) => html`<option value="${b}">`)}</datalist><label class="f">Account number<input name="account_no" inputmode="numeric" autocomplete="off" value="${d.account_no}"></label><label class="f">Account name<input name="account_name" value="${d.account_name}" maxlength="120"><small>Leave blank to use the doctor’s name</small></label>`,
  submit: async (v) => { await api(d.id ? 'PUT' : 'POST', `/doctors${d.id ? `/${d.id}` : ''}`, v); toast('Doctor saved'); if ($('#preview')) reloadPreview(); else route(true); } });
}

// ---- routing ----
async function route(keep = false) {
  if (!user) return;
  const [name, id] = location.hash.slice(1).split('-');
  const key = Object.hasOwn(pages, name) ? name : 'start', n = ++renderId, y = scrollY;
  closeSide();
  $$('[data-nav]').forEach((a) => (a.dataset.nav === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  try {
    const draw = await pages[key](id);
    if (n !== renderId || !user) return;
    draw();
  } catch (e) {
    if (n !== renderId || !user) return;
    page('Quick Accounts', empty('This page couldn’t load', e.message, html`<a class="btn" href="#start">Back to Start</a>`));
  }
  const pick = $('#pick');
  if (pick) pick.onchange = () => { location.hash = `#${pick.dataset.step}-${pick.value}`; };
  if (keep) scrollTo(0, y); else { scrollTo(0, 0); $('main').focus({ preventScroll: true }); }
  const waiting = (await api('GET', '/batches').catch(() => [])).filter((b) => b.status === 'generated').length;
  const c = $('[data-nav=approval] .n');
  if (c) { c.textContent = waiting || ''; c.title = waiting ? `${waiting} waiting` : ''; }
}
addEventListener('hashchange', () => route());
boot();

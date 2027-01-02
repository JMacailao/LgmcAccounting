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
const logo = new Safe(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 590 100" class="logo" role="img" aria-label="Quick Accounts"><path d="M34.71 76.80A27 27 0 1 1 60.64 35.29" fill="none" stroke="currentColor" stroke-width="10.5"/><path d="M42 60 53 71 80 39" fill="none" stroke="var(--logo)" stroke-width="10.5" stroke-linecap="round" stroke-linejoin="round"/><path fill="currentColor" d="M106.33 77.94Q101.65 77.94 98.41 76.06Q95.18 74.19 93.46 70.25Q91.74 66.31 91.74 60.07V38H102.04V57.97Q102.04 61.87 102.94 64.09Q103.83 66.31 105.51 67.29Q107.19 68.26 109.29 68.26Q113.35 68.34 115.46 65.81Q117.56 63.27 117.56 58.44V38H127.86V77H118.19L117.8 71.7Q115.85 74.66 112.92 76.3Q110 77.94 106.33 77.94ZM136.17 77V38H146.47V77ZM141.32 31.68Q138.98 31.68 137.19 29.93Q135.39 28.17 135.39 25.75Q135.39 23.34 137.19 21.58Q138.98 19.83 141.32 19.83Q143.74 19.83 145.49 21.58Q147.25 23.34 147.25 25.75Q147.25 28.17 145.49 29.93Q143.74 31.68 141.32 31.68ZM173.58 77.94Q167.5 77.94 162.74 75.32Q157.98 72.71 155.33 68.07Q152.68 63.43 152.68 57.5Q152.68 51.49 155.33 46.89Q157.98 42.29 162.66 39.68Q167.34 37.06 173.43 37.06Q179.28 37.06 184.11 39.95Q188.95 42.84 191.13 48.3L181.46 51.73Q180.37 49.47 178.07 48.1Q175.77 46.74 172.96 46.74Q170.07 46.74 167.89 48.1Q165.71 49.47 164.46 51.88Q163.21 54.3 163.21 57.5Q163.21 60.7 164.46 63.08Q165.71 65.46 167.97 66.86Q170.23 68.26 173.12 68.26Q175.92 68.26 178.22 66.78Q180.53 65.3 181.62 62.88L191.37 66.31Q189.11 71.85 184.31 74.89Q179.51 77.94 173.58 77.94ZM196.17 77V22.4H206.47V52.51L219.81 38H232.05L217.31 54.46L233.22 77H221.13L210.76 61.87L206.47 66.55V77ZM250.48 77 272.01 22.4H283.4L304.92 77H293.61L288.93 64.99H266.47L261.79 77ZM269.98 55.55H285.42L277.7 35.74ZM326.73 77.94Q320.65 77.94 315.89 75.32Q311.13 72.71 308.48 68.07Q305.83 63.43 305.83 57.5Q305.83 51.49 308.48 46.89Q311.13 42.29 315.81 39.68Q320.49 37.06 326.58 37.06Q332.43 37.06 337.26 39.95Q342.1 42.84 344.28 48.3L334.61 51.73Q333.52 49.47 331.22 48.1Q328.92 46.74 326.11 46.74Q323.22 46.74 321.04 48.1Q318.86 49.47 317.61 51.88Q316.36 54.3 316.36 57.5Q316.36 60.7 317.61 63.08Q318.86 65.46 321.12 66.86Q323.38 68.26 326.27 68.26Q329.07 68.26 331.37 66.78Q333.68 65.3 334.77 62.88L344.52 66.31Q342.26 71.85 337.46 74.89Q332.66 77.94 326.73 77.94ZM368.12 77.94Q362.04 77.94 357.28 75.32Q352.52 72.71 349.87 68.07Q347.22 63.43 347.22 57.5Q347.22 51.49 349.87 46.89Q352.52 42.29 357.2 39.68Q361.88 37.06 367.97 37.06Q373.82 37.06 378.65 39.95Q383.49 42.84 385.67 48.3L376 51.73Q374.91 49.47 372.61 48.1Q370.31 46.74 367.5 46.74Q364.61 46.74 362.43 48.1Q360.24 49.47 359 51.88Q357.75 54.3 357.75 57.5Q357.75 60.7 359 63.08Q360.24 65.46 362.51 66.86Q364.77 68.26 367.65 68.26Q370.46 68.26 372.76 66.78Q375.06 65.3 376.16 62.88L385.91 66.31Q383.64 71.85 378.85 74.89Q374.05 77.94 368.12 77.94ZM409.04 77.94Q403.11 77.94 398.47 75.32Q393.83 72.71 391.22 68.11Q388.61 63.51 388.61 57.5Q388.61 51.49 391.18 46.89Q393.75 42.29 398.36 39.68Q402.96 37.06 408.89 37.06Q414.89 37.06 419.49 39.68Q424.1 42.29 426.67 46.89Q429.24 51.49 429.24 57.5Q429.24 63.51 426.67 68.11Q424.1 72.71 419.53 75.32Q414.97 77.94 409.04 77.94ZM409.04 68.42Q411.93 68.42 414.11 67.02Q416.3 65.61 417.5 63.16Q418.71 60.7 418.71 57.5Q418.71 54.3 417.47 51.84Q416.22 49.39 413.99 47.98Q411.77 46.58 408.89 46.58Q406.08 46.58 403.85 47.98Q401.63 49.39 400.38 51.84Q399.14 54.3 399.14 57.5Q399.14 60.7 400.38 63.16Q401.63 65.61 403.89 67.02Q406.16 68.42 409.04 68.42ZM448.71 77.94Q444.03 77.94 440.8 76.06Q437.56 74.19 435.84 70.25Q434.13 66.31 434.13 60.07V38H444.42V57.97Q444.42 61.87 445.32 64.09Q446.22 66.31 447.89 67.29Q449.57 68.26 451.68 68.26Q455.73 68.34 457.84 65.81Q459.95 63.27 459.95 58.44V38H470.24V77H460.57L460.18 71.7Q458.23 74.66 455.3 76.3Q452.38 77.94 448.71 77.94ZM477.93 77V38H487.61L488.07 43.3Q489.95 40.26 492.87 38.66Q495.8 37.06 499.54 37.06Q504.14 37.06 507.42 38.94Q510.69 40.81 512.41 44.75Q514.13 48.69 514.05 54.93V77H503.75V57.03Q503.75 53.05 502.85 50.87Q501.96 48.69 500.32 47.71Q498.68 46.74 496.5 46.74Q492.52 46.66 490.37 49.15Q488.23 51.65 488.23 56.56V77ZM537.11 77.94Q530.63 77.94 527.32 74.74Q524 71.54 524 65.61V46.74H517.68V38H524V25.83H534.3V38H544.05V46.74H534.3V63.35Q534.3 65.85 535.39 67.13Q536.48 68.42 538.59 68.42Q539.37 68.42 540.3 68.07Q541.24 67.72 542.25 67.02L545.84 74.74Q543.97 76.14 541.67 77.04Q539.37 77.94 537.11 77.94ZM565.78 77.94Q562.04 77.94 558.76 76.81Q555.48 75.67 552.99 73.53Q550.49 71.38 549.09 68.26L557.9 64.21Q559.07 66.08 561.1 67.44Q563.13 68.81 565.78 68.81Q568.35 68.81 569.76 68.07Q571.16 67.33 571.16 65.92Q571.16 64.52 570.03 63.86Q568.9 63.19 566.95 62.73L563.36 61.79Q557.75 60.31 554.51 57.07Q551.27 53.83 551.27 49.62Q551.27 43.62 555.13 40.34Q558.99 37.06 566.09 37.06Q569.76 37.06 572.92 38.16Q576.08 39.25 578.34 41.2Q580.6 43.15 581.46 45.72L572.96 49.62Q572.41 48.06 570.3 47.09Q568.2 46.11 566.09 46.11Q563.99 46.11 562.85 47.01Q561.72 47.91 561.72 49.47Q561.72 50.48 562.82 51.14Q563.91 51.81 565.94 52.27L571.01 53.52Q574.83 54.46 577.13 56.52Q579.43 58.59 580.48 61.13Q581.54 63.66 581.54 66.08Q581.54 69.59 579.47 72.28Q577.4 74.97 573.85 76.45Q570.3 77.94 565.78 77.94Z"/></svg>`);
const icon = (n) => new Safe(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${icons[n]}</svg>`);

let user = null, renderId = 0, stamped = 0;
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
    <header><h1>${logo}</h1><p class="dim">${s.setup ? 'Create the first administrator account to get started.' : 'Doctors’ professional fee payments'}</p></header>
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
      <div class="brand">${logo}</div>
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
/** Who prepared and who approved, with the time the server recorded when Approve was pressed. */
const signedAt = (s, o) => new Date(s).toLocaleString('en-PH', { timeZone: 'Asia/Manila', ...o });
const longDay = (s) => signedAt(s, { month: 'long', day: 'numeric', year: 'numeric' }), clock = (s) => signedAt(s, { hour: 'numeric', minute: '2-digit' });
const signer = (b, action) => b.events.find((e) => e.action === action);
const person = (label, e, none) => html`<div><dt>${label}</dt><dd>${e ? html`<b>${e.user}</b><span>${longDay(e.at)}, ${clock(e.at)}</span>` : html`<span>${none}</span>`}</dd></div>`;
function signatures(b) {
  const ok = b.status === 'approved' && signer(b, 'approved');
  return html`<section class="panel signs" aria-label="Approval"><dl>${person('Prepared by', signer(b, 'sent for approval') ?? signer(b, 'generated') ?? signer(b, 'created'), '–')}${person('Approved by', ok, b.can_approve ? `${user.name}, when you approve` : 'Waiting for the director')}</dl>
    ${ok ? html`<div class="stamp" aria-hidden="true"><b>Approved</b><span>${longDay(ok.at)}</span><span>${clock(ok.at)}</span></div>` : html`<div class="stamp empty" aria-hidden="true"><span>Date is stamped<br>on approval</span></div>`}</section>`;
}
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
        ${returnedNote(b)}
        ${b.status === 'draft' && html`<div class="note">This batch isn’t ready for approval. Send it from Auto Compute first.</div>`}
        ${wait && !b.can_approve && html`<div class="note">${canApprove() ? 'You helped prepare this batch, so someone else needs to approve it.' : 'Waiting for the director. Your account prepares batches and can’t approve them.'}</div>`}
        ${(wait || b.status === 'approved') && signatures(b)}${summary(b.totals)}${paymentTable(b)}
        <section class="panel"><header><h2>Doctors and patients</h2><span class="dim">${plural(b.apvs.length, 'APV')}</span></header>${apvTable(b, false)}</section>${history(b.events)}`,
      html`${picker}${wait && canApprove() && html`<button id="ret">Return</button>`}${b.can_approve && html`<button class="primary" id="ok">Approve</button>`}${b.status === 'approved' && html`<a class="btn primary" href="#bank-${b.id}">Go to Security Bank</a>`}`);
      if (stamped === b.id) { stamped = 0; $('.stamp').classList.add('fresh'); }
      const ok = $('#ok'), ret = $('#ret');
      if (ok) ok.onclick = () => sheet({ title: `Approve ${b.code}?`, body: html`<p>₱${money(b.totals.net)} to ${plural(b.payments.length, 'doctor')}. The batch can’t be changed after approval.</p><p>It will be stamped with your name, <b>${user.name}</b>, and today’s date and time.</p>`, action: 'Approve', submit: async () => { await api('POST', `/batches/${b.id}/approve`, { revision: b.revision }); stamped = b.id; stay(); toast('Approved and stamped'); } });
      if (ret) ret.onclick = () => sheet({ title: `Return ${b.code}?`, body: html`<label class="f">What needs to change?<textarea name="reason" rows="3" maxlength="500" required></textarea></label>`, action: 'Return', submit: async (v) => { await api('POST', `/batches/${b.id}/return`, { ...v, revision: b.revision }); toast('Batch returned to the preparer'); stay(); } });
      const stay = () => { if (location.hash === `#approval-${b.id}`) route(); else location.hash = `#approval-${b.id}`; };
    };
  },

  async bank(id) {
    const { batch: b, picker } = await pickBatch('bank', id, ['approved']);
    if (!b || b.status !== 'approved') return () => page('Security Bank', empty('Nothing to pay yet', 'Batches appear here after the director approves them.', html`<a class="btn" href="#approval">Open Director Approval</a>`), picker);
    return () => {
      const rows = payLines(b), left = b.totals.net - b.bank.paid;
      page('Security Bank', html`<div class="row"><h2>${b.code}</h2>${left ? badge(b.status) : html`<span class="badge green">Paid</span>`}<span class="dim">Approved by ${signer(b, 'approved').user}, ${longDay(signer(b, 'approved').at)}</span></div>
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
      page('Summary', html`<div class="row"><h2>${b.code}</h2>${b.bank.paid === b.totals.net ? html`<span class="badge green">Paid</span>` : html`<span class="badge orange">₱${money(b.totals.net - b.bank.paid)} balance</span>`}</div>${doublesNote(b)}${bankTotals(b)}${signatures(b)}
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

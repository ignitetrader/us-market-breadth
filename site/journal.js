{
/* Trade journal: kept in localStorage, never sent anywhere. */
const KEY = MKT.store + 'journal';
const $ = s => document.querySelector(s);
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { return []; } };
const save = rows => localStorage.setItem(KEY, JSON.stringify(rows));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const n2 = v => v == null || isNaN(v) ? '–' : Number(v).toFixed(2);
const money = v => (v < 0 ? '−' : '') + MKT.cur + Math.abs(Math.round(v)).toLocaleString(MKT.loc);
const COLS = ['id', 'd', 't', 'setup', 'entry', 'stop', 'sh', 'exit', 'xd', 'g', 'notes'];

const calc = r => {
  const risk = (r.entry - r.stop) * r.sh, open = r.exit == null || r.exit === '' || isNaN(r.exit);
  const pnl = open ? null : (r.exit - r.entry) * r.sh;
  return {risk, open, pnl, R: open || !risk ? null : pnl / risk};
};

function render() {
  const rows = load().sort((a, b) => (b.d || '').localeCompare(a.d || ''));
  const closed = rows.map(r => ({r, c: calc(r)})).filter(x => !x.c.open && x.c.R != null);
  const wins = closed.filter(x => x.c.R > 0), loss = closed.filter(x => x.c.R <= 0);
  const avg = a => a.length ? a.reduce((s, x) => s + x.c.R, 0) / a.length : null;
  const exp = avg(closed), tot = closed.reduce((s, x) => s + x.c.pnl, 0);
  const box = (l, v, note, cls = '') => `<div class="rd"><span>${l}</span><b class="${cls}">${v}</b><em>${note}</em></div>`;
  $('#jr-stats').innerHTML =
    box('Closed trades', closed.length, `${rows.length - closed.length} still open`) +
    box('Win rate', closed.length ? Math.round(100 * wins.length / closed.length) + '%' : '–', `avg win ${n2(avg(wins))}R · avg loss ${n2(avg(loss))}R`) +
    box('Expectancy', exp == null ? '–' : (exp > 0 ? '+' : '') + n2(exp) + 'R', 'average result per trade', exp > 0 ? 'pos' : exp < 0 ? 'neg' : '') +
    box('Total P&amp;L', closed.length ? money(tot) : '–', loss.some(x => x.c.R < -1.1) ? `${loss.filter(x => x.c.R < -1.1).length} loss(es) bigger than 1R` : 'no loss bigger than 1R', tot > 0 ? 'pos' : tot < 0 ? 'neg' : '');
  // running total in R, oldest closed trade first
  let run = 0; const cv = [0, ...[...closed].sort((a, b) => (a.r.xd || a.r.d || '').localeCompare(b.r.xd || b.r.d || '')).map(x => run += x.c.R)], lo = Math.min(...cv), hi = Math.max(...cv), y = v => 84 - 76 * (v - lo) / ((hi - lo) || 1);
  $('#jr-curve').innerHTML = closed.length < 2 ? '' : `<span class="dk-lbl">Running total: <b class="${run >= 0 ? 'pos' : 'neg'}">${run > 0 ? '+' : ''}${n2(run)}R</b> over ${closed.length} closed trades</span><svg class="hx-area" viewBox="0 0 400 90" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="400" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="var(--rule)"/><polyline fill="none" stroke="${run >= 0 ? 'var(--up)' : 'var(--dn)'}" stroke-width="2.2" vector-effect="non-scaling-stroke" points="${cv.map((v, i) => `${(400 * i / (cv.length - 1)).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/></svg>`;
  $('#jr-tbl').innerHTML = rows.length ? `<table><thead><tr><th>Date</th><th>Ticker</th><th>Setup</th><th class="num">Entry</th><th class="num">Stop</th><th class="num">Shares</th><th class="num">Risk</th><th class="num">Exit</th><th class="num">Result</th><th>Grade</th><th>Notes</th><th></th></tr></thead><tbody>` +
    rows.map(r => { const c = calc(r); return `<tr><td>${esc(r.d)}</td><td><b>${esc(r.t)}</b></td><td>${esc(r.setup)}</td><td class="num">${n2(r.entry)}</td><td class="num">${n2(r.stop)}</td><td class="num">${esc(r.sh)}</td><td class="num">${money(c.risk)}</td>` +
      `<td class="num">${c.open ? '<span class="note">open</span>' : n2(r.exit)}</td><td class="num">${c.open ? '–' : `<span class="${c.R > 0 ? 'pos' : 'neg'}">${c.R > 0 ? '+' : ''}${n2(c.R)}R · ${money(c.pnl)}</span>`}</td><td>${esc(r.g)}</td><td class="jr-n">${esc(r.notes)}</td>` +
      `<td><button class="btn sm" data-jedit="${esc(r.id)}">Edit</button> <button class="btn sm" data-jdel="${esc(r.id)}">Delete</button></td></tr>`; }).join('') + '</tbody></table>'
    : '<div class="empty">No trades logged yet. Use "Log trade" on a trade idea, or fill in the form.</div>';
}

function fill(r) {
  const f = $('#jr-form');
  for (const k of COLS) { const el = f.elements[k === 'id' ? 'jid' : k]; if (el) el.value = r[k] ?? ''; }
  f.scrollIntoView({block: 'center'});
}

document.addEventListener('submit', e => {
  if (e.target.getAttribute('id') !== 'jr-form') return;
  e.preventDefault();
  const f = e.target, r = {};
  for (const k of COLS) r[k] = f.elements[k === 'id' ? 'jid' : k]?.value ?? '';
  r.t = r.t.trim().toUpperCase(); r.entry = +r.entry; r.stop = +r.stop; r.sh = +r.sh; r.exit = r.exit === '' ? null : +r.exit;
  if (!r.id) r.id = Date.now().toString(36);
  const rows = load().filter(x => x.id !== r.id); rows.push(r); save(rows);
  f.reset(); f.elements.d.value = new Date().toISOString().slice(0, 10); render();
  window.BP?.toast?.('Trade saved');
});
document.addEventListener('click', e => {
  const lg = e.target.closest('[data-log]');
  if (lg) { const [t, en, st, sh, ...setup] = lg.dataset.log.split(',');
    fill({d: new Date().toISOString().slice(0, 10), t, entry: en, stop: st, sh, setup: setup.join(','), exit: '', xd: '', g: '', notes: '', id: ''});
    window.BP?.goTo?.('journal'); setTimeout(() => $('#jr-form').elements.notes.focus(), 50); return; }
  const ed = e.target.closest('[data-jedit]');
  if (ed) { const r = load().find(x => x.id === ed.dataset.jedit); if (r) fill(r); return; }
  const dl = e.target.closest('[data-jdel]');
  if (dl && confirm('Delete this trade from the journal?')) { save(load().filter(x => x.id !== dl.dataset.jdel)); render(); return; }
  if (e.target.id === 'jr-csv') {
    const q = v => /[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
    const txt = [COLS.join(','), ...load().map(r => COLS.map(k => q(r[k])).join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], {type: 'text/csv'})); a.download = 'trade-journal.csv'; a.click();
  }
});
document.addEventListener('change', async e => {
  if (e.target.id !== 'jr-imp' || !e.target.files[0]) return;
  const lines = (await e.target.files[0].text()).trim().split(/\r?\n/), head = lines.shift().split(',');
  const parse = l => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(v => v.replace(/""/g, '"')); };
  const rows = load(), ids = new Set(rows.map(r => r.id));
  for (const l of lines) { const v = parse(l), r = {}; head.forEach((h, i) => r[h] = v[i]);
    ['entry', 'stop', 'sh'].forEach(k => r[k] = +r[k]); r.exit = r.exit === '' || r.exit == null ? null : +r.exit;
    if (!r.id) r.id = Math.random().toString(36).slice(2); if (!ids.has(r.id) && r.t) rows.push(r); }
  save(rows); render(); e.target.value = ''; window.BP?.toast?.('Journal imported');
});
document.addEventListener('reset', e => { if (e.target.getAttribute('id') === 'jr-form') setTimeout(() => { e.target.elements.jid.value = ''; }, 0); });
window.BPJournal = () => { const f = $('#jr-form'); if (f) f.elements.d.value = new Date().toISOString().slice(0, 10); render(); };
}

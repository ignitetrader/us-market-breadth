{
/* Drill-down: select a fund, industry group or sector in any table to see the stocks inside it.
   A row opts in with data-drill="etf:CIBR", "grp:<industry>" or "sec:<sector>" and a BPDrillBtn() in its first cell. */
const B = () => window.BP;
const SHOW = 10;
const PX = {
  long: {zone: ['In buy zone', 'good'], near: ['Near buy zone', 'neu'], ext: ['Extended', 'warn'], under: ['Below 20 EMA', 'neu']},
  short: {zone: ['In short zone', 'good'], near: ['Near short zone', 'neu'], ext: ['Flushed', 'warn'], under: ['Above 20 EMA', 'neu']},
};

// one stock as a list row: ticker, a note, RS, where price is, and what to do. Shared with the Money flow page.
window.BPNameRow = (s, v, sh, note) => {
  const {esc, fmt, tv, rsBadge} = B(), c = sh ? window.BPFlush?.(s) : window.BPChase?.(s), setup = v.plan && v.lv === (sh ? 'short' : 'good');
  const [t, lv] = PX[sh ? 'short' : 'long'][c?.state] ?? [s.a50 ? 'Above 50-day' : 'Below 50-day', 'neu'];
  return `<li class="${setup ? (sh ? 'on sh' : 'on') : ''}"><a href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)}">${esc(s.t)}</a><span class="ht-g">${esc(note)}</span>${rsBadge(s.rs)}<span class="ht-p ${lv}">${t}</span>` +
    `<span class="ht-do" title="${esc(v.why ?? '')}">${setup ? `<b>${sh ? 'Short below' : 'Buy above'} ${MKT.cur}${fmt(v.plan.entry, 2)}</b> stop ${MKT.cur}${fmt(v.plan.stop, 2)}` : c && c.state !== 'zone' && c.alert != null ? `Alert at ${MKT.cur}${fmt(c.alert, 2)}` : c ? 'Wait for a setup' : 'No setup'}</span></li>`;
};

// {title, chart, rows: [{s, w}], extra} for a drill key, or null when no stock inside it is tracked here
function inside(key) {
  const {D, S} = B(), i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
  if (kind === 'etf') {
    const h = D.etfHold?.funds?.[id]; if (!h) return null;
    const byT = new Map(S.map(s => [s.t, s])), rows = h.map(([t, w]) => ({s: byT.get(t), w})).filter(x => x.s); if (!rows.length) return null;
    return {title: id, chart: id, rows, what: D.etfHold.src?.[id] === 'top10' ? 'top holdings' : 'holdings', total: h.length};
  }
  const a = kind === 'grp' ? S.filter(s => s.ind === id) : (window.BPSectors ?? []).find(r => r.k === id)?.a;
  return a?.length ? {title: id, rows: a.map(s => ({s})), what: 'stocks', total: a.length} : null;
}
window.BPCanDrill = key => !!inside(key);
window.BPDrillBtn = (label, name) => `<button type="button" class="dr-b" aria-expanded="false" title="Show the stocks in ${B().esc(name ?? label)}">${B().esc(label)}</button>`;

function panel(key, all) {
  const {esc, fmt, tv, med} = B(), X = inside(key), ord = {good: 0, short: 1};
  const L = X.rows.map(x => ({...x, v: window.BPVerdict(x.s)})).sort((a, b) => (ord[a.v.lv] ?? 2) - (ord[b.v.lv] ?? 2) || (b.s.rs ?? -1) - (a.s.rs ?? -1));
  const n = l => L.filter(x => x.v.lv === l).length, m = med(L.map(x => x.s.rs)), plural = (k, t) => k ? ` · <b>${k} ${t} setup${k > 1 ? 's' : ''}</b>` : '';
  return `<div class="dr-h"><p><b>${esc(X.title)}</b>: ${X.total} ${X.what}${X.total > L.length ? `, ${L.length} tracked here` : ''} · ${L.filter(x => x.s.a50).length} above the 50-day · median RS ${m == null ? '–' : Math.round(m)}${plural(n('good'), 'buy')}${plural(n('short'), 'short')}</p>` +
    `<span>${X.chart ? `<a class="btn sm" href="${tv(X.chart)}" target="_blank" rel="noopener">Chart ↗</a>` : ''}<button class="btn sm" type="button" data-dr-tv>TradingView ⬇</button></span></div>` +
    `<ul class="ht-ns">${(all ? L : L.slice(0, SHOW)).map(({s, w, v}) => window.BPNameRow(s, v, ['short', 'sw'].includes(v.lv), (s.n ?? '') + (w ? ` · ${fmt(w, 1)}%` : ''))).join('')}</ul>` +
    (L.length > SHOW ? `<button class="btn sm" type="button" data-dr-all aria-expanded="${!!all}">${all ? `Show the first ${SHOW}` : `Show all ${L.length}`}</button>` : '');
}
function toggle(row) {
  const btn = row.querySelector('.dr-b'), open = btn.getAttribute('aria-expanded') === 'true';
  btn.setAttribute('aria-expanded', !open);
  if (open) { row.nextElementSibling?.classList.contains('dr') && row.nextElementSibling.remove(); return; }
  const tr = row.tagName === 'TR', el = document.createElement(tr ? 'tr' : 'div'); el.className = 'dr'; el.dataset.for = row.dataset.drill;
  el.innerHTML = tr ? `<td colspan="${row.cells.length}"><div class="dr-in"></div></td>` : '<div class="dr-in"></div>';
  row.after(el); const box = el.querySelector('.dr-in'); box.innerHTML = panel(row.dataset.drill, false);
  fit(box);
}
// inside a table that scrolls sideways the panel keeps to the visible width
const fit = box => { const sc = box.closest('.scroll'); if (sc?.clientWidth) box.style.width = sc.clientWidth + 'px'; };
addEventListener('resize', () => document.querySelectorAll('tr.dr .dr-in').forEach(fit));

document.addEventListener('click', e => {
  const dr = e.target.closest('.dr');
  if (dr) { const key = dr.dataset.for, box = dr.querySelector('.dr-in'), al = e.target.closest('[data-dr-all]'), dl = e.target.closest('[data-dr-tv]');
    if (al) { box.innerHTML = panel(key, al.getAttribute('aria-expanded') !== 'true'); box.querySelector('[data-dr-all]').focus({preventScroll: true}); }
    if (dl) { const X = inside(key); B().saveFile(X.rows.map(x => x.s.t).join(','), `${X.title} stocks`, 'txt', dl); }
    return; }
  const row = e.target.closest('[data-drill]'); if (!row || (e.target.closest('a, button') && !e.target.closest('.dr-b')) || (!e.target.closest('.dr-b') && getSelection()?.toString())) return;
  toggle(row);
});
}

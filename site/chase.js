{
/* Don't-chase guard: how far a stock has run from its 10 and 20-day averages, measured in its own average daily range (ADR),
   where it becomes a sensible buy again, and the highest price worth paying today.
   Works from the trade-plan levels (s.pl) already in the data file, so it needs nothing extra from the data job. */
const B = () => window.BP;
const $ = s => document.querySelector(s);
const EXT10 = 2, EXT20 = 3;        // extended = more than 2 ADR above the 10-day or 3 ADR above the 20-day
const RAN = 0.6;                   // a breakout that has run 60% of its ATR past the entry is gone (the site's routine)
const OB = 60, P20HOT = 80;        // market stretched: NYMO at 60+ or 80%+ of stocks above their 20-day

/* Returns null without levels, else {x10, x20, state: 'ext' | 'near' | 'zone' | 'under', lo, hi, max, stop, risk, alert} */
window.BPChase = s => {
  const p = s.pl; if (!p?.m10 || !p.m20 || !p.atr || !s.adr) return null;
  const a = s.adr / 100, x10 = (s.px / p.m10 - 1) / a, x20 = (s.px / p.m20 - 1) / a;
  const lo = p.m20 * (1 - 0.5 * a), hi = Math.max(p.m10, p.m20) * (1 + 0.5 * a), max = Math.min(p.m10 * (1 + EXT10 * a), p.m20 * (1 + EXT20 * a));
  const stop = p.m20 - 0.5 * p.atr;      // just under the 20-day: where the short-term trend is broken
  const state = s.px > max ? 'ext' : s.px < lo ? 'under' : s.px <= hi ? 'zone' : 'near';
  return {x10, x20, state, lo, hi, max, stop, risk: 100 * (s.px - stop) / s.px, alert: hi};
};
/* Highest price worth paying on a breakout or pullback entry: before it runs 60% of its ATR, and before it becomes extended */
window.BPMaxPay = (s, plan) => { const c = window.BPChase(s); return !plan || plan.short || !s.pl?.atr ? null : Math.min(plan.entry + RAN * s.pl.atr, c?.max ?? Infinity); };

const isLeader = s => (s.rs ?? 0) >= 80 && s.a50 && s.a200 && s.u200 !== false && (s.dv ?? 0) >= 20;
const LAB = {zone: ['good', 'In buy zone'], near: ['neu', 'Close'], ext: ['bad', 'Extended'], under: ['neu', 'Below 20-day']};

/* Market side: is the rally itself stretched, and how many leaders have already run? */
window.BPChaseMkt = () => {
  const {S, H} = B(), L = H.at(-1), all = S.filter(isLeader).map(s => ({s, c: window.BPChase(s)})).filter(x => x.c);
  const n = k => all.filter(x => x.c.state === k).length, pct = all.length ? 100 * n('ext') / all.length : 0;
  const hot = (L.nymo ?? 0) >= OB || (L.p20 ?? 0) >= P20HOT;
  return {all, total: all.length, ext: n('ext'), zone: n('zone'), near: n('near'), under: n('under'), pct, hot, nymo: L.nymo, p20: L.p20};
};
const mktWhy = (M, fmt, sgn) => [(M.nymo ?? 0) >= OB ? `NYMO is ${sgn(M.nymo, 0)} (overbought from +${OB})` : '', (M.p20 ?? 0) >= P20HOT ? `${fmt(M.p20, 0)}% of stocks are above their 20-day` : ''].filter(Boolean).join(' and ');

/* ---------- strip in the Verdict box ---------- */
window.BPChaseStrip = () => {
  const el = $('#dk-chase'); if (!el) return; const {fmt, sgn, sig} = B(), M = window.BPChaseMkt(), long = sig()?.side !== 'short'; if (!M.total) { el.hidden = true; return; }
  el.hidden = false; el.className = 'dk-chase ' + (M.hot ? 'neu' : 'good');
  el.innerHTML = `<b>${M.hot ? 'Rally is stretched: be picky about price.' : 'Chase check: the market is not stretched.'}</b> ${M.hot ? `${mktWhy(M, fmt, sgn)}. ${long ? 'That does not cancel the long bias, but buy' : 'Buy'} only names in their buy zone and leave the ones that have run.` : ''} ` +
    `Of ${M.total} leaders, <b class="pos">${M.zone}</b> ${M.zone === 1 ? 'is' : 'are'} in the buy zone and <b class="neg">${M.ext}</b> (${fmt(M.pct, 0)}%) ${M.ext === 1 ? 'is' : 'are'} too extended to buy. <a href="#pullbacks">Pullback watchlist →</a>`;
};

/* ---------- one-stock check ---------- */
const check = () => {
  const {S, D, esc, fmt, dWk, tv, sig} = B(), out = $('#pb-out'), q = $('#pb-q').value.trim().toUpperCase().replace(/^.*:/, '');
  if (!q) { out.innerHTML = ''; return; }
  const s = S.find(x => x.t.toUpperCase() === q);
  if (!s) { out.innerHTML = `<p class="note">${esc(q)} is not in today's list (US stocks above $1B trading $20M+ a day).</p>`; return; }
  const c = window.BPChase(s), v = window.BPVerdict(s), M = window.BPChaseMkt(), G = sig(), $f = x => '$' + fmt(x, 2), L = [], add = (lv, k, t) => L.push(`<li><i class="lg ${lv}"></i><b>${k}</b><span>${t}</span></li>`);
  const trendOk = s.a50 && s.a200 && s.u200 !== false, rsOk = (s.rs ?? 0) >= 70, earn = s.ed != null && s.ed >= 0 && s.ed <= 7;
  add(trendOk && rsOk ? 'good' : !s.a50 || !s.a200 || (s.rs ?? 0) < 50 ? 'bad' : 'neu', 'Strong stock?', `RS ${s.rs ?? '–'}, ${s.a50 ? 'above' : 'below'} its 50-day and ${s.a200 ? 'above' : 'below'} its 200-day.`);
  const far = x => `${fmt(Math.abs(x), 1)} ADR ${x >= 0 ? 'above' : 'below'}`;
  if (c) {
    add(c.state === 'ext' ? 'bad' : c.state === 'zone' ? 'good' : 'neu', 'Already run?', `${far(c.x10)} its 10-day and ${far(c.x20)} its 20-day. ${c.state === 'ext' ? 'Extended.' : c.state === 'zone' ? 'In the buy zone.' : c.state === 'near' ? 'Not extended, but above the buy zone.' : 'Below its 20-day: let it reclaim that first.'}`);
    add(c.risk <= 0 ? 'bad' : c.risk <= 8 ? 'good' : 'bad', 'Stop close enough?', c.risk <= 0 ? `Already below the sensible stop (${$f(c.stop)}).` : `A stop just under the 20-day is ${$f(c.stop)}, ${fmt(c.risk, 1)}% away${c.risk > 8 ? ': more than the 8% this site allows' : ''}.`);
  } else add('neu', 'Already run?', 'No short-term levels for this stock today.');
  add(earn ? 'bad' : 'good', 'Earnings clear?', earn ? `Reports ${esc(dWk(s.e))}.` : 'None known within a week.');
  add(M.hot ? 'neu' : G?.side === 'short' ? 'bad' : 'good', 'Market?', `${esc(G?.env?.[0] ?? '–')}${M.hot ? ', but the rally is stretched' : ''}.`);
  const plan = v.lv === 'good' ? v.plan : null, mx = window.BPMaxPay(s, plan);
  const ans = plan ? ['good', 'Buy setup', `Buy above ${$f(plan.entry)}, stop ${$f(plan.stop)}. Do not pay more than ${$f(mx)}.`]
    : !trendOk || !rsOk ? ['bad', 'Not a long', 'It is not a strong uptrend, so a dip is not a pullback to buy.']
    : c?.state === 'ext' ? ['bad', "Don't chase", `Set an alert at ${$f(c.alert)} (${fmt(100 * (1 - c.alert / s.px), 1)}% lower) and look again there.`]
    : ['neu', 'Wait', esc(v.why[0].toUpperCase() + v.why.slice(1)) + '.'];
  out.innerHTML = `<div class="pb-card ${ans[0]}"><div class="pb-h"><a href="${tv(s.t)}" target="_blank" rel="noopener"><b>${esc(s.t)}</b></a> <span class="note">${esc(s.n)} · ${$f(s.px)}</span><span class="vt ${ans[0]}">${ans[1]}</span></div><p>${ans[2]}</p><ul class="sig">${L.join('')}</ul>` +
    (plan ? `<button class="btn" type="button" data-size="${plan.entry.toFixed(2)},${plan.stop.toFixed(2)},${esc($('#sz-risk')?.value || '0.5')}">Size this trade</button>` : '') + '</div>';
};

/* ---------- pullback watchlist ---------- */
window.BPPullbacks = () => {
  const box = $('#pb-tbl'); if (!box) return;
  const {D, S, esc, fmt, store, table, saveFile} = B(), M = window.BPChaseMkt(), g = D.rotation?.groups ?? [], byG = new Map(g.map(x => [x.g, x])), n = g.length;
  if (!window.__pbInit) { window.__pbInit = true;
    document.querySelectorAll('#pb-tabs button').forEach(b => b.onclick = () => { store.set('pb.tab', b.dataset.s); window.BPPullbacks(); });
    $('#pb-grp').checked = store.get('pb.grp', false); $('#pb-grp').onchange = () => { store.set('pb.grp', $('#pb-grp').checked); window.BPPullbacks(); };
    $('#pb-q').addEventListener('input', check);
    $('#pb-list').innerHTML = S.map(s => `<option value="${esc(s.t)}">${esc(s.n)}</option>`).join('');
  }
  const only = $('#pb-grp').checked;
  const rows = M.all.map(({s, c}) => { const x = byG.get(s.ind), vd = window.BPVerdict(s);
    return {...s, ch: c, cx: c.x10, cx20: c.x20, crisk: c.risk, cgo: 100 * (1 - c.alert / s.px), cz: c.hi, cvd: s.pl.vdu, vd, vds: {good: 4, neu: 2}[vd.lv] ?? 1, gr: x?.rank ?? null, gn: n, gmv: x?.prev != null ? x.prev - x.rank : 0}; })
    .filter(r => !only || (r.gr != null && r.gr <= n / 2));
  const by = k => rows.filter(r => r.ch.state === k), tab = store.get('pb.tab', 'zone');
  document.querySelectorAll('#pb-tabs button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.s === tab); b.textContent = `${LAB[b.dataset.s][1]} (${by(b.dataset.s).length})`; });
  $('#pb-note').textContent = {zone: 'At or near the rising averages. Buy only when the verdict says Buy setup, on the turn up, not on the way down.', near: 'Not extended, but a little above the buy zone. Set the alert and wait.',
    ext: 'These have already run. Do not buy here: set an alert at the price shown.', under: 'Leaders that slipped below the 20-day. They need to reclaim it first.'}[tab];
  table('pb-tbl', by(tab), ['t', 'vds', 'rs', 'px', 'czone', ...(tab === 'ext' || tab === 'near' ? ['cgo'] : []), 'crisk', 'cx', 'cx20', 'cvd', 'grp', 'ind', 'c1', 'ed'], 'rs');
  const z = by('zone').length, e = by('ext').length;
  $('#pb-title').textContent = `Pullback watchlist: ${z} leader${z === 1 ? '' : 's'} in the buy zone, ${e} too extended${only ? ' (stronger groups only)' : ''}`;
  $('#pb-tv').onclick = ev => saveFile(['zone', 'near', 'ext'].filter(k => by(k).length).map(k => `###${LAB[k][1]},${by(k).sort((a, b) => b.rs - a.rs).map(r => r.t).join(',')}`).join(','), 'Pullback watchlist', 'txt', ev.currentTarget);
  check();
};
}

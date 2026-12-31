{
/* Don't-chase guard: how far a stock has run from its 10 and 20-day averages, measured in its own average daily range (ADR),
   where it becomes a sensible buy again, and the highest price worth paying today.
   Every rule has a short-side mirror: a weak stock that has already flushed is as bad a short as a stretched leader is a buy.
   Works from the trade-plan levels (s.pl) already in the data file, so it needs nothing extra from the data job. */
const B = () => window.BP;
const $ = s => document.querySelector(s);
const EXT10 = 2, EXT20 = 3;        // extended = more than 2 ADR above the 10-day or 3 ADR above the 20-day
const RAN = 0.6;                   // a breakout that has run 60% of its ATR past the entry is gone (the site's routine)
const OB = 60, P20HOT = 80;        // market stretched: NYMO at 60+ or 80%+ of stocks above their 20-day; washed out is the mirror (-60, 20%)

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

/* Short mirror: 'zone' = bounced to its falling averages, 'ext' = flushed too far below them, 'near' = in between, 'under' = bounced past the 20-day.
   min is the lowest price worth shorting, alert the bounce price to wait for, stop just above the 20-day. */
window.BPFlush = s => {
  const p = s.pl; if (!p?.m10 || !p.m20 || !p.atr || !s.adr) return null;
  const a = s.adr / 100, x10 = (s.px / p.m10 - 1) / a, x20 = (s.px / p.m20 - 1) / a;
  const lo = Math.min(p.m10, p.m20) * (1 - 0.5 * a), hi = p.m20 * (1 + 0.5 * a), min = Math.max(p.m10 * (1 - EXT10 * a), p.m20 * (1 - EXT20 * a));
  const stop = p.m20 + 0.5 * p.atr;
  const state = s.px < min ? 'ext' : s.px > hi ? 'under' : s.px >= lo ? 'zone' : 'near';
  return {x10, x20, state, lo, hi, min, stop, risk: 100 * (stop - s.px) / s.px, alert: lo};
};
window.BPMinShort = (s, plan) => { const c = window.BPFlush(s); return !plan?.short || !s.pl?.atr ? null : Math.max(plan.entry - RAN * s.pl.atr, c?.min ?? 0); };

const isLeader = s => (s.rs ?? 0) >= 80 && s.a50 && s.a200 && s.u200 !== false && (s.dv ?? 0) >= 20;
const isLaggard = s => s.rs != null && s.rs <= 30 && !s.a50 && !s.a200 && s.u200 === false && (s.dv ?? 0) >= 20;
const LAB = {long: {zone: 'In buy zone', near: 'Close', ext: 'Extended', under: 'Below 20-day'}, short: {zone: 'In short zone', near: 'Close', ext: 'Flushed', under: 'Above 20-day'}};

/* Market side: is the move itself stretched, and how many leaders (or laggards, for shorts) have already run? */
window.BPChaseMkt = (side = 'long') => {
  const {S, H} = B(), L = H.at(-1), sh = side === 'short', all = S.filter(sh ? isLaggard : isLeader).map(s => ({s, c: sh ? window.BPFlush(s) : window.BPChase(s)})).filter(x => x.c);
  const n = k => all.filter(x => x.c.state === k).length, pct = all.length ? 100 * n('ext') / all.length : 0;
  const hot = sh ? (L.nymo ?? 0) <= -OB || (L.p20 ?? 50) <= 100 - P20HOT : (L.nymo ?? 0) >= OB || (L.p20 ?? 0) >= P20HOT;
  return {side, all, total: all.length, ext: n('ext'), zone: n('zone'), near: n('near'), under: n('under'), pct, hot, nymo: L.nymo, p20: L.p20};
};
const mktWhy = (M, fmt, sgn) => { const sh = M.side === 'short';
  return [(sh ? (M.nymo ?? 0) <= -OB : (M.nymo ?? 0) >= OB) ? `NYMO is ${sgn(M.nymo, 0)} (${sh ? `oversold from -${OB}` : `overbought from +${OB}`})` : '',
    (sh ? (M.p20 ?? 50) <= 100 - P20HOT : (M.p20 ?? 0) >= P20HOT) ? `${sh ? 'only ' : ''}${fmt(M.p20, 0)}% of stocks are above their 20-day` : ''].filter(Boolean).join(' and '); };
/* The sides worth showing today: the bias side, or both when the market is two-sided */
window.BPChaseSides = () => { const d = B().sig()?.side; return d === 'short' ? ['short'] : d === 'both' ? ['long', 'short'] : ['long']; };
const is = n => n === 1 ? 'is' : 'are';
window.BPChaseCount = (M, fmt) => `Of ${M.total} ${M.side === 'short' ? 'weak stocks' : 'leaders'}, <b class="pos">${M.zone}</b> ${is(M.zone)} in the ${M.side === 'short' ? 'short' : 'buy'} zone and <b class="neg">${M.ext}</b> (${fmt(M.pct, 0)}%) ${M.side === 'short' ? 'have already flushed too far to short' : `${is(M.ext)} too extended to buy`}.`;

/* split bar of the names on one side by price state, shared by the Verdict, the workflow and the Pullback page */
window.BPChaseBar = M => { const s = M.side === 'short', P = [['zone', s ? 'in short zone' : 'in buy zone'], ['near', 'close'], ['under', s ? 'above 20-day' : 'below 20-day'], ['ext', s ? 'flushed, too late' : 'too extended']].filter(([k]) => M[k]);
    return `<div class="cb"><small>${M.total} ${s ? 'weak stocks' : 'leaders'}</small><div class="cb-bar" aria-hidden="true">${P.map(([k]) => `<i class="cb-${k}" style="flex-grow:${M[k]}"></i>`).join('')}</div><div class="cb-key">${P.map(([k, l]) => `<span><i class="cb-${k}"></i><b>${M[k]}</b> ${l}</span>`).join('')}</div></div>`; };

/* ---------- strip in the Verdict box ---------- */
window.BPChaseStrip = () => {
  const el = $('#dk-chase'); if (!el) return; const {fmt, sgn} = B(), Ms = window.BPChaseSides().map(d => window.BPChaseMkt(d)).filter(M => M.total); if (!Ms.length) { el.hidden = true; return; }
  const h = Ms.find(M => M.hot), sh = h?.side === 'short';
  el.hidden = false; el.className = 'dk-chase ' + (h ? 'neu' : 'good');
  const lead = !h ? "Not stretched: normal entries" : sh ? "Selloff is stretched: don't short the lows" : 'Rally is stretched: be picky about price';
  const bar = window.BPChaseBar;
  el.innerHTML = `<div class="cb-top"><b>${lead}</b>${h ? `<small>${mktWhy(h, fmt, sgn)}</small>` : ''}</div>${Ms.map(bar).join('')}<a href="#pullbacks">Pullback watchlist →</a>`;
};

/* ---------- one-stock check: judged as a long or as a short, whichever side the page shows ---------- */
let sideSel = null;                // null = follow the market bias
const curSide = window.BPChaseShown = () => sideSel ?? window.BPChaseSides()[0];
const check = () => {
  const {S, esc, fmt, dWk, tv, sig} = B(), out = $('#pb-out'), q = $('#pb-q').value.trim().toUpperCase().replace(/^.*:/, '');
  if (!q) { out.innerHTML = ''; return; }
  const s = S.find(x => x.t.toUpperCase() === q);
  if (!s) { out.innerHTML = `<p class="note">No data for ${esc(q)}. ${/^[A-Z.]{1,6}$/.test(q) ? 'The site covers US stocks worth $1B+ that trade $20M+ a day, not funds (ETFs) or smaller stocks. If this one is bigger than that, it is missing from our list, so check its chart directly' : 'Type a US ticker such as AAPL'}.</p>`; return; }
  const sh = curSide() === 'short', c = sh ? window.BPFlush(s) : window.BPChase(s), v = window.BPVerdict(s), M = window.BPChaseMkt(curSide()), G = sig(), $f = x => '$' + fmt(x, 2), L = [], add = (lv, k, t) => L.push(`<li><i class="lg ${lv}"></i><b>${k}</b><span>${t}</span></li>`);
  const rs = s.rs ?? 50, earn = s.ed != null && s.ed >= 0 && s.ed <= 7;
  const fit = sh ? !s.a50 && !s.a200 && rs <= (s.u200 === false ? 40 : 30) : s.a50 && s.a200 && s.u200 !== false && rs >= 70;
  const clash = sh ? s.a50 && s.a200 || rs >= 50 : !s.a50 || !s.a200 || rs < 50;
  add(fit ? 'good' : clash ? 'bad' : 'neu', sh ? 'Weak stock?' : 'Strong stock?', `RS ${s.rs ?? '–'}, ${s.a50 ? 'above' : 'below'} its 50-day and ${s.a200 ? 'above' : 'below'} its 200-day.`);
  const far = x => `${fmt(Math.abs(x), 1)} ADR ${x >= 0 ? 'above' : 'below'}`;
  if (c) {
    const say = sh ? {ext: 'Flushed: too late to short here.', zone: 'In the short zone.', near: 'Not flushed, but below the short zone.', under: 'Bounced past its 20-day: let it fail first.'}
      : {ext: 'Extended.', zone: 'In the buy zone.', near: 'Not extended, but above the buy zone.', under: 'Below its 20-day: let it reclaim that first.'};
    add(c.state === 'ext' ? 'bad' : c.state === 'zone' ? 'good' : 'neu', sh ? 'Already fallen?' : 'Already run?', `${far(c.x10)} its 10-day and ${far(c.x20)} its 20-day. ${say[c.state]}`);
    add(c.risk > 0 && c.risk <= 8 ? 'good' : 'bad', 'Stop close enough?', c.risk <= 0 ? `Already ${sh ? 'above' : 'below'} the sensible stop (${$f(c.stop)}).` : `A stop just ${sh ? 'above' : 'under'} the 20-day is ${$f(c.stop)}, ${fmt(c.risk, 1)}% away${c.risk > 8 ? ': more than the 8% this site allows' : ''}.`);
  } else add('neu', sh ? 'Already fallen?' : 'Already run?', 'No short-term levels for this stock today.');
  add(earn ? 'bad' : 'good', 'Earnings clear?', earn ? `Reports ${esc(dWk(s.e))}.` : 'None known within a week.');
  const against = G?.side === (sh ? 'long' : 'short');
  add(against ? 'bad' : M.hot ? 'neu' : 'good', 'Market?', `${esc(G?.env?.[0] ?? '–')}${against ? `: a ${sh ? 'short' : 'long'} goes against it, so small or skip` : M.hot ? `, but the ${sh ? 'selloff' : 'rally'} is stretched` : ''}.`);
  const wl = window.BPWeekWhy?.(s, sh); if (wl) add(wl[0], "On this week's list?", wl[1]);
  const plan = v.lv === (sh ? 'short' : 'good') ? v.plan : null, cap = t => esc(t[0].toUpperCase() + t.slice(1)) + '.';
  const ans = plan ? sh ? ['short', 'Short setup', `Short below ${$f(plan.entry)}, stop ${$f(plan.stop)}. Do not short under ${$f(window.BPMinShort(s, plan))}.`]
      : ['good', 'Buy setup', `Buy above ${$f(plan.entry)}, stop ${$f(plan.stop)}. Do not pay more than ${$f(window.BPMaxPay(s, plan))}.`]
    : !fit ? ['bad', sh ? 'Not a short' : 'Not a long', sh ? 'It is not in a clear downtrend, so a bounce is not one to short.' : 'It is not a strong uptrend, so a dip is not a pullback to buy.']
    : c?.state === 'ext' ? ['bad', "Don't chase", `Set an alert at ${$f(c.alert)} (${fmt(100 * Math.abs(c.alert / s.px - 1), 1)}% ${sh ? 'higher' : 'lower'}) and look again there.`]
    : ['neu', 'Wait', cap(v.why)];
  out.innerHTML = `<div class="pb-card ${ans[0]}"><div class="pb-h"><a href="${tv(s.t)}" target="_blank" rel="noopener"><b>${esc(s.t)}</b></a> <span class="note">${esc(s.n)} · ${$f(s.px)}</span><span class="vt ${ans[0]}">${ans[1]}</span></div><p>${ans[2]}</p><ul class="sig">${L.join('')}</ul>` +
    (plan ? `<button class="btn" type="button" data-size="${plan.entry.toFixed(2)},${plan.stop.toFixed(2)},${esc($('#sz-risk')?.value || '0.5')}">Size this trade</button>` : '') + '</div>';
};

/* ---------- pullback (longs) and bounce (shorts) watchlist ---------- */
const NOTE = {long: {zone: 'At or near the rising averages. Buy only when the verdict says Buy setup, on the turn up, not on the way down.', near: 'Not extended, but a little above the buy zone. Set the alert and wait.',
    ext: 'These have already run. Do not buy here: set an alert at the top of the buy zone.', under: 'Leaders that slipped below the 20-day. They need to reclaim it first.'},
  short: {zone: 'Bounced back to the falling averages. Short only when the verdict says Short setup, as it turns down, not while it is still rising.', near: 'Not flushed, but a little below the short zone. Set the alert and wait for the bounce.',
    ext: 'These have already dropped hard and can snap back. Do not short here: set an alert at the bottom of the short zone.', under: 'Bounced above the 20-day. Wait for it to fall back under before thinking short.'}};
window.BPPullbacks = () => {
  const box = $('#pb-tbl'); if (!box) return;
  const {D, S, esc, store, table, saveFile, sig} = B(), side = curSide(), sh = side === 'short', M = window.BPChaseMkt(side), g = D.rotation?.groups ?? [], byG = new Map(g.map(x => [x.g, x])), n = g.length;
  if (!window.__pbInit) { window.__pbInit = true;
    document.querySelectorAll('#pb-tabs button').forEach(b => b.onclick = () => { store.set('pb.tab', b.dataset.s); window.BPPullbacks(); });
    document.querySelectorAll('#pb-side button').forEach(b => b.onclick = () => { sideSel = b.dataset.s; window.BPPullbacks(); window.BPTake?.('main'); });
    $('#pb-grp').checked = store.get('pb.grp', false); $('#pb-grp').onchange = () => { store.set('pb.grp', $('#pb-grp').checked); window.BPPullbacks(); };
    $('#pb-q').addEventListener('input', check);
    $('#pb-list').innerHTML = S.map(s => `<option value="${esc(s.t)}">${esc(s.n)}</option>`).join('');
  }
  const only = $('#pb-grp').checked, lab = LAB[side], d = sig()?.side;
  const rows = M.all.map(({s, c}) => { const x = byG.get(s.ind), vd = window.BPVerdict(s);
    return {...s, ch: c, cx: c.x10, cx20: c.x20, crisk: c.risk, cgo: 100 * Math.abs(c.alert / s.px - 1), cvd: s.pl.vdu, vd, vds: {good: 4, short: 4, sw: 3, neu: 2}[vd.lv] ?? 1, gr: x?.rank ?? null, gn: n, gmv: x?.prev != null ? x.prev - x.rank : 0}; })
    .filter(r => !only || (r.gr != null && (sh ? r.gr > n / 2 : r.gr <= n / 2))).sort((a, b) => sh ? a.rs - b.rs : b.rs - a.rs);
  const by = k => rows.filter(r => r.ch.state === k), tab = store.get('pb.tab', 'zone');
  document.querySelectorAll('#pb-side button').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === side));
  document.querySelectorAll('#pb-tabs button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.s === tab); b.textContent = `${lab[b.dataset.s]} (${by(b.dataset.s).length})`; });
  $('#pb-sub').textContent = (sh ? 'Weak stocks (RS 30 or lower, below their 50-day and a falling 200-day) sorted by whether they have bounced to a sensible short price or have already flushed.'
    : 'Strong stocks (RS 80+, above a rising 200-day and their 50-day) sorted by whether they are at a sensible price or have already run.')
    + (d === 'both' ? ' The market is two-sided today, so check both lists.' : d === side ? ` This is the side today's bias favours.` : ` Today's bias favours the other side, so keep these small.`);
  $('#pb-ql').textContent = sh ? 'Check a stock before you short it' : 'Check a stock before you buy it';
  $('#pb-grpl').textContent = `Only stocks in the ${sh ? 'weaker' : 'stronger'} half of industry groups`;
  $('#pb-note').textContent = NOTE[side][tab];
  $('#pb-tbl').hidden = sh; $('#pb-tbl-s').hidden = !sh;
  table(sh ? 'pb-tbl-s' : 'pb-tbl', by(tab), ['t', 'vds', 'rs', 'px', sh ? 'szone' : 'czone', ...(tab === 'ext' || tab === 'near' ? [sh ? 'sgo' : 'cgo'] : []), 'crisk', ...(sh ? ['sx', 'sx20'] : ['cx', 'cx20']), 'cvd', 'grp', 'ind', 'c1', 'ed'], 'vds');   // actionable names first, then the strongest (or weakest) RS
  const z = by('zone').length, e = by('ext').length;
  $('#pb-title').textContent = (sh ? `Bounce watchlist for shorts: ${z} weak stock${z === 1 ? '' : 's'} in the short zone, ${e} flushed too far` : `Pullback watchlist: ${z} leader${z === 1 ? '' : 's'} in the buy zone, ${e} too extended`) + (only ? ` (${sh ? 'weaker' : 'stronger'} groups only)` : '');
  $('#pb-tv').onclick = ev => saveFile(['zone', 'near', 'ext'].filter(k => by(k).length).map(k => `###${lab[k]},${by(k).sort((a, b) => sh ? a.rs - b.rs : b.rs - a.rs).map(r => r.t).join(',')}`).join(','), sh ? 'Short bounce watchlist' : 'Pullback watchlist', 'txt', ev.currentTarget);
  check();
};
}

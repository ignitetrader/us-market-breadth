{
/* Today's trade ideas: a rule-based swing-trading screen.
   1. The market verdict sets how many trades and how much risk.
   2. Candidates: RS 80+, above 50 and 200-day, within 15% of the 52-week high, liquid, not extended,
      in a strong industry group, no earnings within a week.
   3. Each gets a setup (tight-base breakout or pullback to the 20 EMA), a buy-stop entry, a stop,
      2R/3R targets and a share count from the position sizer's account settings. */
const B = () => window.BP;
const $ = s => document.querySelector(s);

function plan(s) {
  const p = s.pl, rng = (p.hi10 - p.lo10) / s.px;
  const tight = s.sd === 'tight' || s.sw || rng <= 0.10;
  const pull = s.sd === 'pullback' || (s.r5 < 0 && Math.abs(s.px / p.m20 - 1) <= 0.03 && s.r63 >= 15);
  let type, entry, stop, why;
  if (tight) {
    type = s.sw ? '3 weeks tight breakout' : 'Tight-base breakout';
    entry = p.hi10 * 1.002;                                   // just above the 10-day high
    stop = Math.max(p.lo10 * 0.995, entry - 2 * p.atr);       // under the base, at most 2 ATR away
    why = `10-day range only ${(100 * rng).toFixed(1)}%${p.vdu < 0.8 ? ', volume drying up' : ''}`;
  } else if (pull) {
    type = 'Pullback to 20 EMA';
    entry = p.hi * 1.002;                                     // buy when it turns up through today's high
    stop = Math.min(p.lo5, p.m20 - 0.5 * p.atr) * 0.995;      // under the recent low / 20 EMA
    why = `strong 3-month trend (+${s.r63.toFixed(0)}%), resting at its 20 EMA`;
  } else return null;
  const risk = 100 * (entry - stop) / entry;
  if (!(risk >= 1.5 && risk <= 8)) return null;
  const R = entry - stop;
  return {type, entry, stop, risk, t1: entry + 2 * R, t2: entry + 3 * R, why};
}

window.BPPlan = plan;
/* ---------- short setups (stock short or buying puts) ---------- */
// a real downtrend: below the 50 SMA, 150 EMA and 200 SMA, with the 50 SMA falling. Every short setup needs it, whatever the RS.
// (A falling 200 SMA is not asked for: it turns down months late, and in a five-year test it did not pick better shorts.)
const downtrend = s => !s.a50 && !s.a200 && s.pl?.f50 !== 0 && (s.pl?.e150 == null || s.px < s.pl.e150);
window.BPDown = downtrend;
const SHORT_RS = 30;               // highest RS a short may have
window.BPShortRS = SHORT_RS;
/* Pullback short, the mirror of a pullback buy: a downtrend that rallied at least 2 ATR off its low into a falling 50 SMA or 20 EMA
   in the last 3 sessions and closed back under it. The stop sits just above that average, so the risk is small. */
function pullShort(s) {
  const p = s.pl; if (!downtrend(s) || !p?.atr || p.hi3 == null || p.hi3 - p.lo15 < 2 * p.atr) return null;
  for (const [nm, m, falling] of [['50 SMA', p.m50, p.f50], ['20 EMA', p.e20, p.f20]]) {
    if (!m || !falling || p.hi3 < m - 0.25 * p.atr || s.px >= m || s.px < m - 1.5 * p.atr) continue;
    const entry = p.lo * 0.998, stop = Math.max(m + 0.25 * p.atr, p.hi * 1.002), risk = 100 * (stop - entry) / entry, R = stop - entry;
    if (risk >= 1.5 && risk <= 8) return {type: `Pullback short (${nm})`, entry, stop, risk, t1: entry - 2 * R, t2: entry - 3 * R, why: `downtrend, rallied into its falling ${nm} and turned back`, short: true};
  }
  return null;
}
const lcType = t => t.toLowerCase().replace(/\b(ema|sma)\b/g, x => x.toUpperCase());
window.BPLcType = lcType;
function shortPlan(s) {
  const p = s.pl; if (!p) return null;
  const pb = pullShort(s); if (pb) return pb;
  const rng = (p.hi10 - p.lo10) / s.px;
  let type, entry, stop, why;
  if (!s.a50 && !s.a200 && s.r5 > 0 && Math.abs(s.px / p.m20 - 1) <= 0.03) {
    type = 'Failed-bounce short';
    entry = p.lo * 0.998;                                      // sell when it turns down through today's low
    stop = Math.max(p.hi10, p.m20 + 0.5 * p.atr) * 1.005;      // above the bounce high / 20 EMA
    why = 'downtrend, bounced into its falling 20 EMA';
  } else if (!s.a50 && rng <= 0.10 && s.px <= p.lo10 * 1.03) {
    type = 'Breakdown short';
    entry = p.lo10 * 0.998;                                    // just under the 10-day low
    stop = Math.min(p.hi10 * 1.005, entry + 2 * p.atr);
    why = `tight ${(100 * rng).toFixed(1)}% range sitting on its 10-day low`;
  } else return null;
  const risk = 100 * (stop - entry) / entry;
  if (!(risk >= 1.5 && risk <= 8)) return null;
  const R = stop - entry;
  return {type, entry, stop, risk, t1: entry - 2 * R, t2: entry - 3 * R, why, short: true};
}
window.BPShortPlan = shortPlan;

/* One verdict per stock, long OR short, judged the same way on both sides.
   Long:  strong (above a rising 200-day, RS 70+), above the 50-day, a long setup, group in the top half.
   Short: RS 30 or lower in a downtrend (below the 50 SMA, 150 EMA and 200 SMA, 50 SMA falling), a short setup, group in the bottom half.
   Size follows the market bias (see signals): full size with the bias, small against it.
   Returns {lv, v, why, plan}. lv: good (long setup), short (short setup), sw (short watch), neu (wait), bad (avoid). */
// 1-month return as a 1-99 percentile against all stocks (cached per data load)
let M1 = null, M1S = null;
const m1Pct = s => { const {S} = B(); if (M1S !== S) { M1S = S; M1 = new Map(); const a = S.filter(x => x.r20 != null).sort((x, y) => x.r20 - y.r20);
  a.forEach((x, i) => M1.set(x.t, Math.round(1 + 98 * i / Math.max(1, a.length - 1)))); } return M1.get(s.t); };
window.BPM1 = m1Pct;
const sizeTxt = m => m >= 1 ? '' : m >= 0.5 ? ', half size' : ', small';
window.BPVerdict = s => {
  const {D, fmt, dWk, sig} = B(), G = sig() ?? {lm: 0.5, sm: 0.5};
  const g = D.rotation?.groups ?? [], n = g.length || 1, gr = g.find(x => x.g === s.ind)?.rank ?? Math.ceil(n / 2);
  const earn = s.ed != null && s.ed >= 0 && s.ed <= 7, $f = v => MKT.cur + fmt(v, 2);
  const rs = s.rs ?? 50, strong = s.a200 && s.u200 !== false && rs >= 50, weak = (!s.a200 && s.u200 === false) || rs <= 30 || (rs <= SHORT_RS && downtrend(s));
  if (weak && !strong) {
    const sp = shortPlan(s), can = rs <= SHORT_RS && downtrend(s);
    if (can && !MKT.shortOk(s)) return {lv: 'bad', v: 'Avoid', why: 'weak and in a downtrend, but it has no futures or options on NSE, so it cannot be held short overnight'};
    if (earn) return {lv: 'neu', v: 'Wait', why: `weak, but earnings ${dWk(s.e)}: gaps make stops unreliable`};
    if (s.x50 != null && s.x50 <= -4) return {lv: 'sw', v: 'Short watch', why: `oversold (${fmt(s.x50, 1)} ATR below its 50-day): wait for a bounce into the 20 EMA, then short the failure`};
    const fl = window.BPFlush?.(s);
    if (fl && can && fl.state === 'ext') return {lv: 'sw', v: 'Short watch', ext: true, why: `flushed, ${fl.x10 < -2 ? `${fmt(-fl.x10, 1)} ADR below its 9 EMA` : `${fmt(-fl.x20, 1)} ADR below its 20 EMA`}: don't chase it down, set an alert at ${$f(fl.alert)}`};
    if (fl && sp && can && sp.entry < fl.min) return {lv: 'sw', v: 'Short watch', ext: true, why: `its breakdown price ${$f(sp.entry)} is already flushed: don't chase it down, set an alert at ${$f(fl.alert)}`};
    if (sp && can && gr > n / 2) return {lv: 'short', v: 'Short setup' + sizeTxt(G.sm), plan: sp,
      why: `${lcType(sp.type)} below ${$f(sp.entry)}, stop ${$f(sp.stop)} (${fmt(sp.risk, 1)}%)`};
    if (sp && can) return {lv: 'sw', v: 'Short watch', plan: sp, why: `${lcType(sp.type)} set up, but its group is not weak (#${gr} of ${n})`};
    if (can) return {lv: 'sw', v: 'Short watch', why: 'downtrend, no entry yet: short a bounce to the 20 EMA or a break of a tight range'};
    // strong 1-month momentum and back above the 50-day: a possible turnaround, not a short
    const m1 = m1Pct(s);
    if (s.a50 && m1 != null && m1 >= 70) return {lv: 'neu', v: 'Turnaround watch', why: `weak long term, but 1M RS ${m1} and above its 50-day${s.p200 != null ? ` (${fmt(Math.abs(s.p200), 1)}% ${s.p200 < 0 ? 'under' : 'over'} the 200-day)` : ''}: buy only once it holds above the 200-day; short only if it fails there`};
    if (s.a50 && !s.a200 && s.u200 === false) return {lv: 'sw', v: 'Short watch', why: 'bouncing into its falling 200-day: short a rejection there (failed rally), stop above the 200-day'};
    return {lv: 'bad', v: 'Avoid', why: s.a50 ? 'weak long term but bouncing above its 50-day: no edge either side' : `weak RS ${rs}, mixed trend`};
  }
  const pl = s.pl ? plan(s) : null;
  if (earn) return {lv: 'neu', v: 'Wait', why: `earnings ${dWk(s.e)}`};
  if (s.x50 != null && s.x50 > 4) return {lv: 'neu', v: 'Wait', why: `stretched ${fmt(s.x50, 1)} ATR above its 50-day: buy a pullback, don't chase`};
  if (!s.a50) return {lv: 'neu', v: 'Wait', why: 'pulling back below its 50-day'};
  const ch = window.BPChase?.(s);
  if (rs >= 70 && ch?.state === 'ext') return {lv: 'neu', v: 'Wait', ext: true, why: `extended, ${ch.x10 > 2 ? `${fmt(ch.x10, 1)} ADR above its 9 EMA` : `${fmt(ch.x20, 1)} ADR above its 20 EMA`}: don't chase, set an alert at ${$f(ch.alert)}`};
  if (rs >= 70 && ch && pl && pl.entry > ch.max) return {lv: 'neu', v: 'Wait', ext: true, why: `its breakout price ${$f(pl.entry)} is already extended: don't chase it, set an alert at ${$f(ch.alert)}`};
  if (rs >= 70 && pl && gr <= n / 2) return {lv: 'good', v: 'Buy setup' + sizeTxt(G.lm), plan: pl,
    why: `${pl.type.toLowerCase().replace("ema", "EMA")} above ${$f(pl.entry)}, stop ${$f(pl.stop)} (${fmt(pl.risk, 1)}%)`};
  if (rs >= 70) return {lv: 'neu', v: 'Wait', why: pl ? 'setup, but its group is weak' : 'strong, no setup yet'};
  return {lv: 'neu', v: 'Wait', why: `middling RS ${rs}: no edge either side`};
};

/* ---------- setup grades (Sweaty Palms guide) on liquid mega caps ---------- */
const GRADES = [['A+', 'The best of the best', 'Best longs: momentum plus big-fund buying'], ['A', 'Excellent relative strength', 'Longs: uptrend, testing the 9/20 EMA'],
  ['B', 'Consolidating but holding', 'Pulling back to the 50-day: wait for either side'], ['C', 'Developing downtrend', 'No longs; short failed rallies'], ['D', 'Bear den', 'Best shorts: below every average']];
window.BPGrades = () => {
  const {D, S, esc, fmt, tv, store} = B(), box = $('#gr-cards'); if (!box) return;
  const cap = +store.get('mega.cap', MKT.megaCap), dv = +store.get('mega.dv', D.mode === 'demo' ? MKT.megaDvDemo : MKT.megaDv);
  const mega = S.filter(s => (s.cap ?? 0) >= cap && (s.dv ?? 0) >= dv);
  const by = Object.fromEntries(GRADES.map(([g]) => [g, []])); let none = 0;
  for (const s of mega) { if (!s.sp) { none++; continue; } by[s.sp.g]?.push({s, vd: window.BPVerdict(s)}); }
  const vr = {good: 0, short: 0, sw: 1, neu: 2, bad: 3};
  const dvTxt = MKT.dvTxt(dv);
  $('#gr-scope').innerHTML = `<b>${mega.length}</b> liquid mega caps: ${MKT.capTxt(cap)}+ market value and ${dvTxt}+ traded a day.${none ? ` ${none} without enough history are not graded.` : ''}`;
  box.innerHTML = GRADES.map(([g, title, sub]) => {
    const bear = g === 'C' || g === 'D', a = by[g].sort((x, y) => vr[x.vd.lv] - vr[y.vd.lv] || (bear ? (x.s.rs ?? 0) - (y.s.rs ?? 0) : (y.s.rs ?? 0) - (x.s.rs ?? 0)));
    const cls = {'A+': 'gap', A: 'ga', B: 'gb', C: 'gc', D: 'gd'}[g];
    return `<section class="gcard ${cls}"><header><b class="gl">${g}</b><div><h3>${esc(title)}</h3><small>${esc(sub)}</small><small>${a.length} ${a.length === 1 ? 'stock' : 'stocks'}${a.length ? ` · <button class="gcopy" type="button" data-g="${g}" title="Download the ${g} names as a TradingView list">Download</button>` : ''}</small></div></header>` +
      (a.length ? `<ul>${a.map(({s, vd}) => `<li><details><summary class="gtop"><b>${esc(s.t)}</b><span class="gpx ${(s.c1 ?? 0) >= 0 ? 'pos' : 'neg'}">${(s.c1 ?? 0) >= 0 ? '+' : ''}${fmt(s.c1, 1)}%</span><span class="vt ${vd.lv}">${esc(vd.v.split(',')[0].replace('Turnaround watch', 'Turnaround'))}</span></summary>` +
        `<p class="gwhy">${esc(vd.why[0].toUpperCase() + vd.why.slice(1))}.</p><p class="gnote">${esc(s.n)} · ${MKT.cur}${fmt(s.px, 2)} · RS ${s.rs ?? '–'} · ${esc(s.sp.note)}${s.sp.acc ? ` · ${s.sp.acc} heavy-volume up day${s.sp.acc > 1 ? 's' : ''}` : ''}</p><a href="${tv(s.t)}" target="_blank" rel="noopener">Chart ↗</a></details></li>`).join('')}</ul>` : '<p class="note gempty">None today.</p>') + '</section>';
  }).join('');
  const n = g => by[g].length;
  const sorted = g => by[g].slice().sort((x, y) => vr[x.vd.lv] - vr[y.vd.lv] || ((g === 'C' || g === 'D') ? (x.s.rs ?? 0) - (y.s.rs ?? 0) : (y.s.rs ?? 0) - (x.s.rs ?? 0))).map(x => x.s.t);
  const sect = g => `###${g} ${GRADES.find(x => x[0] === g)[1]},${sorted(g).join(',')}`;
  $('#gr-tv').onclick = e => { const gs = GRADES.map(x => x[0]).filter(n); if (!gs.length) return B().toast('No graded names today.');
    B().saveFile(gs.map(sect).join(','), 'Setup grades', 'txt', e.currentTarget); };
  box.onclick = e => { const b = e.target.closest('.gcopy'); if (!b) return; const g = b.dataset.g; B().saveFile(sect(g), `Setup grade ${g.replace('+', ' plus')}`, 'txt', b); };
  $('#gr-title').textContent = mega.length ? `Setup grades: ${n('A+')} A+, ${n('A')} A, ${n('B')} B, ${n('C')} C, ${n('D')} D` : 'Setup grades: liquid mega caps';
  window.BPGradesSummary = {total: mega.length, ap: n('A+'), a: n('A'), b: n('B'), c: n('C'), d: n('D'), top: by['A+'].concat(by.A).filter(x => x.vd.lv === 'good').slice(0, 3).map(x => x.s.t), shorts: by.D.concat(by.C).filter(x => x.vd.lv === 'short').slice(0, 3).map(x => x.s.t)};
};

/* ---------- liquid mega caps + industry strength ---------- */
window.BPMega = () => {
  const {D, S, esc, fmt, tv, store} = B();
  const g = D.rotation?.groups ?? [], byG = new Map(g.map(x => [x.g, x])), n = g.length;
  if (!window.__megaInit) {
    window.__megaInit = true;
    $('#mega-cap').value = store.get('mega.cap', MKT.megaCap);
    $('#mega-dv').value = store.get('mega.dv', D.mode === 'demo' ? MKT.megaDvDemo : MKT.megaDv);
    ['#mega-cap', '#mega-dv'].forEach(q => $(q).addEventListener('input', () => {
      store.set('mega.cap', $('#mega-cap').value); store.set('mega.dv', $('#mega-dv').value); window.BPMega(); window.BPGrades?.(); window.BPAI?.(); }));
  }
  const cap = +$('#mega-cap').value, dv = +$('#mega-dv').value;
  const rows = S.filter(s => (s.cap ?? 0) >= cap && (s.dv ?? 0) >= dv).map(s => {
    const x = byG.get(s.ind);
    const vd = window.BPVerdict(s);
    return {...s, gr: x?.rank ?? null, gn: n, gs: x?.score ?? null, gmv: x?.prev != null ? x.prev - x.rank : 0, gh: x?.hist ?? [], vd, vds: {good: 4, short: 3, neu: 2, bad: 1}[vd.lv]};
  });
  const dvTxt = MKT.dvTxt(dv);
  $('#mega-count').innerHTML = `<b>${rows.length}</b> stocks worth ${MKT.capTxt(cap)}+ trading ${dvTxt}+ a day.${rows.length < 10 && dv > MKT.megaLoose ? ' Loosen the daily-volume filter to see more.' : ''}`;
  B().table('mega-tbl', rows, ['t', 'vds', 'ind', 'grp', 'gs', 'gtr', 'px', 'c1', 'r20', 'r63', 'rs', 'vars', 'trd', 'x50', 'adr', 'rv', 'd52', 'ed'], 'gs');
  const inds = {};
  for (const r of rows) (inds[r.ind] ??= {g: byG.get(r.ind), a: []}).a.push(r);
  const list = Object.entries(inds).sort((a, b) => (a[1].g?.rank ?? 1e9) - (b[1].g?.rank ?? 1e9));
  const lv = r => r == null ? 'neu' : r <= n / 4 ? 'good' : r > n * 3 / 4 ? 'bad' : 'neu';
  $('#mega-ind').innerHTML = list.length ? list.map(([k, v]) =>
    `<div class="mi"><span class="lg ${lv(v.g?.rank)}"></span><b>${esc(k)}</b><small class="note">${v.g ? `#${v.g.rank} of ${n} · score ${fmt(v.g.score, 0)}` : 'unranked'}</small>` +
    `<span class="chips">${v.a.sort((a, b) => (b.rs ?? 0) - (a.rs ?? 0)).map(s => `<a class="chip ${window.BPvCls(s)}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs ?? '–'} · ${esc(window.BPVerdict(s).v)}">${esc(s.t)}</a>`).join('')}</span></div>`).join('')
    : '<div class="empty">None match.</div>';
  const top = list.filter(([, v]) => v.g && v.g.rank <= n / 4).map(([k]) => k);
  $('#mega-title').textContent = rows.length ? `${rows.length} liquid mega caps${top.length ? `; strongest groups: ${top.slice(0, 3).join(', ')}` : ''}` : 'Liquid mega caps';
  $('#mega-tv').onclick = e => B().saveFile([...rows].sort((a, b) => (b.gs ?? 0) - (a.gs ?? 0)).map(s => s.t).join(','), 'Liquid mega caps', 'txt', e.currentTarget);
};


/* ---------- Market Monitor (Stockbee-style) ---------- */
const mmRatio = (rows, i, n) => { let u = 0, d = 0; for (let k = Math.max(0, i - n + 1); k <= i; k++) { u += rows[k].up4 ?? 0; d += rows[k].dn4 ?? 0; } return d ? u / d : (u ? 99 : null); };
window.BPMonitor = (nShow) => {
  const {H, fmt, esc, dShort, store} = B(); if (!H.at(-1) || H.at(-1).up4 == null) { if (!document.querySelector('#mm-tbl')) return; $('#mm-tbl').innerHTML = '<div class="empty">Run the updated data job to fill the Market Monitor.</div>'; return; }
  nShow = nShow ?? store.get('mm.n', 20);
  document.querySelectorAll('#mm-n button').forEach(b => { b.setAttribute('aria-pressed', +b.dataset.n === nShow); b.onclick = () => { store.set('mm.n', +b.dataset.n); window.BPMonitor(+b.dataset.n); }; });
  const L = H.length - 1, r5 = mmRatio(H, L, 5), r10 = mmRatio(H, L, 10), last = H[L];
  if (!document.querySelector('#mm-tbl')) { window.BPMM = {r5, r10}; return; }
  const rc = r => r == null ? '' : r >= 2 ? 'g' : r <= 0.5 ? 'r' : 'n';
  const pair = (u, d) => [u > d ? 'g' : '', d > u ? 'r' : ''];
  const box = (l, v, note, cls = '') => `<div class="rd"><span>${l}</span><b class="${cls}">${v}</b><em>${note}</em></div>`;
  const sum = (k, n) => H.slice(-n).reduce((a, x) => a + (x[k] ?? 0), 0);
  $('#mm-reads').innerHTML =
    box('10-day ratio', r10 == null ? '–' : fmt(r10, 2), r10 >= 2 ? 'breakouts working' : r10 <= 0.5 ? 'breakdowns working' : 'choppy: be selective', r10 >= 2 ? 'pos' : r10 <= 0.5 ? 'neg' : '') +
    box('5-day ratio', r5 == null ? '–' : fmt(r5, 2), r5 > r10 ? 'improving' : r5 < r10 ? 'fading' : 'steady', r5 >= 2 ? 'pos' : r5 <= 0.5 ? 'neg' : '') +
    box('Bursts, 10 days', `${sum('up4', 10)} / ${sum('dn4', 10)}`, 'up 4% vs down 4%') +
    box('Quarter trend', `${last.u25q} / ${last.d25q}`, last.u25q > last.d25q ? 'up 25% beats down 25%: bull phase' : 'down 25% beats up 25%: bear phase', last.u25q > last.d25q ? 'pos' : 'neg');
  const rows = H.slice(-nShow).map((x, j) => ({x, i: H.length - nShow + j})).reverse();
  const big = x => x.n && x.up4 >= 0.04 * x.n;
  const th = ['Date', 'Up 4%', 'Down 4%', '5-day ratio', '10-day ratio', 'Up 25% qtr', 'Down 25% qtr', 'Up 25% mo', 'Down 25% mo', 'Up 50% mo', 'Down 50% mo', 'Up 13% 34d', 'Down 13% 34d', '% above 40d', MKT.nSpx];
  $('#mm-tbl').innerHTML = `<table><thead><tr>${th.map((h, k) => `<th class="${k ? 'num' : ''}" style="cursor:default">${h}</th>`).join('')}</tr></thead><tbody>` + rows.map(({x, i}) => {
    const a = mmRatio(H, i, 5), b = mmRatio(H, i, 10), [u4, d4] = pair(x.up4, x.dn4), [uq, dq] = pair(x.u25q, x.d25q), [um, dm] = pair(x.thUp, x.thDn), [u5, d5] = pair(x.up50, x.d50m), [u13, d13] = pair(x.u13, x.d13);
    const t = x.t40 <= 20 ? 'g' : x.t40 >= 80 ? 'r' : '';
    const sp = i > 0 && H[i - 1].spx ? 100 * (x.spx / H[i - 1].spx - 1) : null;
    return `<tr><td>${esc(dShort(x.d))}</td><td class="num mc ${u4}${big(x) ? ' big' : ''}">${x.up4}</td><td class="num mc ${d4}">${x.dn4}</td><td class="num mc ${rc(a)}">${a == null ? '–' : fmt(a, 2)}</td><td class="num mc ${rc(b)}">${b == null ? '–' : fmt(b, 2)}</td>` +
      `<td class="num mc ${uq}">${x.u25q}</td><td class="num mc ${dq}">${x.d25q}</td><td class="num mc ${um}">${x.thUp}</td><td class="num mc ${dm}">${x.thDn}</td><td class="num mc ${u5}">${x.up50}</td><td class="num mc ${d5}">${x.d50m}</td>` +
      `<td class="num mc ${u13}">${x.u13}</td><td class="num mc ${d13}">${x.d13}</td><td class="num mc ${t}">${fmt(x.t40, 0)}%</td><td class="num"><span class="${sp > 0 ? 'pos' : sp < 0 ? 'neg' : ''}">${sp == null ? '–' : (sp > 0 ? '+' : '') + fmt(sp, 2) + '%'}</span></td></tr>`;
  }).join('') + '</tbody></table>';
  $('#mm-title').textContent = r10 == null ? 'Market Monitor' : r10 >= 2 ? `Market Monitor: breakouts are working (10-day ratio ${fmt(r10, 2)})` : r10 <= 0.5 ? `Market Monitor: breakdowns are winning (10-day ratio ${fmt(r10, 2)})` : `Market Monitor: choppy, 10-day ratio ${fmt(r10, 2)}`;
  window.BPMM = {r5, r10};
};

/* ---------- Momentum bursts scanner ---------- */
const LYNCH = ['2', 'L', 'Y', 'N', 'C', 'H'];
window.BPBursts = () => {
  const {D, S, esc, fmt, tv, store, sig} = B(), env = sig()?.env?.[0] ?? 'Two-sided', mm = window.BPMM ?? {};
  const g = D.rotation?.groups ?? [], byG = new Map(g.map(x => [x.g, x])), n = g.length;
  if (!window.__mbInit) { window.__mbInit = true;
    $('#mb-min').value = store.get('mb.min', '5');
    $('#mb-min').addEventListener('input', () => { store.set('mb.min', $('#mb-min').value); window.BPBursts(); });
    document.querySelectorAll('#mb-side button').forEach(b => b.onclick = () => { store.set('mb.side', b.dataset.s); window.BPBursts(); }); }
  const side = store.get('mb.side', 'up'), min = +$('#mb-min').value, up = side === 'up';
  document.querySelectorAll('#mb-side button').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === side));
  const all = S.filter(s => s.mb?.d === side), rows = all.filter(s => s.mb.n >= min).map(s => {
    const e = up ? s.mb.hi * 1.001 : s.mb.lo * 0.999, st = up ? s.mb.lo * 0.999 : s.mb.hi * 1.001, risk = 100 * Math.abs(e - st) / e, x = byG.get(s.ind);
    return {...s, mbn: s.mb.n, mbti: s.mb.ti, mbvr: s.mb.vr, mbe: e, mbs: st, mbr: risk, gr: x?.rank ?? null, gn: n, gs: x?.score ?? null, gmv: x?.prev != null ? x.prev - x.rank : 0, gh: x?.hist ?? []};
  });
  const r10 = mm.r10, fit = r10 == null ? 'neu' : up ? (r10 >= 2 ? 'good' : r10 <= 0.5 ? 'bad' : 'neu') : (r10 <= 0.5 ? 'good' : r10 >= 2 ? 'bad' : 'neu');
  $('#mb-play').innerHTML = `<b>${up ? 'Bullish' : 'Bearish'} bursts in a ${esc(env.toLowerCase())} market, 10-day ratio ${r10 == null ? '–' : fmt(r10, 2)}.</b> ` +
    (fit === 'good' ? 'Conditions favour this side: act on the best-scoring names.' : fit === 'bad' ? 'Conditions work against this side: most of these will fail. Skip or trade very small.' : 'Mixed conditions: only 6-of-6 setups, smaller size, quick profits.');
  $('#mb-count').innerHTML = `<b>${rows.length}</b> of ${all.length} ${up ? 'bullish' : 'bearish'} bursts today score ${min || 'any'}${min ? '+ on 2LYNCH' : ''}.`;
  // say why the list is short instead of leaving it blank
  const L = B().H.at(-1), best = all.length ? Math.max(...all.map(s => s.mb.n)) : 0, big = up ? L.u4a : L.d4a, half = (window.NYSE_HOLIDAYS ?? []).some(h => h[0] === D.asOf && !/^closed|closed all/i.test(h[1]) && /early|1 ?pm|1:00|half/i.test(h[1]));
  const quiet = half ? ' The market closed early that day, so volume was light and few moves qualify.' : '';
  $('#mb-count').innerHTML += !all.length ? ` ${big ?? 0} stocks ${up ? 'rose' : 'fell'} 4%+, but none did it on higher volume than the day before with a close near the ${up ? 'high' : 'low'}.${quiet}`
    : !rows.length ? ` The best score is ${best} of 6, so nothing qualifies: that is a real answer, not missing data.${quiet} <button class="btn" type="button" id="mb-loosen">Show the ${all.filter(s => s.mb.n === best).length} scoring ${best}</button>` : '';
  const lo = $('#mb-loosen'); if (lo) lo.onclick = () => { const o = [...$('#mb-min').options].filter(o => +o.value <= best).sort((a, b) => b.value - a.value)[0]; if (o) { $('#mb-min').value = o.value; $('#mb-min').dispatchEvent(new Event('input')); } };
  B().table('mb-tbl', rows, ['t', 'mbq', 'ind', 'grp', 'c1', 'mbvr', 'mbti', 'rs', 'mbplan', 'ed'], 'mbn');
  $('#mb-title').textContent = all.length ? `Momentum bursts: ${S.filter(s => s.mb?.d === 'up').length} bullish, ${S.filter(s => s.mb?.d === 'dn').length} bearish today` : 'Momentum bursts';
  $('#mb-tv').onclick = e => B().saveFile(rows.map(s => s.t).join(','), 'Momentum bursts', 'txt', e.currentTarget);
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-size]'); if (!b) return;
  const [en, st, rk] = b.dataset.size.split(',');
  document.querySelector(`#sz-side button[data-s="${+st > +en ? 'short' : 'long'}"]`)?.click();
  $('#sz-entry').value = en; $('#sz-stop').value = st; $('#sz-risk').value = rk;
  $('#sz-stop').dispatchEvent(new Event('input', {bubbles: true}));
  B().goTo('sizer');
});
}

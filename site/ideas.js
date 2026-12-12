{
/* Today's trade ideas: a rule-based swing-trading screen.
   1. The market verdict sets how many trades and how much risk.
   2. Candidates: RS 80+, above 50 and 200-day, within 15% of the 52-week high, liquid, not extended,
      in a strong industry group, no earnings within a week.
   3. Each gets a setup (tight-base breakout or pullback to the 20-day), a buy-stop entry, a stop,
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
    type = 'Pullback to 20-day';
    entry = p.hi * 1.002;                                     // buy when it turns up through today's high
    stop = Math.min(p.lo5, p.m20 - 0.5 * p.atr) * 0.995;      // under the recent low / 20-day average
    why = `strong 3-month trend (+${s.r63.toFixed(0)}%), resting at its 20-day average`;
  } else return null;
  const risk = 100 * (entry - stop) / entry;
  if (!(risk >= 1.5 && risk <= 8)) return null;
  const R = entry - stop;
  return {type, entry, stop, risk, t1: entry + 2 * R, t2: entry + 3 * R, why};
}

window.BPPlan = plan;
/* ---------- short setups (stock short or buying puts) ---------- */
function shortPlan(s) {
  const p = s.pl; if (!p) return null;
  const rng = (p.hi10 - p.lo10) / s.px;
  let type, entry, stop, why;
  if (!s.a50 && !s.a200 && s.r5 > 0 && Math.abs(s.px / p.m20 - 1) <= 0.03) {
    type = 'Failed-bounce short';
    entry = p.lo * 0.998;                                      // sell when it turns down through today's low
    stop = Math.max(p.hi10, p.m20 + 0.5 * p.atr) * 1.005;      // above the bounce high / 20-day average
    why = 'downtrend, bounced into its falling 20-day average';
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
   Short: weak (below a falling 200-day or RS 30 or lower), below the 50-day, a short setup, group in the bottom half.
   Size follows the market bias (see signals): full size with the bias, small against it.
   Returns {lv, v, why, plan}. lv: good (long setup), short (short setup), sw (short watch), neu (wait), bad (avoid). */
// 1-month return as a 1-99 percentile against all stocks (cached per data load)
let M1 = null, M1S = null;
const m1Pct = s => { const {S} = B(); if (M1S !== S) { M1S = S; M1 = new Map(); const a = S.filter(x => x.r20 != null).sort((x, y) => x.r20 - y.r20);
  a.forEach((x, i) => M1.set(x.t, Math.round(1 + 98 * i / Math.max(1, a.length - 1)))); } return M1.get(s.t); };
window.BPM1 = m1Pct;

/* ---------- entry quality ---------- */
// Minervini trend template (8 checks, from the data job's bitmask)
const TT = ['above the 150 and 200-day', '150-day above the 200-day', '200-day rising for a month', '50-day above the 150 and 200-day',
  'above the 50-day', '30%+ above the 52-week low', 'within 25% of the 52-week high', 'RS 70+'];
window.BPTT = s => s.tt == null ? null : {n: s.tt, fails: TT.filter((_, i) => !(s.ttm & (1 << i)))};
// base quality: a big down day (5%+ or 2x its normal range) or a big rejection wick on 1.5x volume in the last 10 sessions,
// not on a market-wide selloff and not yet reclaimed = wait
const baseFlag = s => { const b = s.bd != null && s.bd < 10, w = s.rw != null && s.rw < 10; if (!b && !w) return null;
  const d = Math.min(b ? s.bd : 99, w ? s.rw : 99); return {d, why: `${b ? 'a big down day' : 'a big rejection wick'} on heavy volume, not yet reclaimed, ${d === 0 ? 'today' : `${d} session${d > 1 ? 's' : ''} ago`}: wait ${10 - d} more session${10 - d === 1 ? '' : 's'}`}; };
window.BPBaseFlag = baseFlag;
/* Entry readiness 0-100 for a long: tight 10-day range, volume drying up, close to the 50-day (not stretched),
   small risk to the stop, and sitting in the upper part of its 3-month range. */
const lin = (v, good, bad) => v == null || isNaN(v) ? 50 : Math.max(0, Math.min(100, 100 * (bad - v) / (bad - good)));
window.BPReady = s => {
  const x = s.x50, pl = s.pl ? plan(s) : null;
  const tight = lin(s.t10, 6, 20), vol = lin(s.vc, 0.6, 1.3);
  const ext = x == null ? 50 : x < 0 ? lin(-x, 0, 1.5) : x <= 2 ? 100 : lin(x, 2, 5);
  const rk = pl ? pl.risk : s.t10, risk = lin(rk, 4, 10), pos = s.rp == null ? 50 : Math.max(0, Math.min(100, 100 * (s.rp - 40) / 45));
  let score = Math.round(0.25 * tight + 0.2 * vol + 0.2 * ext + 0.2 * risk + 0.15 * pos);
  const bf = baseFlag(s); if (bf) score = Math.min(score, 40);
  const tag = !s.a50 ? ['Below 50-day', 'bad'] : x != null && x > 4 ? ['Extended, wait', 'ext'] : bf ? ['Selling in base', 'bad'] : score >= 70 ? ['Ready', 'good'] : score >= 50 ? ['Forming', 'neu'] : ['Not ready', 'neu'];
  return {score, tag: tag[0], lv: tag[1], ext: tag[1] === 'ext', risk: rk, pl};
};
// shared helpers for chip lists: extra chip class and hover text
window.BPChipX = s => { const r = window.BPReady(s), t = window.BPTT(s);
  return {cls: r.ext ? ' ext' : '', txt: ` · ${r.tag} (readiness ${r.score})${t ? ` · template ${t.n}/8` : ''}`, r}; };
const sizeTxt = m => m >= 1 ? '' : m >= 0.5 ? ', half size' : ', small';
window.BPVerdict = s => {
  const {D, fmt, dWk, sig} = B(), G = sig() ?? {lm: 0.5, sm: 0.5};
  const g = D.rotation?.groups ?? [], n = g.length || 1, gr = g.find(x => x.g === s.ind)?.rank ?? Math.ceil(n / 2);
  const earn = s.ed != null && s.ed >= 0 && s.ed <= 7, $f = v => '$' + fmt(v, 2);
  const rs = s.rs ?? 50, strong = s.a200 && s.u200 !== false && rs >= 50, weak = (!s.a200 && s.u200 === false) || rs <= 30;
  if (weak && !strong) {
    const sp = shortPlan(s);
    if (earn) return {lv: 'neu', v: 'Wait', why: `weak, but earnings ${dWk(s.e)}: gaps make stops unreliable`};
    if (s.x50 != null && s.x50 <= -4) return {lv: 'sw', v: 'Short watch', why: `oversold (${fmt(s.x50, 1)} ATR below its 50-day): wait for a bounce into the 20-day, then short the failure`};
    if (sp && rs <= 40 && !s.a50 && gr > n / 2) return {lv: 'short', v: 'Short setup' + sizeTxt(G.sm), plan: sp,
      why: `${sp.type.toLowerCase()} below ${$f(sp.entry)}, stop ${$f(sp.stop)} (${fmt(sp.risk, 1)}%)`};
    if (sp && rs <= 40 && !s.a50) return {lv: 'sw', v: 'Short watch', plan: sp, why: `${sp.type.toLowerCase()} set up, but its group is not weak (#${gr} of ${n})`};
    if (!s.a50 && rs <= 40) return {lv: 'sw', v: 'Short watch', why: 'downtrend, no entry yet: short a bounce to the 20-day or a break of a tight range'};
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
  const bf = baseFlag(s), T = window.BPTT(s);
  if (rs >= 70 && pl && bf) return {lv: 'neu', v: 'Wait', why: `setup, but ${bf.why}`};
  if (rs >= 70 && pl && T && T.n < 7) return {lv: 'neu', v: 'Wait', why: `setup, but trend template ${T.n}/8 (fails: ${T.fails.join(', ')})`};
  if (rs >= 70 && pl && gr <= n / 2) return {lv: 'good', v: 'Buy setup' + sizeTxt(G.lm), plan: pl,
    why: `${pl.type.toLowerCase()} above ${$f(pl.entry)}, stop ${$f(pl.stop)} (${fmt(pl.risk, 1)}%)`};
  if (rs >= 70) return {lv: 'neu', v: 'Wait', why: pl ? 'setup, but its group is weak' : 'strong, no setup yet'};
  return {lv: 'neu', v: 'Wait', why: `middling RS ${rs}: no edge either side`};
};

/* ---------- setup grades (Sweaty Palms guide) on liquid mega caps ---------- */
const GRADES = [['A+', 'The best of the best', 'Best longs: momentum plus big-fund buying'], ['A', 'Excellent relative strength', 'Longs: uptrend, testing the 9/21 EMA'],
  ['B', 'Consolidating but holding', 'Pulling back to the 50-day: wait for either side'], ['C', 'Developing downtrend', 'No longs; short failed rallies'], ['D', 'Bear den', 'Best shorts: below every average']];
window.BPGrades = () => {
  const {D, S, esc, fmt, tv, store} = B(), box = $('#gr-cards'); if (!box) return;
  const cap = +store.get('mega.cap', '200'), dv = +store.get('mega.dv', D.mode === 'demo' ? '250' : '1000');
  const mega = S.filter(s => (s.cap ?? 0) >= cap && (s.dv ?? 0) >= dv);
  const by = Object.fromEntries(GRADES.map(([g]) => [g, []])); let none = 0;
  for (const s of mega) { if (!s.sp) { none++; continue; } by[s.sp.g]?.push({s, vd: window.BPVerdict(s)}); }
  const vr = {good: 0, short: 0, sw: 1, neu: 2, bad: 3};
  const dvTxt = dv >= 1000 ? `$${dv / 1000}B` : `$${dv}M`;
  $('#gr-scope').innerHTML = `<b>${mega.length}</b> liquid mega caps: $${cap}B+ market value and ${dvTxt}+ traded a day.${none ? ` ${none} without enough history are not graded.` : ''}`;
  box.innerHTML = GRADES.map(([g, title, sub]) => {
    const bear = g === 'C' || g === 'D', a = by[g].sort((x, y) => vr[x.vd.lv] - vr[y.vd.lv] || (bear ? (x.s.rs ?? 0) - (y.s.rs ?? 0) : (y.s.rs ?? 0) - (x.s.rs ?? 0)));
    const cls = {'A+': 'gap', A: 'ga', B: 'gb', C: 'gc', D: 'gd'}[g];
    return `<section class="gcard ${cls}"><header><b class="gl">${g}</b><div><h3>${esc(title)}</h3><small>${esc(sub)} · ${a.length} ${a.length === 1 ? 'stock' : 'stocks'}${a.length ? ` · <button class="gcopy" type="button" data-g="${g}" title="Download the ${g} names as a TradingView list">Download</button>` : ''}</small></div></header>` +
      (a.length ? `<ul>${a.map(({s, vd}) => `<li><div class="gtop"><a href="${tv(s.t)}" target="_blank" rel="noopener"><b>${esc(s.t)}</b></a><span class="gpx">$${fmt(s.px, 2)} <span class="${(s.c1 ?? 0) >= 0 ? 'pos' : 'neg'}">${(s.c1 ?? 0) >= 0 ? '+' : ''}${fmt(s.c1, 1)}%</span></span><span class="vt ${vd.lv}" title="${esc(vd.why)}">${esc(vd.v)}</span></div>` +
        `<small class="gnote">${esc(s.n)} · RS ${s.rs ?? '–'} · ${esc(s.sp.note)}${s.sp.acc ? ` · ${s.sp.acc} heavy-volume up day${s.sp.acc > 1 ? 's' : ''}` : ''}</small><small class="gwhy">${esc(vd.why)}</small></li>`).join('')}</ul>` : '<p class="note gempty">None today.</p>') + '</section>';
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
    $('#mega-cap').value = store.get('mega.cap', '200');
    $('#mega-dv').value = store.get('mega.dv', D.mode === 'demo' ? '250' : '1000');
    ['#mega-cap', '#mega-dv'].forEach(q => $(q).addEventListener('input', () => {
      store.set('mega.cap', $('#mega-cap').value); store.set('mega.dv', $('#mega-dv').value); window.BPMega(); window.BPGrades?.(); }));
  }
  const cap = +$('#mega-cap').value, dv = +$('#mega-dv').value;
  const rows = S.filter(s => (s.cap ?? 0) >= cap && (s.dv ?? 0) >= dv).map(s => {
    const x = byG.get(s.ind);
    const vd = window.BPVerdict(s);
    return {...s, gr: x?.rank ?? null, gn: n, gs: x?.score ?? null, gmv: x?.prev != null ? x.prev - x.rank : 0, gh: x?.hist ?? [], vd, vds: {good: 4, short: 3, neu: 2, bad: 1}[vd.lv]};
  });
  const dvTxt = dv >= 1000 ? `$${dv / 1000}B` : `$${dv}M`;
  $('#mega-count').innerHTML = `<b>${rows.length}</b> stocks worth $${cap}B+ trading ${dvTxt}+ a day.${rows.length < 10 && dv > 250 ? ' Loosen the daily-volume filter to see more.' : ''}`;
  B().table('mega-tbl', rows, ['t', 'vds', 'ind', 'grp', 'gs', 'gtr', 'px', 'c1', 'r20', 'r63', 'rs', 'vars', 'trd', 'x50', 'adr', 'rv', 'd52', 'ed'], 'gs');
  const inds = {};
  for (const r of rows) (inds[r.ind] ??= {g: byG.get(r.ind), a: []}).a.push(r);
  const list = Object.entries(inds).sort((a, b) => (a[1].g?.rank ?? 1e9) - (b[1].g?.rank ?? 1e9));
  const lv = r => r == null ? 'neu' : r <= n / 4 ? 'good' : r > n * 3 / 4 ? 'bad' : 'neu';
  $('#mega-ind').innerHTML = list.length ? list.map(([k, v]) =>
    `<div class="mi"><span class="lg ${lv(v.g?.rank)}"></span><b>${esc(k)}</b><small class="note">${v.g ? `#${v.g.rank} of ${n} · score ${fmt(v.g.score, 0)}` : 'unranked'}</small>` +
    `<span class="chips">${v.a.sort((a, b) => (b.rs ?? 0) - (a.rs ?? 0)).map(s => `<a class="chip ${s.rs >= 80 ? 'h6' : s.rs >= 50 ? 'h3' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs ?? '–'}">${esc(s.t)}</a>`).join('')}</span></div>`).join('')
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
  const th = ['Date', 'Up 4%', 'Down 4%', '5-day ratio', '10-day ratio', 'Up 25% qtr', 'Down 25% qtr', 'Up 25% mo', 'Down 25% mo', 'Up 50% mo', 'Down 50% mo', 'Up 13% 34d', 'Down 13% 34d', '% above 40d', 'S&P 500'];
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
  B().table('mb-tbl', rows, ['t', 'mbq', 'ind', 'grp', 'c1', 'mbvr', 'mbti', 'rs', 'mbplan', 'ed'], 'mbn');
  $('#mb-title').textContent = all.length ? `Momentum bursts: ${S.filter(s => s.mb?.d === 'up').length} bullish, ${S.filter(s => s.mb?.d === 'dn').length} bearish today` : 'Momentum bursts';
  $('#mb-tv').onclick = e => B().saveFile(rows.map(s => s.t).join(','), 'Momentum bursts', 'txt', e.currentTarget);
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-size]'); if (!b) return;
  const [en, st, rk] = b.dataset.size.split(',');
  $('#sz-entry').value = en; $('#sz-stop').value = st; $('#sz-risk').value = rk;
  $('#sz-stop').dispatchEvent(new Event('input', {bubbles: true}));
  B().goTo('sizer');
});
}

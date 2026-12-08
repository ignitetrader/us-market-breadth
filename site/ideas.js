{
/* Today's trade ideas: a rule-based swing-trading screen.
   1. The market verdict sets how many trades and how much risk.
   2. Candidates: RS 80+, above 50 and 200-day, within 15% of the 52-week high, liquid, not extended,
      in a strong industry group, no earnings within a week.
   3. Each gets a setup (tight-base breakout or pullback to the 20-day), a buy-stop entry, a stop,
      2R/3R targets and a share count from the position sizer's account settings. */
const B = () => window.BP;
const $ = s => document.querySelector(s);
const PLAY = {
  Favourable: {n: 3, risk: 1.0, txt: 'Conditions are healthy: up to 3 new trades today at normal size.'},
  Selective: {n: 3, risk: 0.5, txt: 'Signals are mixed: only the best setups, at half size.'},
  Defensive: {n: 2, risk: 0.25, txt: 'Market is weak: treat these as a watchlist. Take at most 2, at quarter size, and only if they trigger on strong volume.'},
};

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

/* One verdict per stock, long or short, used by Heavyweights and Liquid mega caps.
   Returns {lv, v, why, plan}. lv: good (long setup), short (short setup), neu (wait), bad (avoid longs). */
window.BPVerdict = s => {
  const {D, fmt, dWk, sig} = B(), env = sig()?.env?.[0] ?? 'Selective';
  const g = D.rotation?.groups ?? [], n = g.length || 1, gr = g.find(x => x.g === s.ind)?.rank ?? n;
  const earn = s.ed != null && s.ed >= 0 && s.ed <= 7, $f = v => '$' + fmt(v, 2);
  const weak = !s.a200 || s.u200 === false || (s.rs ?? 50) < 40;
  if (weak) {
    const sp = (s.rs ?? 50) <= 40 && !s.a50 && gr > n / 2 && (s.x50 == null || s.x50 > -4) ? shortPlan(s) : null;
    if (sp && earn) return {lv: 'neu', v: 'Wait', why: `short setup, but earnings ${dWk(s.e)}`};
    if (sp) return {lv: 'short', v: env === 'Favourable' ? 'Short setup, small' : 'Short / puts', plan: sp,
      why: `${sp.type.toLowerCase()} below ${$f(sp.entry)}, stop ${$f(sp.stop)} (${fmt(sp.risk, 1)}%)`};
    if (s.x50 != null && s.x50 <= -4) return {lv: 'bad', v: 'Avoid', why: `downtrend but oversold (${fmt(s.x50, 1)} ATR below 50-day): don't short into it`};
    return {lv: 'bad', v: 'Avoid longs', why: !s.a200 ? 'below its 200-day' : (s.rs ?? 50) < 40 ? `weak RS ${s.rs}` : '200-day falling'};
  }
  const pl = s.pl ? plan(s) : null;
  if (earn) return {lv: 'neu', v: 'Wait', why: `earnings ${dWk(s.e)}`};
  if (s.x50 != null && s.x50 > 4) return {lv: 'neu', v: 'Wait', why: `stretched ${fmt(s.x50, 1)} ATR above 50-day`};
  if (!s.a50) return {lv: 'neu', v: 'Wait', why: 'pulling back below its 50-day'};
  if ((s.rs ?? 0) >= 70 && pl && gr <= n / 2) return {lv: 'good', v: env === 'Defensive' ? 'Buy setup, small' : 'Buy setup', plan: pl,
    why: `${pl.type.toLowerCase()} above ${$f(pl.entry)}, stop ${$f(pl.stop)} (${fmt(pl.risk, 1)}%)`};
  if ((s.rs ?? 0) >= 70) return {lv: 'neu', v: 'Wait', why: pl ? 'setup, but its group is weak' : 'strong, no setup yet'};
  return {lv: 'neu', v: 'Wait', why: `middling RS ${s.rs}`};
};

window.BPIdeas = () => {
  const {D, S, esc, fmt, tv, sig, upcoming, whenTxt, dWk, rsBadge} = B(), G = sig();
  const box = $('#ideas-list'); if (!box || !G) return;
  const play = PLAY[G.env[0]] ?? PLAY.Selective;
  const groups = D.rotation?.groups ?? [], gRank = new Map(groups.map(g => [g.g, g.rank])), nG = groups.length || 1;
  const acct = +$('#sz-acct').value || 0, capP = +$('#sz-cap').value || 100;
  const soonEarn = [], cands = [], out = {};
  const drop = r => { out[r] = (out[r] ?? 0) + 1; };
  for (const s of S) {
    if (!s.pl || s.rs == null || s.rs < 80 || !s.a50 || !s.a200 || s.px < 10 || (s.dv ?? 0) < 20 || s.d52 > 15) continue;
    // hard rules (after Jeff Sun's process)
    if (/biotech/i.test(s.ind ?? '')) { drop('biotech'); continue; }
    if (s.u200 === false) { drop('200-day average falling'); continue; }
    if (s.x50 != null && s.x50 > 4) { drop('more than 4 ATR above the 50-day'); continue; }
    if (s.px - s.pl.m20 > 2.5 * s.pl.atr) { drop('stretched above the 20-day'); continue; }
    const gr = gRank.get(s.ind) ?? nG, gp = 100 * (1 - (gr - 1) / nG);
    if (gp < 50) continue;                                    // top half of industry groups only
    const pl = plan(s); if (!pl) continue;
    if (s.ed != null && s.ed >= 0 && s.ed <= 7) { soonEarn.push(s); continue; }
    const score = 0.3 * s.rs + 0.15 * (s.vars ?? s.rs) + 0.25 * gp + 0.2 * (100 - pl.risk * 10) + (s.pl.vdu < 0.8 ? 8 : 0) + (s.adr >= 3 ? 5 : 0);
    cands.push({s, pl, gr, score});
  }
  cands.sort((a, b) => b.score - a.score);
  const per = {}, picks = [], next = [];
  for (const c of cands) { if ((per[c.s.ind] ?? 0) >= 2) continue; per[c.s.ind] = (per[c.s.ind] ?? 0) + 1; (picks.length < play.n ? picks : next).push(c); }
  const ev = upcoming(2).filter(e => e.imp === 'High');
  $('#ideas-play').innerHTML = `<b>${esc(G.env[0])} market.</b> ${esc(play.txt)} Risk per trade: <b>${play.risk}%</b> of the account.` +
    (ev.length ? ` <b>Event risk:</b> ${ev.map(e => `${esc(e.ev)} ${esc(whenTxt(e.d))}`).join(', ')}. Consider waiting until after the release to enter.` : '');
  const $$m = v => '$' + Number(v).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const $$0 = v => '$' + Math.round(v).toLocaleString('en-US');
  box.innerHTML = picks.length ? picks.map((c, i) => {
    const {s, pl} = c, R = pl.entry - pl.stop, a = s.pl.atr, riskD = acct * play.risk / 100, sh = Math.max(0, Math.min(Math.floor(riskD / (pl.entry - pl.stop)), Math.floor(acct * capP / 100 / pl.entry)));
    return `<article class="idea">
      <header><span class="rank">${i + 1}</span><a href="${tv(s.t)}" target="_blank" rel="noopener"><b>${esc(s.t)}</b></a> ${rsBadge(s.rs)}<span class="itype">${esc(pl.type)}</span></header>
      <p class="iname">${esc(s.n)} · ${esc(s.ind)} (group #${c.gr})</p>
      <dl class="ilv"><div><dt>Buy above</dt><dd>${$$m(pl.entry)}</dd></div><div><dt>Stop</dt><dd class="neg">${$$m(pl.stop)} <small>(−${fmt(pl.risk, 1)}%)</small></dd></div>
        <div><dt>Target 1 (2R)</dt><dd class="pos">${$$m(pl.t1)}</dd></div><div><dt>Target 2 (3R)</dt><dd class="pos">${$$m(pl.t2)}</dd></div></dl>
      <p class="imet"><span title="Average daily range, 20 sessions">ADR ${fmt(s.adr, 1)}%</span><span title="Today's volume vs 50-day average">RVOL ${fmt(s.rv, 1)}×</span><span title="ATR multiples above the 50-day average (over 4 = too stretched)">${fmt(s.x50, 1)} ATR over 50d</span><span title="Volatility-adjusted relative strength, 1–99">VARS ${s.vars ?? '–'}</span></p>
      <details class="iplan"><summary>Execution plan</summary><ul>
        <li><b>Entry:</b> wait ~30 min after the open, then buy a break of the 30-minute high, only above ${$$m(pl.entry)}. Don't chase if it opens more than 2% above.</li>
        <li><b>Skip if:</b> it has already run more than ${$$m(0.6 * a)} (60% of ATR) off the day's low when it triggers${(s.cap ?? 0) < 200 ? ', or volume is light (want relative volume 1.5× or more at entry)' : ''}.</li>
        <li><b>3 stops:</b> sell a third at ${$$m(pl.entry - R / 3)}, a third at ${$$m(pl.entry - 2 * R / 3)}, the rest at ${$$m(pl.stop)}. Average loss ≈ 0.67R instead of 1R.</li>
        <li><b>Take profits:</b> sell a third at ${$$m(pl.t1)} (2R). Start trimming into strength near ${$$m(s.pl.m50 + 6 * a)} (about 6 ATR above the 50-day).</li>
        <li><b>Trail:</b> exit the rest on a close below the 10-day average (now ${$$m(s.pl.m10 ?? s.pl.m20)}).</li>
      </ul></details>
      <p class="iwhy">Why: RS ${s.rs}, group ranked #${c.gr} of ${nG}, ${fmt(s.d52, 1)}% off its 52-week high, ${esc(pl.why)}.</p>
      <p class="ish">${sh ? `<span>${sh} shares (${$$0(sh * pl.entry)}) risks ${$$0(sh * (pl.entry - pl.stop))} on a ${$$0(acct)} account.</span>` : '<span>Set your account size in the position sizer.</span>'}
        <span class="ibtns"><button class="btn sm" data-log="${esc(s.t)},${pl.entry.toFixed(2)},${pl.stop.toFixed(2)},${sh},${esc(pl.type)}">Log trade</button><button class="btn sm" data-size="${pl.entry.toFixed(2)},${pl.stop.toFixed(2)},${play.risk}">Size it</button></span></p>
    </article>`; }).join('')
    : `<div class="empty">No stock passes every rule today. That is a signal too: on days like this, most swing traders stay patient and wait.</div>`;
  const outTxt = Object.entries(out).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${n} ${r}`).join(' · ');
  $('#ideas-out').textContent = outTxt ? `Strong stocks rejected by the hard rules today: ${outTxt}.` : '';
  $('#ideas-next').innerHTML = next.length ? next.slice(0, 8).map(c => `<a class="chip" href="${tv(c.s.t)}" target="_blank" rel="noopener" title="${esc(c.pl.type)} · buy above ${$$m(c.pl.entry)}, stop ${$$m(c.pl.stop)}">${esc(c.s.t)}</a>`).join('') : '<span class="note">None.</span>';
  $('#ideas-earn').innerHTML = soonEarn.length ? soonEarn.slice(0, 12).map(s => `<a class="chip" href="${tv(s.t)}" target="_blank" rel="noopener" title="Earnings ${esc(dWk(s.e))}">${esc(s.t)} <small>${esc(dWk(s.e))}</small></a>`).join('') : '<span class="note">None.</span>';
  window.BPIdeasSummary = {n: picks.length, max: play.n, top: picks.slice(0, 3).map(c => c.s.t), env: G.env[0]};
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
      store.set('mega.cap', $('#mega-cap').value); store.set('mega.dv', $('#mega-dv').value); window.BPMega(); }));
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
  $('#mega-tv').onclick = () => {
    const t = [...rows].sort((a, b) => (b.gs ?? 0) - (a.gs ?? 0)).map(s => s.t).join(',');
    navigator.clipboard?.writeText(t).then(() => B().toast(`Copied ${rows.length} tickers`), () => B().toast(t));
  };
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
  const {D, S, esc, fmt, tv, store, sig} = B(), env = sig()?.env?.[0] ?? 'Selective', mm = window.BPMM ?? {};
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
  $('#mb-tv').onclick = () => { const t = rows.map(s => s.t).join(','); navigator.clipboard?.writeText(t).then(() => B().toast(`Copied ${rows.length} tickers`), () => B().toast(t)); };
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-size]'); if (!b) return;
  const [en, st, rk] = b.dataset.size.split(',');
  $('#sz-entry').value = en; $('#sz-stop').value = st; $('#sz-risk').value = rk;
  $('#sz-stop').dispatchEvent(new Event('input', {bubbles: true}));
  B().goTo('sizer');
});
}

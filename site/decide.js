{
/* Decision box, one-line takeaways and "data as of" stamps.
   Colour rule used everywhere: green = supportive, grey = neutral/mixed, red = caution. */
const B = () => window.BP;
const LV = {good: 'good', warn: 'neu', neu: 'neu', bad: 'bad'};

/* ---------- freshness ---------- */
function freshness() {
  const {D, parseD, tradingDaysAhead, isHoliday, todayStr} = B();
  // trading sessions between the data's last session and today (0 = current)
  let behind = 0; const d = parseD(D.asOf), t = parseD(todayStr());
  while (d < t) { d.setDate(d.getDate() + 1); const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (d.getDay() > 0 && d.getDay() < 6 && !isHoliday(s) && d < t) behind++; }
  const upd = new Date(D.generatedAt), ageH = (Date.now() - upd) / 36e5;
  return {behind, stale: behind >= 2, upd: upd.toLocaleString('en-US', {weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}), ageH};
}
const stamp = kind => {
  const {D, dWk, X} = B(), f = freshness();
  if (kind === 'px') return `<span class="asof ${f.stale ? 'stale' : ''}" title="Prices through the ${esc(dWk(D.asOf))} session; file built ${esc(f.upd)}">Data as of ${esc(dWk(D.asOf))}${f.stale ? ' · out of date' : ''}</span>`;
  if (kind === 'cal') return `<span class="asof ${f.ageH > 48 ? 'stale' : ''}">Calendar updated ${esc(f.upd)}</span>`;
  if (kind === 'news') { const n = X().news; const ts = n?.length ? new Date(n[0].ts).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : null;
    return `<span class="asof ${f.ageH > 24 ? 'stale' : ''}">${ts ? `Latest headline ${esc(ts)}` : `Updated ${esc(f.upd)}`}</span>`; }
  return '';
};
const esc = v => B().esc(v);


/* ---------- heavyweights: $5B+ a day over 10 sessions, with a verdict each ---------- */
window.BPHeavy = () => {
  const {D, S, esc, fmt, tv, rsBadge, sig, dWk} = B(), G = sig();
  const g = D.rotation?.groups ?? [], byG = new Map(g.map(x => [x.g, x])), n = g.length || 1;
  const vol = s => s.dv10 ?? s.dv ?? 0;
  let rows = S.filter(s => vol(s) >= 5000), demo = false;
  if (rows.length < 5 && D.mode === 'demo') { rows = [...S].sort((a, b) => vol(b) - vol(a)).slice(0, 12); demo = true; }
  rows = rows.sort((a, b) => vol(b) - vol(a)).slice(0, 20);
  const verdict = s => { const r = window.BPVerdict(s); return [r.lv, r.v, r.why]; };
  const bn = v => v >= 1000 ? `$${fmt(v / 1000, 1)}B` : `$${fmt(v, 0)}M`;
  $('#hv-sub').textContent = demo ? 'Demo data has no $5B-a-day stocks, so this shows the 12 most traded. On your live site: stocks averaging $5B+ a day over the last 10 sessions.'
    : `${rows.length} stocks averaging $5B+ traded a day over the last 10 sessions: where the big money is.`;
  $('#hv-list').innerHTML = rows.length ? rows.map(s => {
    const [lv, v, why] = verdict(s), gq = byG.get(s.ind);
    return `<li><a class="hv-t" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)}">${esc(s.t)}</a>` +
      `<span class="hv-m">${rsBadge(s.rs)}<span class="tdots" title="Above 20 / 50 / 200-day">${[s.a20, s.a50, s.a200].map(b => `<i style="background:${b ? 'var(--up)' : 'var(--dn)'}"></i>`).join('')}</span><small>${bn(vol(s))}/day</small></span>` +
      `<span class="vt ${lv}">${esc(v)}</span>` +
      `<small class="hv-why">${esc(s.ind ?? '')}${gq ? ` (group #${gq.rank})` : ''} · <span class="${s.r20 >= 0 ? 'pos' : 'neg'}">${s.r20 >= 0 ? '+' : ''}${fmt(s.r20, 1)}% 1M</span> · ${esc(why)}</small></li>`;
  }).join('') : '<li class="empty">No stock averaged $5B a day over the last 10 sessions.</li>';
};

/* ---------- decision box ---------- */
window.BPDecide = () => {
  const {H, fmt, sgn, X, sig, upcoming, dWk, whenTxt, D} = B(), G = sig(); if (!G) return;
  const L = H.at(-1), P = H.at(-2) ?? L;
  // exposure on each side from the balance of the checks (0 = all bearish, 2 = all bullish)
  const LB = [[1.75, '80–100%'], [1.5, '60–80%'], [1.2, '40–60%'], [0.9, '20–40%'], [0.5, '0–20%'], [-1, '0–10%']];
  const SB = [[1.5, '0–10%'], [1.2, '0–20%'], [0.9, '20–40%'], [0.5, '40–60%'], [0.25, '60–80%'], [-1, '80–100%']];
  const le = LB.find(b => G.pts >= b[0])[1], se = SB.find(b => G.pts >= b[0])[1];
  const side = G.side, lvL = side === 'long' ? 'good' : side === 'both' ? 'neu' : 'bad', lvS = side === 'short' ? 'short' : side === 'both' ? 'neu' : 'bad';
  $('#dk-exp').innerHTML = `<span class="dk-side ${lvL}">Long ${le}</span><span class="dk-side ${lvS}">Short ${se}</span>`; $('#dk-exp').className = '';
  const what = {'Long bias': 'press longs, shorts only as small hedges', 'Lean long': 'favour longs, small shorts on clean breakdowns',
    'Two-sided': 'trade both sides at half size', 'Lean short': 'favour shorts, longs only in rare leaders', 'Short bias': 'press shorts and puts, skip most longs'}[G.env[0]] ?? '';
  $('#dk-title').textContent = `${G.env[0]}: ${what}${G.wash ? ' (washed out: no new shorts after a flush)' : G.hot ? " (stretched: don't chase longs)" : ''}`;
  const pick = ['Breadth score', 'Breakout odds', 'Long-term trend', 'S&P 500 trend', 'Big-money selling', 'Fear gauge (VIX)'];
  const key = [...pick.map(n => G.out.find(o => o.name === n)).filter(Boolean), ...G.out.filter(o => !pick.includes(o.name))];
  $('#dk-sig').innerHTML = key.map(o => `<li><i class="lg ${LV[o.lvl]}"></i><b>${esc(o.name)}</b><span>${esc(o.text)}</span></li>`).join('');
  // what changed since the previous session
  const ch = [], add = (lv, t) => ch.push(`<li><i class="lg ${lv}"></i><span>${t}</span></li>`);
  const ds = L.score - P.score;
  add(ds > 1 ? 'good' : ds < -1 ? 'bad' : 'neu', `Breadth score ${fmt(P.score, 0)} → <b>${fmt(L.score, 0)}</b> (${sgn(ds, 1)})${L.regime !== P.regime ? `, regime changed from ${esc(P.regime)} to <b>${esc(L.regime)}</b>` : ''}`);
  const d50 = L.p50 - P.p50;
  add(d50 > 0.5 ? 'good' : d50 < -0.5 ? 'bad' : 'neu', `Stocks above 50-day average ${fmt(P.p50, 0)}% → <b>${fmt(L.p50, 0)}%</b>`);
  const nn = L.nh52 - L.nl52, pn = P.nh52 - P.nl52;
  add(nn > 0 ? 'good' : nn < 0 ? 'bad' : 'neu', `Net 52-week highs ${sgn(pn, 0)} → <b>${sgn(nn, 0)}</b>`);
  if ((P.mcc <= 0) !== (L.mcc <= 0)) add(L.mcc > 0 ? 'good' : 'bad', `McClellan oscillator crossed ${L.mcc > 0 ? 'above' : 'below'} zero`);
  const vix = (D.indices ?? []).find(i => i.sym === '^VIX');
  if (vix) add(vix.c1 < -3 ? 'good' : vix.c1 > 5 ? 'bad' : 'neu', `VIX ${sgn(vix.c1, 1)}% to <b>${fmt(vix.last, 1)}</b>`);
  const spx = (D.indices ?? []).find(i => i.sym === '^GSPC');
  if (spx?.spark?.length > 6) { const v = spx.spark; let k = 0; for (let i = v.length - 1; i > 0 && v[i] > v[i - 1]; i--) k++;
    if (k >= 4) add('neu', `S&amp;P 500 up <b>${k} days in a row</b>: after streaks like this, avoid chasing and favour tight entries`); }
  const dd = X().dist?.['^GSPC'];
  if (dd?.dates?.includes(D.asOf)) add('bad', 'New distribution day on the S&P 500 (heavy-volume decline)');
  $('#dk-chg').innerHTML = ch.join('');
  // big events in the next 2 trading days
  const soon = upcoming(3).filter(e => e.imp === 'High');
  const ev = $('#dk-event');
  if (soon.length) { ev.hidden = false; ev.innerHTML = `<b>Heads up:</b> ${soon.map(e => `${esc(e.ev)} ${esc(whenTxt(e.d))} (${esc(dWk(e.d))})`).join(' and ')}. Big events can swing the market either way; many traders wait for the reaction before adding full size.`; }
};
const $ = s => document.querySelector(s);

/* ---------- takeaways ---------- */
const med = a => B().med(a);
const T = {
  ideas() { const G = window.BPGradesSummary; if (!G || !G.total) return null;
    const up = G.ap + G.a, dn = G.c + G.d;
    return [up > dn ? 'good' : dn > up ? 'bad' : 'neu', `${G.ap} A+ and ${G.a} A grades against ${G.c} C and ${G.d} D among ${G.total} liquid mega caps. ${G.top.length ? `Long setups: ${G.top.join(', ')}.` : 'No A-grade long setup.'} ${G.shorts?.length ? `Short setups: ${G.shorts.join(', ')}.` : 'No C/D short setup.'}`]; },
  breadth() { const {H} = B(), L = H.at(-1), ap = 100 * L.adv / Math.max(1, L.adv + L.dec), tot = (L.s1 ?? 0) + (L.s2 ?? 0) + (L.s3 ?? 0) + (L.s4 ?? 0);
    const s2 = tot ? 100 * L.s2 / tot : null, s4 = tot ? 100 * L.s4 / tot : null, hl = L.nh52 - L.nl52;
    const lv = ap >= 60 && hl > 0 && (s2 == null || s2 >= s4) ? 'good' : ap <= 40 && hl < 0 ? 'bad' : 'neu';
    const st = s2 == null ? '' : s2 >= 50 ? ` Most stocks (${Math.round(s2)}%) are in Stage 2 uptrends: a healthy market.` : s4 >= 50 ? ` ${Math.round(s4)}% of stocks are in Stage 4 downtrends: a bear-market backdrop, so favour cash or shorts.` : ` Stage 2 ${Math.round(s2)}% vs Stage 4 ${Math.round(s4)}%: a mixed backdrop.`;
    return [lv, `${Math.round(ap)}% of stocks are up today and new highs ${hl >= 0 ? 'lead' : 'trail'} new lows ${L.nh52} to ${L.nl52}.${st}`]; },
  trend() { const {H, fmt, sgn} = B(), L = H.at(-1), W = H.at(-6) ?? H[0], ch = L.score - W.score;
    return [L.score >= 50 && ch >= 0 ? 'good' : L.score < 35 || ch < -10 ? 'bad' : 'neu',
      `Breadth is ${fmt(L.score, 0)} (${L.regime.toLowerCase()}) and ${Math.abs(ch) < 2 ? 'flat' : ch > 0 ? 'rising' : 'falling'} (${sgn(ch, 0)} in a week). ${L.score >= 50 && ch >= 0 ? 'Most stocks are taking part.' : ch > 0 ? 'Improving, but not yet strong.' : 'Participation is weakening.'}`]; },
  indexes() { const {D, fmt} = B(), sp = D.indices?.find(i => i.sym === '^GSPC'), vx = D.indices?.find(i => i.sym === '^VIX'); if (!sp) return null;
    const lv = sp.a50 && sp.a200 && (!vx || vx.last < 25) ? 'good' : !sp.a200 || (vx && vx.last >= 30) ? 'bad' : 'neu';
    const tr = sp.a50 && sp.a200 ? ['an uptrend', 'good'] : sp.a200 ? ['a pullback in an uptrend', 'neu'] : sp.a50 ? ['a rebound inside a downtrend', 'neu'] : ['a downtrend', 'bad'];
    const vw = vx ? (vx.last < 15 ? ['calm', 'good'] : vx.last < 25 ? ['normal', 'good'] : vx.last < 30 ? ['stressed', 'bad'] : ['panic', 'bad']) : null;
    return [lv, `S&P 500 is ${sp.a50 && sp.a200 ? 'above its 50 and 200-day: an uptrend' : sp.a200 ? 'above its 200-day but below its 50-day: a pullback in an uptrend' : sp.a50 ? 'back above its 50-day but still below its 200-day: a rebound inside a downtrend' : 'below its 50 and 200-day: a downtrend'}${vx ? `; VIX ${fmt(vx.last, 1)} is ${vw[0]}` : ''}.`,
      [[': ', tr[0], tr[1]], ...(vw ? [[' is ', vw[0], vw[1]]] : [])]]; },
  events() { const {upcoming, dWk} = B(), u = upcoming(), hi = u.filter(e => e.imp === 'High');
    return hi.length ? ['neu', `${hi.length} high-impact event${hi.length > 1 ? 's' : ''} ahead: ${hi.slice(0, 3).map(e => `${e.ev.replace(' (FOMC)', '')} ${dWk(e.d)}`).join(', ')}${hi.length > 3 ? ' and more' : ''}. Expect bigger swings around these days.`]
      : ['good', 'No high-impact events in the next 10 trading days.']; },
  participation() { const {H, fmt} = B(), L = H.at(-1);
    return [L.p50 >= 60 && L.p200 >= 50 ? 'good' : L.p50 < 40 || L.p200 < 35 ? 'bad' : 'neu',
      `${fmt(L.p50, 0)}% of stocks are above their 50-day and ${fmt(L.p200, 0)}% above their 200-day. ${L.p50 > L.p200 + 15 ? 'A short-term bounce inside a longer downtrend.' : L.p200 >= 50 ? 'Most stocks are in long-term uptrends.' : L.p50 >= 50 ? 'Short-term trend is fine; long-term is still mixed.' : 'Most stocks are in downtrends.'}`]; },
  'highs-lows'() { const {H} = B(), L = H.at(-1);
    return [L.nh52 > L.nl52 && L.nh1m > L.nl1m ? 'good' : L.nh52 < L.nl52 && L.nh1m < L.nl1m ? 'bad' : 'neu',
      `${L.nh52} new 52-week highs vs ${L.nl52} lows; ${L.nh1m} vs ${L.nl1m} on a 1-month basis. ${L.nh52 > L.nl52 ? 'Leaders are breaking out.' : L.nh1m > L.nl1m ? 'Short-term improving, long-term lows still dominate.' : 'More stocks are breaking down than out.'}`]; },
  ad() { const {H, fmt, sgn} = B(), L = H.at(-1), M = H.at(-21) ?? H[0], up = L.adl > M.adl;
    return [up && L.mcc > 0 ? 'good' : !up && L.mcc < 0 ? 'bad' : 'neu', `A/D line is ${up ? "rising" : "falling"} over the last month and the McClellan oscillator is ${sgn(L.mcc, 0)} (${L.mcc > 0 ? 'positive' : 'negative'} momentum).`]; },
  sectors() { const M = window.BPMoneySum; if (!M) return null;
    const ls = a => a.length ? a.join(', ') : 'none';
    return [M.lv, `${M.risk}. Leading (longs): ${ls(M.lead)}. Improving (early longs): ${ls(M.imp)}. Lagging (shorts): ${ls(M.lag)}.`,
      [['', M.risk, M.lv], ['. ', 'Leading (longs)', 'good'], ['. ', 'Improving (early longs)', 'imp'], ['. ', 'Lagging (shorts)', 'bad']]]; },
  etfs() { const {D, fmt, sgn} = B(), E = (D.etfs ?? []).filter(e => e.vs != null && e.sym !== 'SPY'); if (!E.length) return null;
    const beat = E.filter(e => e.vs > 0).length, top = [...E].sort((a, b) => b.vs - a.vs)[0];
    return [beat / E.length >= 0.5 ? 'good' : beat / E.length < 0.3 ? 'bad' : 'neu', `${beat} of ${E.length} ETFs beat SPY over 3 months. Strongest: ${top.sym} (${sgn(top.vs)} pts vs SPY).`]; },
  themes() { const T = window.BPThemesSum; if (!T?.L1) return null;
    const b = T.best, l = T.L1, sl = T.slip;
    const txt = `Leader: ${l.g} (#${l.now}, ${l.hold.toLowerCase()}). ${b ? `Riser to watch: ${b.g} (${b.ago} → ${b.now}, ${b.steam.toLowerCase()})` : 'No group is rising from the middle'}.${sl ? ` Slipping: ${sl.g} (${sl.ago} → ${sl.now}).` : ''}`;
    return [b ? 'good' : 'neu', txt, [['Leader: ', l.g, 'neu'], ...(b ? [['Riser to watch: ', b.g, 'good']] : []), ...(sl ? [['Slipping: ', sl.g, 'bad']] : [])]]; },
  ai() { return themeTake('ai'); },
  food() { return themeTake('food'); },
  leaders() { const {D} = B(), g = D.rotation?.groups ?? []; if (!g.length) return null;
    const w = g.filter(x => x.n >= 4).slice(-3).reverse();
    return ['neu', `Longs: look first in ${g.slice(0, 3).map(x => x.g).join(', ')}. Shorts: look first in ${w.map(x => x.g).join(', ')}.`]; },
  screener() { const {S, fmt} = B(), n = S.filter(s => s.rs >= 80 && s.a50).length, nh = S.filter(s => s.d52 != null && s.d52 <= 5).length, pc = 100 * nh / S.length;
    const w = S.filter(s => s.rs != null && s.rs <= 20 && !s.a50 && !s.a200).length;
    return [n > w ? 'good' : w > n ? 'bad' : 'neu', `${n} strong stocks (RS 80+, above the 50-day) for longs and ${w} weak ones (RS 20 or lower, below the 50 and 200-day) for shorts; ${nh} (${fmt(pc, 0)}%) are within 5% of a 52-week high. ${n > 2 * w ? 'The long side has far more candidates.' : w > 2 * n ? 'The short side has far more candidates.' : 'Candidates on both sides.'}`]; },
  rs() { const {S} = B(), n = S.filter(s => s.rs >= 80 && s.a50).length, pc = n / S.length;
    const w = S.filter(s => s.rs != null && s.rs <= 20 && !s.a50).length;
    return [pc >= 0.12 ? 'good' : pc < 0.05 ? 'bad' : 'neu', `${n} stocks have RS 80+ above their 50-day (the long shortlist); ${w} have RS 20 or lower below it (the short shortlist, see the Short setups preset).`]; },
  pullbacks() { const {fmt} = B(), Ms = window.BPChaseShown && [window.BPChaseShown()].map(d => window.BPChaseMkt(d)).filter(M => M.total); if (!Ms?.length) return null;
    return [Ms.some(M => M.hot) ? 'neu' : Ms.every(M => M.zone >= M.ext) ? 'good' : 'neu', Ms.map(M => M.side === 'short'
      ? `Of ${M.total} weak stocks, ${M.zone} are in the short zone, ${M.near} are close and ${M.ext} (${fmt(M.pct, 0)}%) have flushed too far to short.${M.hot ? ' The selloff is stretched too, so wait for bounces.' : ''}`
      : `Of ${M.total} leaders, ${M.zone} are in the buy zone, ${M.near} are close and ${M.ext} (${fmt(M.pct, 0)}%) are too extended to buy.${M.hot ? ' The market rally is stretched too, so stick to the buy zone.' : ''}`).join(' ')]; },
  shorts() { const {S, sig} = B(), w = S.filter(s => s.rs != null && s.rs <= 30 && !s.a50 && (s.dv ?? 0) >= 20 && !s.a200 && s.u200 === false), set = w.filter(s => window.BPVerdict(s).lv === 'short').length, G = sig();
    return [G?.side === 'short' ? 'bad' : G?.side === 'both' ? 'neu' : 'good', `${w.length} weak stocks in Stage 4 downtrends, ${set} with a short entry today. Market bias: ${G?.env?.[0] ?? '–'}${G?.side === 'long' ? ', so keep shorts small' : G?.side === 'short' ? ', so this is where to press' : ', so half size'}.${G?.wash ? ' The market is washed out: wait for bounces to fail.' : ''}`]; },
  'near-highs'() { const {S, fmt} = B(), n = S.filter(s => s.d52 != null && s.d52 <= 5).length, pc = 100 * n / S.length;
    return [pc >= 15 ? 'good' : pc < 5 ? 'bad' : 'neu', `${n} stocks (${fmt(pc, 0)}%) are within 5% of a 52-week high. ${pc >= 15 ? 'Plenty of breakout candidates for longs.' : pc < 5 ? 'Few stocks near highs: long breakouts are scarce, the short side has more to work with.' : 'A moderate number of long candidates.'}`]; },
  momentum() { const {S, fmt} = B(), n = S.filter(s => s.r20 >= 20).length, pc = 100 * n / S.length;
    return [pc >= 8 ? 'good' : pc < 2 ? 'bad' : 'neu', `${n} stocks (${fmt(pc, 1)}%) are up 20% or more in a month. ${pc >= 8 ? 'Strong momentum environment.' : pc < 2 ? 'Momentum is thin.' : 'Momentum is selective.'}`]; },
  monitor() { const M = window.BPMM; if (!M || M.r10 == null) return null; const {fmt} = B();
    return [M.r10 >= 2 ? 'good' : M.r10 <= 0.5 ? 'bad' : 'neu', `10-day burst ratio ${fmt(M.r10, 2)} (5-day ${fmt(M.r5, 2)}). ${M.r10 >= 2 ? 'Breakouts are following through: favour long momentum bursts.' : M.r10 <= 0.5 ? 'Breakdowns dominate: favour shorts or puts, keep longs small.' : 'Choppy: only the best setups, take profits quickly.'}`]; },
  sessions() { const {H} = B(), n = H.slice(-60).filter(x => x.score >= 50).length, n10 = H.slice(-10).filter(x => x.score >= 50).length;
    return [n10 >= 7 ? 'good' : n10 <= 3 ? 'bad' : 'neu', `${n} of the last 60 sessions and ${n10} of the last 10 had breadth of 50 or more.`]; },
  'r-top'() { const {D} = B(), g = (D.rotation?.groups ?? []).slice(0, 7); if (!g.length) return null; const nw = g.filter(x => x.prev == null || x.prev > 7).length;
    return [nw >= 4 ? 'neu' : 'good', `Top 3 groups: ${g.slice(0, 3).map(x => x.g).join(', ')}. ${nw} of the top 7 are new this week${nw >= 4 ? ': leadership is rotating fast' : ': leadership is stable'}.`]; },
  'r-hl'() { return T['highs-lows'](); },
  'r-flow'() { const {D} = B(), t = D.rotation?.tiers ?? []; if (!t.length) return null; const s = [...t].sort((a, b) => b.points - a.points);
    return [/Small|Mid/.test(s[0].tier) ? 'good' : 'neu', `Money is favouring ${s[0].tier.toLowerCase()} stocks most and ${s.at(-1).tier.toLowerCase()} least. ${/Small|Mid/.test(s[0].tier) ? 'Smaller stocks leading usually means a healthy, broad market.' : 'Big stocks leading means a narrower market.'}`]; },
  'h-now'() { const {H, fmt} = B(), L = H.at(-1), p = 100 * H.filter(x => x.score < L.score).length / H.length;
    return [p >= 60 ? 'good' : p <= 25 ? 'bad' : 'neu', `Today's breadth score is higher than ${fmt(p, 0)}% of the ${H.length} sessions on record.`]; },
  'h-charts'() { const {H, fmt} = B(), L = H.at(-1), M = H.at(-64) ?? H[0]; if (!L.spx || !L.rut || !M.spx || !M.rut) return null;
    const pc = k => L[k] && M[k] ? 100 * (L[k] / M[k] - 1) : null, a = pc('spx'), n = pc('ndx'), b = pc('rut'), f = v => (v >= 0 ? '+' : '') + fmt(v) + '%';
    const lead = n == null ? '' : n > a ? ' Nasdaq is ahead of the S&P 500, so tech and growth lead.' : ' Nasdaq trails the S&P 500, so tech and growth are lagging.';
    return [b > a && (n == null || n >= a) ? 'good' : b < a && n != null && n < a ? 'bad' : 'neu', `Over 3 months: S&P 500 ${f(a)}${n == null ? '' : `, Nasdaq ${f(n)}`}, Russell 2000 ${f(b)}. Small caps are ${b > a ? 'leading (broad market)' : 'lagging (narrow market)'}.${lead}`]; },
  'h-sectors'() { return T.sectors(); },
  history() { const {H, fmt} = B(), L = H.at(-1); if (L.a20 == null) return null; const t20 = L.a20 + L.b20, t50 = L.a50 + L.b50, p20 = t20 ? 100 * L.a20 / t20 : 0, p50 = t50 ? 100 * L.a50 / t50 : 0;
    const st = p20 >= 80 || p50 >= 80 ? 'overbought: rallies often pause here' : p20 <= 20 || p50 <= 20 ? 'washed out: watch for the 20-day line to turn up' : p20 > p50 ? 'short-term breadth is improving' : 'short-term breadth is weaker than medium-term';
    return [L.u45 >= 2 * Math.max(1, L.d45) && p50 >= 50 ? 'good' : L.d45 >= 2 * Math.max(1, L.u45) && p50 < 50 ? 'bad' : 'neu', `${L.u45} stocks up 4.5%+ vs ${L.d45} down; ${fmt(p20, 0)}% above the 20-day and ${fmt(p50, 0)}% above the 50-day: ${st}.`]; },
  flow() { return T['r-flow'](); },
  'h-commod'() { const {D} = B(), E = (D.etfs ?? []).filter(e => /Commodit/.test(e.grp)); if (!E.length) return null; const up = E.filter(e => e.a50 && e.a200);
    return ['neu', `${up.length} of ${E.length} in uptrends${up.length ? `: ${up.slice(0, 5).map(e => e.sym).join(', ')}` : ''}.`]; },
};
const KIND = {workflow: null, events: 'cal', news: 'news', sizer: null, journal: null, education: null, glossary: null, 'h-how': null, 'h-data': null, 'r-read': 'px', start: 'px'};

/* screener presets + hide empty news */
window.BPScr = p => {
  document.querySelectorAll('#screener .scr-pane').forEach(x => x.hidden = x.dataset.p !== p);
  document.querySelectorAll('#scr-tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === p));
  B().store?.set('scr', p); window.dispatchEvent(new Event('resize'));
};
document.addEventListener('click', e => { const b = e.target.closest('#scr-tabs button'); if (b) window.BPScr(b.dataset.p); });
window.BPClean = () => {
  window.BPScr(B().store?.get('scr', 'rs') ?? 'rs');
  if (!(B().X().news?.length)) { document.querySelector('#news')?.classList.add('gone'); document.querySelector('.snav a[href="#news"]')?.remove(); }
};

// colour the verdict words of a takeaway: t[2] = [[text just before, words to colour, 'good' | 'neu' | 'bad'], ...]
const hl = t => { let h = esc(t[1]); for (const [pre, ph, lv] of t[2] ?? []) { const a = esc(pre), e = esc(ph), m = h.lastIndexOf(a + e); if (m >= 0) h = h.slice(0, m + a.length) + `<b class="tk-${lv}">${e}</b>` + h.slice(m + a.length + e.length); } return h; };
function themeTake(k) { const A = window.BPThemeSum?.[k]; if (!A) return null; const {fmt} = B();
  return [A.lv, `${A.call}. ${fmt(A.tA50, 0)}% of ${A.name} stocks are above their 50-day vs ${fmt(A.mkA50, 0)}% of all stocks. Strongest layer: ${A.tBest}; weakest: ${A.tWorst}.`, [['', A.call, A.lv], ['Strongest layer: ', A.tBest, 'good'], ['weakest: ', A.tWorst, 'bad']]]; }
window.BPTake = v => {
  const main = document.querySelector({main: '#v-main', rot: '#v-rot', hist: '#v-hist'}[v]); if (!main) return;
  for (const sec of main.querySelectorAll(':scope > section')) {
    const id = sec.id, kind = id in KIND ? KIND[id] : 'px';
    let t = null; try { t = T[id]?.(); } catch (e) { console.error(id, e); }
    if (!t && !kind) continue;
    sec.querySelector('.takewrap')?.remove(); sec.querySelector('.takebar')?.remove();
    const bar = document.createElement('div'); bar.className = 'takebar';
    bar.innerHTML = (t ? `<p class="take"><i class="lg ${t[0]}"></i><span><b>Takeaway:</b> ${hl(t)}</span></p>` : '<span></span>') + stamp(kind);
    const wrap = (id === 'history' ? sec.querySelector('#h-30') ?? sec : sec).querySelector('.wrap'); if (!wrap) continue;   // history: the takeaway belongs to the breadth table, below NYMO / NAMO
    if (id === 'start') { sec.querySelector('.dk-exp .asof')?.remove(); sec.querySelector('#decide .dk-exp').insertAdjacentHTML('beforeend', stamp(kind)); continue; }
    const head = wrap.classList.contains('panel') ? wrap.querySelector(':scope > .phead, :scope > h2') : null;
    const sh = wrap.querySelector(':scope > .scr-head');
    if (sh) { sh.after(bar); }
    else if (head) { head.after(bar); bar.classList.add('in'); }
    else if (wrap.classList.contains('panel') || wrap.classList.contains('hero')) wrap.prepend(bar);
    else { const w = document.createElement('div'); w.className = 'wrap takewrap'; w.append(bar); wrap.before(w); }
  }
};
}

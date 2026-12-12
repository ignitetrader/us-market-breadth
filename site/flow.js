{
/* Decision workflow: the site's sections as one flow from market to trade, with today's answer in every step.
   Market bias -> confirm with breadth -> where money flows -> long path / short path (groups, stocks, plan) -> risk check -> execute & journal. */
const B = () => window.BP;
const $ = s => document.querySelector(s);

window.BPFlow = () => {
  const box = $('#wf'); if (!box) return;
  const {D, S, H, esc, fmt, sgn, sig, upcoming, dWk} = B(), G = sig(); if (!G) return;
  const L = H.at(-1), side = G.side, M = window.BPMoneySum ?? {};
  const tot = (L.s1 ?? 0) + (L.s2 ?? 0) + (L.s3 ?? 0) + (L.s4 ?? 0), s2 = tot ? 100 * L.s2 / tot : null, s4 = tot ? 100 * L.s4 / tot : null;
  const grp = (D.rotation?.groups ?? []).filter(g => g.n >= 4), gL = grp.slice(0, 3).map(g => g.g), gS = grp.slice(-3).reverse().map(g => g.g);
  let nL = 0, nS = 0, nSW = 0;
  for (const s of S) { const v = window.BPVerdict(s); if (v.lv === 'good') nL++; else if (v.lv === 'short') nS++; else if (v.lv === 'sw') nSW++; }
  // liquid mega caps (same filter as Trade ideas / the screener preset), best picks per side
  const {store, tv, fmt: f2} = B(), cap = +store.get('mega.cap', '200'), dvm = +store.get('mega.dv', D.mode === 'demo' ? '250' : '1000');
  const mega = S.filter(s => (s.cap ?? 0) >= cap && (s.dv ?? 0) >= dvm).map(s => ({s, v: window.BPVerdict(s)}));
  const mL = mega.filter(x => x.v.lv === 'good').sort((a, b) => (b.s.rs ?? 0) - (a.s.rs ?? 0));
  const wL = mega.filter(x => x.v.lv === 'neu' && x.s.a50 && x.s.a200 && (x.s.rs ?? 0) >= 70).sort((a, b) => (b.s.rs ?? 0) - (a.s.rs ?? 0));
  const mS = mega.filter(x => x.v.lv === 'short').sort((a, b) => (a.s.rs ?? 0) - (b.s.rs ?? 0));
  const wS = mega.filter(x => x.v.lv === 'sw').sort((a, b) => (a.s.rs ?? 0) - (b.s.rs ?? 0));
  const pickRow = ({s, v}) => `<li><a href="${tv(s.t)}" target="_blank" rel="noopener"><b>${esc(s.t)}</b></a> <span class="vt ${v.lv}">${esc(v.v)}</span> <small>RS ${s.rs ?? '–'}${s.sp ? ` · grade ${esc(s.sp.g)}` : ''}${v.plan ? ` · ${v.plan.short ? 'sell below' : 'buy above'} $${f2(v.plan.entry, 2)}, stop $${f2(v.plan.stop, 2)}` : ` · ${esc(v.why)}`}</small></li>`;
  const megaBox = (go, watch, short) => `<ul class="wf-mega">${go.map(pickRow).join('')}${short ? watch.map(pickRow).join('') : go.length ? '' : watch.slice(0, 3).map(pickRow).join('')}</ul>${!go.length && !watch.length ? `<p class="note">No liquid mega cap fits the ${short ? 'short' : 'long'} side today.</p>` : ''}`;
  // themes: the same leading / lagging ETFs as the ETF map, with stock ideas from each fund's holdings
  const E = D.etfs ?? [], spy = E.find(e => e.sym === 'SPY'), HF = D.etfHold?.funds ?? {}, byT = new Map(S.map(s => [s.t, s]));
  const th = spy ? E.filter(e => !['Broad market', 'Commodities, bonds & crypto'].includes(e.grp) && e.vs != null && e.r20 != null).map(e => ({...e, sc: e.vs + 2 * (e.r20 - spy.r20)})) : [];
  const ideas = (e, short) => (HF[e.sym] ?? []).map(([t]) => byT.get(t)).filter(s => s && s.rs != null && (short ? !s.a50 : s.a50)).sort((a, b) => short ? a.rs - b.rs : b.rs - a.rs).slice(0, 4);
  const tL = th.filter(e => e.a50 && ideas(e, false).length).sort((a, b) => b.sc - a.sc).slice(0, 5), tS = th.filter(e => !e.a50 && ideas(e, true).length).sort((a, b) => a.sc - b.sc).slice(0, 5);
  const tChip = s => { const v = window.BPVerdict(s); return `<a class="chip ${v.lv === 'good' ? 'h6' : v.lv === 'short' ? 'sh sv' : v.lv === 'sw' ? 'sh' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs} · ${esc(v.v)}: ${esc(v.why)}">${esc(s.t)}<span class="r">${s.rs}</span></a>`; };
  const byI = {}; for (const s of S) if (s.ind) (byI[s.ind] ??= []).push(s);
  const gBox = (list, short) => list.length ? `<ul class="wf-mega">${list.map(g => { const p = (byI[g.g] ?? []).filter(s => s.rs != null && (short ? !s.a50 : s.a50)).sort((a, b) => short ? a.rs - b.rs : b.rs - a.rs).slice(0, 4);
    return `<li><b>${esc(g.g)}</b> <small class="note">#${g.rank} of ${grp.length} · ${g.n} stocks</small><div class="chips">${p.map(tChip).join('') || `<span class="note">no stock ${short ? 'below' : 'above'} its 50-day</span>`}</div></li>`; }).join('')}</ul>` : '<p class="note">No group data.</p>';
  const secChip = (k, cls) => `<span class="wf-sec ${cls}">${esc(k)}</span>`;
  const secRows = `<span class="wf-secs"><span class="wf-sl pos">Leading · for longs</span><span class="wf-chips">${(M.lead ?? []).map(k => secChip(k, 'up')).join('') || '<span class="note">none</span>'}${(M.imp ?? []).map(k => secChip(k + ' (improving)', 'imp')).join('')}</span>` +
    `<span class="wf-sl neg">Lagging · for shorts</span><span class="wf-chips">${(M.lag ?? []).map(k => secChip(k, 'dn')).join('') || '<span class="note">none</span>'}</span></span>`;
  const themeBox = (list, short) => list.length ? `<ul class="wf-mega">${list.map(e => { const id = ideas(e, short);
    return `<li><a href="${tv(e.sym)}" target="_blank" rel="noopener"><b>${esc(e.sym)}</b></a> ${esc(e.name)} <small class="${short ? 'neg' : 'pos'}">${sgn(e.vs)} pts vs SPY (3M)</small><div class="chips">${id.length ? id.map(tChip).join('') : `<span class="note">${HF[e.sym] ? `no holding ${short ? 'below' : 'above'} its 50-day` : 'holdings not available'}</span>`}</div></li>`; }).join('')}</ul>` : `<p class="note">No ETF theme is clearly ${short ? 'lagging' : 'leading'} today.</p>`;
  const TS = window.BPThemesSum, okR = (TS?.rise ?? []).filter(r => r.verdict !== 'Mixed' && !['Faded'].includes(r.steam)).slice(0, 3), okF = (TS?.fall ?? []).filter(r => r.verdict !== 'Mixed' && r.steam !== 'Bouncing').slice(0, 3);
  const rBox = (list, short) => list.length ? `<ul class="wf-mega">${list.map(r => { const p = r.a.filter(s => s.rs != null && (short ? !s.a50 : s.a50)).sort((a, b) => short ? a.rs - b.rs : b.rs - a.rs).slice(0, 4);
    return `<li><b>${esc(r.g)}</b> <small class="${short ? 'neg' : 'pos'}">#${r.ago} → #${r.now}</small> <small>· ${esc(r.verdict)}, steam ${esc(r.steam.toLowerCase())}</small><div class="chips">${p.map(tChip).join('') || '<span class="note">no candidates</span>'}</div></li>`; }).join('')}</ul>` : `<p class="note">No group is ${short ? 'breaking down' : 'breaking in'} with steam this week.</p>`;
  const TE = window.BPThemesEtf, eR = (TE?.rise ?? []).filter(r => r.verdict !== 'Mixed' && r.steam !== 'Faded').slice(0, 3), eF = (TE?.fall ?? []).filter(r => r.verdict !== 'Mixed' && r.steam !== 'Bouncing').slice(0, 3);
  const eLine = (l, short) => l.length ? `<p class="wf-rise"><small>${short ? 'Falling into the laggards' : 'Rising into the leaders'} this week:</small> ${l.map(r => `<a href="${tv(r.sym)}" target="_blank" rel="noopener"><b>${esc(r.sym)}</b></a> <small class="${short ? 'neg' : 'pos'}">#${r.ago}→#${r.now}</small>`).join(', ')} <a class="wf-go" href="#themes">see ETF themes</a></p>` : '';
  const ev = upcoming(3).filter(e => e.imp === 'High');
  const earn = S.filter(s => s.ed != null && s.ed >= 0 && s.ed <= 2).length;
  const breadthOk = s2 == null ? 'neu' : s2 > s4 ? 'good' : s4 >= 50 ? 'bad' : 'neu';
  const agree = (side === 'long' && breadthOk === 'good') || (side === 'short' && breadthOk === 'bad') || side === 'both';
  const lm = G.lm >= 1 ? 'full size' : G.lm >= 0.5 ? 'half size' : 'small or skip', sm = G.sm >= 1 ? 'full size' : G.sm >= 0.5 ? 'half size' : 'small or skip';
  const step = (n, title, q, ans, lv, href, cls = '') => `<div class="wf-step ${cls}"><span class="wf-n">${n}</span><div><b>${title}</b><small class="wf-q">${q}</small>` +
    `<p class="wf-a"><i class="lg ${lv}"></i><span>${ans}</span></p><a class="wf-go" href="${href}">Open →</a></div></div>`;
  const arrow = '<div class="wf-arrow" aria-hidden="true"></div>';
  box.innerHTML =
    step(1, 'Market bias', 'Which side has the edge, and how big can I be?', `<b>${esc(G.env[0])}</b>: long ${lm}, short ${sm}.${G.wash ? ' Washed out: no new shorts after a flush.' : G.hot ? " Stretched: don't chase longs." : ''}`, side === 'long' ? 'good' : side === 'short' ? 'bad' : 'neu', '#start') + arrow +
    step(2, 'Confirm with breadth', 'Do most stocks agree with the bias?', `Stage 2 ${s2 == null ? '–' : fmt(s2, 0) + '%'} vs Stage 4 ${s4 == null ? '–' : fmt(s4, 0) + '%'}; ${L.nh52} new highs vs ${L.nl52} lows. ${agree ? 'Breadth agrees: act on the bias.' : 'Breadth disagrees: cut size in half again.'}`, breadthOk, '#history') + arrow +
    step(3, 'Where the money flows', 'Risk-on or risk-off? Which sectors?', `<b>${esc(M.risk ?? '–')}</b>${secRows}`, M.lv ?? 'neu', '#sectors') + arrow +
    `<div class="wf-branch">
      <div class="wf-path long ${side === 'short' ? 'dim' : ''}"><div class="wf-ph"><span class="vt good">Long path</span><small>${side === 'short' ? 'against the bias: small or skip' : side === 'long' ? 'favoured today' : 'half size'}</small></div>
        ${step('4L', 'Strongest groups', 'Only buy inside leading groups: top 3 with their strongest stocks', `<b>Top 3 of ${grp.length} groups</b>${gBox(grp.slice(0, 3), false)}`, 'good', '#leaders')}
        ${step('4L+', 'Leading themes (ETFs)', 'Top 5 funds beating SPY, with their strongest holdings', `<b>${tL.length} leading funds</b>${themeBox(tL, false)}`, tL.length ? 'good' : 'neu', '#etfs')}
        ${step('5L', 'Liquid mega caps', `$${cap}B+ value, $${dvm >= 1000 ? dvm / 1000 + 'B' : dvm + 'M'}+ a day: the easiest names to trade in size`, `<b>${mL.length}</b> with a buy setup${mL.length ? ':' : '; closest to one:'}${megaBox(mL, wL, false)}`, mL.length ? 'good' : 'neu', '#ideas')}
        ${step('6L', 'Plan', 'Entry above the trigger, stop under the base', 'Buy-stop entry, stop 1.5 to 8% away, sell a third at 2R, trail the rest.', 'neu', '#sizer')}
      </div>
      <div class="wf-path short ${side === 'long' ? 'dim' : ''}"><div class="wf-ph"><span class="vt short">Short path</span><small>${side === 'long' ? 'against the bias: small or skip' : side === 'short' ? 'favoured today' : 'half size'}</small></div>
        ${step('4S', 'Weakest groups', 'Only short inside lagging groups: bottom 3 with their weakest stocks', `<b>Bottom 3 of ${grp.length} groups</b>${gBox(grp.slice(-3).reverse(), true)}`, 'bad', '#leaders')}
        ${step('4S+', 'Lagging themes (ETFs)', 'Bottom 5 funds trailing SPY, with their weakest holdings', `<b>${tS.length} lagging funds</b>${themeBox(tS, true)}`, tS.length ? 'bad' : 'neu', '#etfs')}
        ${step('5S', 'Liquid mega caps', 'Big, liquid names: easy to borrow and to exit', `<b>${mS.length}</b> with a short setup, <b>${wS.length}</b> on short watch:${megaBox(mS, wS, true)}`, mS.length ? 'bad' : 'neu', '#ideas')}
        ${step('6S', 'Plan', 'Entry below the trigger, stop above the bounce', 'Sell-stop entry, stop above the bounce high, cover a third at 2R, trail the rest.', 'neu', '#sizer')}
      </div>
    </div>` + arrow +
    step(7, 'Risk check', 'Anything that can gap the trade overnight?', `${ev.length ? `High-impact: ${esc(ev.map(e => `${e.ev} ${dWk(e.d)}`).join(', '))}. ` : 'No high-impact events in the next 2 sessions. '}${earn} stocks report earnings within 2 days: skip those.`, ev.length ? 'neu' : 'good', '#events') + arrow +
    step(8, 'Execute and journal', 'Size it, place the orders, log the plan', 'Risk 0.25 to 1% of the account per trade (sizer), set alerts at each entry, wait 30 minutes after the open, never chase. Log every trade and review on Sunday.', 'neu', '#journal');
  $('#wf-title').textContent = `Today: ${G.env[0]}. ${side === 'long' ? 'Follow the long path' : side === 'short' ? 'Follow the short path' : 'Use both paths at half size'}${agree ? '' : ', smaller, because breadth disagrees'}`;
};
}

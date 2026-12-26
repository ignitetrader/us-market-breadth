{
/* Decision workflow: every page of the site folded into one top-down flow, with today's answer at each step.
   Game plan (the answer) -> 1 market bias -> 2 health check -> 3 event gate -> 4 where the money is -> 5 themes
   -> long path / short path (6 where to hunt, 7 setups to act on, with entry, stop and shares) -> 8 execute and journal. */
const B = () => window.BP;
const $ = s => document.querySelector(s);

window.BPFlow = () => {
  const box = $('#wf'); if (!box) return;
  const {D, S, H, esc, fmt, sgn, sig, upcoming, dWk, tv, store} = B(), G = sig(); if (!G) return;
  const L = H.at(-1), side = G.side, M = window.BPMoneySum ?? {};
  const $f = v => '$' + fmt(v, 2);
  const byT = new Map(S.map(s => [s.t, s])), byI = {};
  for (const s of S) if (s.ind) (byI[s.ind] ??= []).push(s);
  const V = new Map(S.map(s => [s.t, window.BPVerdict(s)]));

  // ---- 1. bias and size
  const lm = G.lm >= 1 ? 'full size' : G.lm >= 0.5 ? 'half size' : 'small or skip', sm = G.sm >= 1 ? 'full size' : G.sm >= 0.5 ? 'half size' : 'small or skip';
  const biasLv = side === 'long' ? 'good' : side === 'short' ? 'bad' : 'neu';

  // ---- 2. health: breadth, stages, highs/lows and the index trend must agree with the bias
  const tot = (L.s1 ?? 0) + (L.s2 ?? 0) + (L.s3 ?? 0) + (L.s4 ?? 0), s2 = tot ? 100 * L.s2 / tot : null, s4 = tot ? 100 * L.s4 / tot : null;
  const IX = s => (D.indices ?? []).find(i => i.sym === s);
  const ixUp = ['SPY', 'QQQ'].map(IX).filter(Boolean), up = ixUp.filter(i => i.a50 && i.a200).length, dn = ixUp.filter(i => !i.a50 && !i.a200).length;
  const pts = [s2 != null && s4 != null ? (s2 > s4 ? 1 : s4 > s2 ? -1 : 0) : 0, L.nh52 > L.nl52 ? 1 : L.nl52 > L.nh52 ? -1 : 0, (L.p50 ?? 50) >= 55 ? 1 : (L.p50 ?? 50) <= 40 ? -1 : 0, up === ixUp.length && up ? 1 : dn === ixUp.length && dn ? -1 : 0];
  const hs = pts.reduce((a, b) => a + b, 0), healthLv = hs >= 2 ? 'good' : hs <= -2 ? 'bad' : 'neu';
  const agree = side === 'both' || (side === 'long' && healthLv !== 'bad') || (side === 'short' && healthLv !== 'good');
  const ixTxt = ixUp.map(i => `${i.sym} ${i.a50 && i.a200 ? 'above' : !i.a50 && !i.a200 ? 'below' : 'between'} its 50 and 200-day`).join(', ');

  // ---- 3. event gate
  const ev = upcoming(3).filter(e => e.imp === 'High'), evSoon = ev.filter(e => B().daysTo?.(e.d) <= 1);
  const earnSoon = s => s.ed != null && s.ed >= 0 && s.ed <= 3;
  const nEarn = S.filter(s => s.ed != null && s.ed >= 0 && s.ed <= 2).length;
  const gateLv = evSoon.length ? 'bad' : ev.length ? 'neu' : 'good';

  // ---- 4. where the money is: sectors, then the ETF board's top and bottom funds
  const T = D.etfThemes, HF = D.etfHold?.funds ?? {}, look = T?.look ?? 5;
  const fundStocks = x => (HF[x.sym] ?? []).map(([t]) => byT.get(t)).filter(Boolean);
  const funds = (T?.groups ?? []).filter(x => x.path?.length && x.a50?.[1] != null).map(x => ({...x, rank: x.path.at(-1)}));
  const fUse = (x, sh) => fundStocks(x).filter(s => s.rs != null && (sh ? !s.a50 : s.a50)).length >= 2;
  const fL = [...funds].sort((a, b) => a.rank - b.rank).filter(x => fUse(x, false)).slice(0, 3);
  const fS = [...funds].sort((a, b) => b.rank - a.rank).filter(x => fUse(x, true) && !fL.includes(x)).slice(0, 3);
  const secChip = (k, cls) => `<span class="wf-sec ${cls}">${esc(k)}</span>`;
  const secRows = `<span class="wf-secs"><span class="wf-sl pos">Money in</span><span class="wf-chips">${(M.lead ?? []).map(k => secChip(k, 'up')).join('')}${(M.imp ?? []).map(k => secChip(k + ' (improving)', 'imp')).join('') || ''}${!(M.lead ?? []).length && !(M.imp ?? []).length ? '<span class="note">none</span>' : ''}</span>` +
    `<span class="wf-sl neg">Money out</span><span class="wf-chips">${(M.lag ?? []).map(k => secChip(k, 'dn')).join('') || '<span class="note">none</span>'}</span>` +
    `<span class="wf-sl">Top funds</span><span class="wf-chips">${fL.map(x => secChip(x.sym + ' ' + x.name, 'up')).join('') || '<span class="note">none</span>'}</span>` +
    `<span class="wf-sl">Weak funds</span><span class="wf-chips">${fS.map(x => secChip(x.sym + ' ' + x.name, 'dn')).join('') || '<span class="note">none</span>'}</span></span>`;

  // ---- 5. themes: leader vs riser, slipping group, AI and food theme calls
  const TS = window.BPThemesSum ?? {}, TH = window.BPThemeSum ?? {};
  const thBits = [];
  if (TS.best) thBits.push(`Riser to work: <b>${esc(TS.best.g)}</b> (${TS.best.ago} → ${TS.best.now}, ${esc(TS.best.trend.toLowerCase())})`);
  if (TS.L1) thBits.push(`leader: <b>${esc(TS.L1.g)}</b> (#${TS.L1.now}, ${esc(TS.L1.hold.toLowerCase())})`);
  if (TS.slip) thBits.push(`slipping: <b class="neg">${esc(TS.slip.g)}</b> (${TS.slip.ago} → ${TS.slip.now})`);
  const callTag = k => TH[k] ? `<span class="wf-sec ${TH[k].lv === 'good' ? 'up' : TH[k].lv === 'bad' ? 'dn' : 'imp'}">${esc(TH[k].name)}: ${esc(TH[k].call)}</span>` : '';

  // ---- 6. where to hunt: only liquid names from the Themes section (liquid mega caps, AI, agriculture & food), by sub-group
  const cap = +store.get('mega.cap', '200'), dvm = +store.get('mega.dv', D.mode === 'demo' ? '250' : '1000');
  const isMega = s => (s.cap ?? 0) >= cap && (s.dv ?? 0) >= dvm, liquid = s => (s.dv ?? 0) >= 20;
  const megaBy = {}; for (const s of S) if (isMega(s) && s.ind) (megaBy[s.ind] ??= []).push(s);
  const TD = window.BPThemeDefs ?? {};
  const BOX = [{k: 'mega', title: 'Liquid mega caps', href: '#ideas', subs: Object.entries(megaBy).map(([label, st]) => ({label, stocks: st}))}]
    .concat(['ai', 'food'].filter(k => TD[k]).map(k => ({k, title: TD[k].name, href: '#' + k,
      subs: TD[k].layers.map(L => ({label: L.k, stocks: L.t.split(' ').map(t => byT.get(t)).filter(s => s && liquid(s))}))})));
  const medRS = a => { const b = a.map(s => s.rs).filter(x => x != null).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 50; };
  for (const b of BOX) for (const u of b.subs) u.rs = medRS(u.stocks);
  const grounds = sh => BOX.map(b => ({...b, subs: b.subs.filter(u => u.stocks.length).sort((x, y) => sh ? x.rs - y.rs : y.rs - x.rs)
    .map(u => ({...u, label: u.label, full: `${b.title} · ${u.label}`, kind: `median RS ${u.rs}`}))}));
  const bL = grounds(false), bS = grounds(true);
  const flat = bx => bx.flatMap(b => b.subs.map(u => ({label: u.full, kind: u.kind, stocks: u.stocks})));
  const gL = flat(bL), gS = flat(bS);
  const ord = {good: 0, short: 0, sw: 1, neu: 2, bad: 3};
  const picks = (st, sh) => st.filter(s => s.rs != null && (s.dv ?? 0) >= 20 && (sh ? !s.a50 : s.a50))
    .sort((a, b) => (ord[V.get(a.t).lv] ?? 2) - (ord[V.get(b.t).lv] ?? 2) || (sh ? a.rs - b.rs : b.rs - a.rs)).slice(0, 5);
  const chip = s => { const v = V.get(s.t); return `<a class="chip ${v.lv === 'good' ? 'h6' : v.lv === 'short' ? 'sh sv' : v.lv === 'sw' ? 'sh' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs}${s.rsp ? ` (provisional: listed ${s.age} sessions ago)` : ''} · ${esc(v.v)}: ${esc(v.why)}">${esc(s.t)}<span class="r">${s.rs}</span></a>`; };
  const rowsOf = (b, sh) => b.subs.map(u => ({u, p: picks(u.stocks, sh)})).filter(r => r.p.length).slice(0, b.k === 'mega' ? 5 : 6);
  // TradingView watchlist of a path: one section per box and sub-group, the same names as shown
  const pathTV = (bx, sh) => bx.flatMap(b => rowsOf(b, sh).map(({u, p}) => `###${b.title} · ${u.label}`.replace(/,/g, ' ') + ',' + p.map(s => s.t).join(','))).join(',');
  const tBox = (bx, sh) => bx.map(b => { const rows = rowsOf(b, sh);
    return `<div class="wf-tbox"><div class="wf-tbh"><b>${esc(b.title)}</b> <a class="note" href="${b.href}">open →</a></div>${rows.length ? `<ul class="wf-mega">${rows.map(({u, p}) =>
      `<li><b>${esc(u.label)}</b> <small class="note">${esc(u.kind)}</small><div class="chips">${p.map(chip).join('')}</div></li>`).join('')}</ul>` : `<p class="note">No liquid name ${sh ? 'below' : 'above'} its 50-day.</p>`}</div>`; }).join('');

  // ---- 7. setups to act on: buy/short setups among the step 6 names, with shares from the sizer
  const setups = (list, sh) => {
    const from = new Map();
    for (const g of list) for (const s of g.stocks) if (!from.has(s.t)) from.set(s.t, g.label);
    const want = sh ? 'short' : 'good';
    const go = [...from].map(([t, f]) => ({s: byT.get(t), f, v: V.get(t)})).filter(z => z.s && z.v.lv === want && z.v.plan && (z.s.dv ?? 0) >= 20 && !earnSoon(z.s))
      .sort((a, b) => sh ? a.s.rs - b.s.rs : b.s.rs - a.s.rs);
    const total = go.length;
    const near = go.length ? [] : [...from].map(([t, f]) => ({s: byT.get(t), f, v: V.get(t)}))
      .filter(z => z.s && (z.s.dv ?? 0) >= 20 && (sh ? z.v.lv === 'sw' : z.v.lv === 'neu' && z.s.a50 && (z.s.rs ?? 0) >= 80)).sort((a, b) => sh ? a.s.rs - b.s.rs : b.s.rs - a.s.rs).slice(0, 5);
    return {go, near, total};
  };
  const acct = +($('#sz-acct')?.value ?? 0), riskP = +($('#sz-risk')?.value ?? 0), capP = +($('#sz-cap')?.value ?? 100);
  const mult = sh => sh ? G.sm : G.lm;
  const shares = (p, sh) => { const per = Math.abs(p.entry - p.stop); if (!acct || !per) return 0; return Math.max(0, Math.floor(Math.min(acct * riskP / 100 * Math.min(1, mult(sh)) / per, acct * capP / 100 / p.entry))); };
  const tbl = ({go, near}, sh) => go.length ? `<div class="scroll"><table class="wf-t"><thead><tr><th style="cursor:default">Stock</th><th style="cursor:default">From</th><th style="cursor:default">Setup</th><th class="num" style="cursor:default">RS</th><th class="num" style="cursor:default">${sh ? 'Sell below' : 'Buy above'}</th><th class="num" style="cursor:default">Stop</th><th class="num" style="cursor:default">Risk</th><th class="num" style="cursor:default">Shares</th></tr></thead><tbody>` +
      go.map((z, i) => `<tr${i >= 10 ? ' class="wf-more" hidden' : ''}><td><a href="${tv(z.s.t)}" target="_blank" rel="noopener"><b>${esc(z.s.t)}</b></a> <small class="note">${esc((z.s.n ?? '').slice(0, 18))}</small></td><td><small>${esc(z.f)}</small></td><td><small>${esc(z.v.plan.type)}</small></td><td class="num">${z.s.rs}</td><td class="num"><b>${$f(z.v.plan.entry)}</b>${sh ? `<br><small class="note" style="white-space:nowrap" title="Don't short below this: entry minus 60% of ATR, or where it counts as flushed, whichever is higher">min ${$f(window.BPMinShort(z.s, z.v.plan))}</small>` : `<br><small class="note" style="white-space:nowrap" title="Don't pay above this: entry plus 60% of ATR, or where it becomes extended, whichever is lower">max ${$f(window.BPMaxPay(z.s, z.v.plan))}</small>`}</td><td class="num">${$f(z.v.plan.stop)}</td><td class="num">${fmt(z.v.plan.risk, 1)}%</td><td class="num">${shares(z.v.plan, sh).toLocaleString() || '–'}</td></tr>`).join('') + `</tbody></table></div>${go.length > 10 ? `<button class="btn wf-all" type="button" aria-expanded="false">Show all ${go.length}</button>` : ''}`
    : `<p class="note">No liquid ${sh ? 'short' : 'buy'} setup today${near.length ? '. Closest:' : '.'}</p>${near.length ? `<ul class="wf-mega">${near.map(z => `<li><a href="${tv(z.s.t)}" target="_blank" rel="noopener"><b>${esc(z.s.t)}</b></a> <span class="vt ${z.v.lv}">${esc(z.v.v)}</span> <small>RS ${z.s.rs} · ${esc(z.v.why)}</small></li>`).join('')}</ul>` : ''}`;
  const sL = setups(gL, false), sS = setups(gS, true);
  // next up: short-watch names from the short hunting grounds, with what each is waiting for
  const nextTk = [];
  const nextUp = (() => { const seen = new Set(), out = [];
    for (const g of gS) for (const s of g.stocks) { if (seen.has(s.t)) continue; seen.add(s.t); const v = V.get(s.t);
      if (v.lv === 'sw' && (s.dv ?? 0) >= 20 && !earnSoon(s)) out.push({s, v, g: g.label}); }
    const lvl = ({s, v}) => { const p = s.pl;
      if (s.x50 != null && s.x50 <= -4) return p?.m20 ? `oversold: short a failed bounce near the 20-day ${$f(p.m20)}` : 'oversold: wait for a bounce, then short the failure';
      if (v.plan) return `${v.plan.type.toLowerCase()} below ${$f(v.plan.entry)} once its group weakens`;
      if (s.a50 && s.p200 != null) return `short a rejection at the falling 200-day ≈ ${$f(s.px / (1 + s.p200 / 100))}`;
      return p ? `short a bounce to the 20-day ${$f(p.m20)} or a break of the 10-day low ${$f(p.lo10)}` : v.why; };
    const top = out.sort((a, b) => a.s.rs - b.s.rs).slice(0, 8); nextTk.push(...top.map(z => z.s.t));
    return top.map(z => `<li><a href="${tv(z.s.t)}" target="_blank" rel="noopener"><b>${esc(z.s.t)}</b></a> <span class="vt sw">Short watch</span> <small>RS ${z.s.rs} · ${esc(z.g)} · ${esc(lvl(z))}</small></li>`).join(''); })();
  const nextT = nextUp ? `<div class="wf-next"><b>Next up</b> <small class="note">short watches from step 6: not an entry yet, set alerts at these levels</small><ul class="wf-mega">${nextUp}</ul></div>` : '';
  const longT = `<div class="wf-sub"><span class="vt good">Longs</span> <small class="note">${lm}${sL.total > 10 ? ` · top 10 of ${sL.total}` : ''}</small>${tbl(sL, false)}</div>`, shortT = `<div class="wf-sub"><span class="vt short">Shorts</span> <small class="note">${sm}${sS.total > 10 ? ` · top 10 of ${sS.total}` : ''}</small>${tbl(sS, true)}${nextT}</div>`;
  const tvBtn = sL.total + sS.total + nextTk.length ? `<button class="btn wf-tv" type="button" title="Download every setup and the Next up names as a TradingView watchlist (Import list in TradingView)">TradingView list ⬇</button>` : '';
  const setTbls = tvBtn + (side === 'short' ? shortT + longT : longT + shortT);

  // ---- game plan: the answer first
  const CM = (window.BPChaseSides?.() ?? []).map(d => window.BPChaseMkt(d)).filter(M => M.total);
  const focus = bx => bx.filter(b => b.subs.length).map(b => `${b.title}: ${b.subs[0].label}`).join('; '), focusL = focus(bL), focusS = focus(bS);
  const sizeNote = !agree ? ' Health disagrees with the bias: halve size again.' : '';
  const gate = evSoon.length ? `High-impact event ${esc(evSoon.map(e => `${e.ev} ${dWk(e.d)}`).join(', '))}: no new positions until after the reaction.` : ev.length ? `Event ahead: ${esc(ev.map(e => `${e.ev} ${dWk(e.d)}`).join(', '))}. Keep size modest.` : 'No high-impact event in the next 3 sessions.';
  const plan = `<div class="wf-plan ${biasLv}">
      <span class="mm-k">Today's game plan</span>
      <h3>${esc(G.env[0])}: ${side === 'long' ? 'work the long side' : side === 'short' ? 'work the short side' : 'both sides at half size'}${agree ? '' : ', smaller'}</h3>
      <ol>
        <li><b>Size:</b> longs ${lm}, shorts ${sm}.${G.wash ? ' Washed out: no new shorts after a flush.' : G.hot ? " Stretched: don't chase longs." : ''}${sizeNote}</li>
        <li><b>Risk:</b> ${gate}</li>
        ${CM.length ? `<li><b>Don't chase:</b> ${CM.map(M => (M.hot ? (M.side === 'short' ? 'the selloff is stretched, so short only bounces. ' : 'the rally is stretched, so buy only in the buy zone. ') : '') + window.BPChaseCount(M, fmt)).join(' ')} <a href="#pullbacks">Pullback watchlist →</a></li>` : ''}
        <li><b>Long focus:</b> ${esc(focusL || '–')}. <b>${sL.total}</b> buy setup${sL.total === 1 ? '' : 's'}${sL.go.length ? `: ${sL.go.slice(0, 3).map(z => esc(z.s.t)).join(', ')}` : ''}.</li>
        <li><b>Short focus:</b> ${esc(focusS || '–')}. <b>${sS.total}</b> short setup${sS.total === 1 ? '' : 's'}${sS.go.length ? `: ${sS.go.slice(0, 3).map(z => esc(z.s.t)).join(', ')}` : ''}.</li>
      </ol>
      <p class="note">${side === 'short' ? 'The long path is open but small.' : side === 'long' ? 'The short path is open but small.' : 'Neither side has the edge: take only the best setups.'} No setup = no trade.</p>
    </div>`;

  const step = (n, title, q, ans, lv, href) => `<div class="wf-step"><span class="wf-n">${n}</span><div><b>${title}</b><small class="wf-q">${q}</small>` +
    `<div class="wf-a"><i class="lg ${lv}"></i><div>${ans}</div></div>${href ? `<a class="wf-go" href="${href}">Open →</a>` : ''}</div></div>`;
  const arrow = '<div class="wf-arrow" aria-hidden="true"></div>';
  box.innerHTML = plan + arrow +
    step(1, 'Market bias', 'Which side has the edge, and how big can I be?', `<b>${esc(G.env[0])}</b>: long ${lm}, short ${sm}.`, biasLv, '#start') + arrow +
    step(2, 'Health check', 'Do breadth and the indexes agree with the bias?', `Stage 2 ${s2 == null ? '–' : fmt(s2, 0) + '%'} vs Stage 4 ${s4 == null ? '–' : fmt(s4, 0) + '%'} · ${L.nh52} new highs vs ${L.nl52} lows · ${fmt(L.p50, 0)}% above the 50-day · ${esc(ixTxt)}. <b>${agree ? 'Agrees: act on the bias.' : 'Disagrees: halve size again.'}</b>`, healthLv, '#indexes') + arrow +
    step(3, 'Event gate', 'Anything that can gap a new trade overnight?', `${gate} ${nEarn} stocks report within 2 days; setups below already skip names reporting within 3.`, gateLv, '#events') + arrow +
    step(4, 'Where the money is', 'Risk-on or risk-off? Which sectors and funds?', `<b>${esc(M.risk ?? '–')}</b>${secRows}`, M.lv ?? 'neu', '#sectors') + arrow +
    step(5, 'Themes', 'Which groups are crossing into or out of the leaders?', `${thBits.join('; ') || 'No group is crossing this week'}.<span class="wf-chips" style="margin-top:6px">${callTag('ai')}${callTag('food')}</span>`, TS.best ? 'good' : 'neu', '#themes') + arrow +
    `<div class="wf-branch">
      <div class="wf-path long ${side === 'short' ? 'dim' : ''}"><div class="wf-ph"><span class="vt good">Long path</span><span class="wf-ptv"><button class="btn" type="button" data-tv="L" title="Download these names as a TradingView watchlist (in TradingView: watchlist menu, Import list)">TradingView ⬇</button><button class="btn" type="button" data-cp="L" title="Copy the tickers, comma-separated, to paste into a TradingView watchlist">Copy</button></span><small>${side === 'short' ? 'against the bias: small or skip' : side === 'long' ? 'favoured today' : 'half size'}</small></div>
        ${step('6L', 'Where to hunt', 'Liquid mega caps, AI and agriculture & food: strongest sub-groups first, with their best liquid names above the 50-day', tBox(bL, false), 'good', '')}
      </div>
      <div class="wf-path short ${side === 'long' ? 'dim' : ''}"><div class="wf-ph"><span class="vt short">Short path</span><span class="wf-ptv"><button class="btn" type="button" data-tv="S" title="Download these names as a TradingView watchlist (in TradingView: watchlist menu, Import list)">TradingView ⬇</button><button class="btn" type="button" data-cp="S" title="Copy the tickers, comma-separated, to paste into a TradingView watchlist">Copy</button></span><small>${side === 'long' ? 'against the bias: small or skip' : side === 'short' ? 'favoured today' : 'half size'}</small></div>
        ${step('6S', 'Where to hunt', 'Liquid mega caps, AI and agriculture & food: weakest sub-groups first, with their weakest liquid names below the 50-day', tBox(bS, true), 'bad', '')}
      </div>
    </div>` + arrow +
    step(7, 'Setups to act on', 'Buy and short setups among the liquid mega caps, AI and agriculture & food names, top 10 per side (Show all for the rest) (no earnings within 3 days); shares from your sizer at today\'s size', setTbls, sL.go.length || sS.go.length ? biasLv : 'neu', '') + arrow +
    step(8, 'Execute and journal', 'Place the orders, then manage', 'Buy-stop (or sell-stop) at the trigger, stop where shown; shares already follow your sizer and today\'s size. Wait 30 minutes after the open, never chase a gap. Sell a third at 2R, trail the rest under the 20-day. Log every trade; review on Sunday.', 'neu', '#journal');
  box.querySelectorAll('.wf-all').forEach(b => b.onclick = () => { const open = b.getAttribute('aria-expanded') !== 'true';
    b.closest('.wf-sub').querySelectorAll('.wf-more').forEach(r => r.hidden = !open); b.setAttribute('aria-expanded', open); b.textContent = open ? 'Show top 10' : `Show all ${b.closest('.wf-sub').querySelectorAll('tbody tr').length}`; });
  box.querySelectorAll('[data-tv]').forEach(b => b.onclick = e => { const sh = b.dataset.tv === 'S', txt = pathTV(sh ? bS : bL, sh);
    if (!txt) return B().toast('No names on this path today.'); B().saveFile(txt, sh ? 'Short path' : 'Long path', 'txt', e.currentTarget); });
  box.querySelectorAll('[data-cp]').forEach(b => b.onclick = async () => { const sh = b.dataset.cp === 'S';
    const t = [...new Set((sh ? bS : bL).flatMap(x => rowsOf(x, sh).flatMap(r => r.p.map(s => s.t))))].join(',');
    try { await navigator.clipboard.writeText(t); B().toast(`Copied ${t.split(',').length} tickers`); } catch { B().toast('Copy blocked by the browser'); } });
  const tvB = box.querySelector('.wf-tv');
  if (tvB) tvB.onclick = e => { const sec = (h, a) => a.length ? `###${h},${a.join(',')}` : '';
    const L = sec('Long setups', sL.go.map(z => z.s.t)), Sh = sec('Short setups', sS.go.map(z => z.s.t)), N = sec('Short watch next up', nextTk);
    B().saveFile([...(side === 'short' ? [Sh, L] : [L, Sh]), N].filter(Boolean).join(','), 'Setups to act on', 'txt', e.currentTarget); };
  $('#wf-title').textContent = `Today: ${G.env[0]}. ${side === 'long' ? 'Work the long side' : side === 'short' ? 'Work the short side' : 'Both sides at half size'}${agree ? '' : ', smaller, because health disagrees'}; ${sL.total} long and ${sS.total} short setup${sS.total === 1 ? '' : 's'}`;
};
}

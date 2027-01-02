{
/* Decision workflow: every page of the site folded into one top-down flow, with today's answer at each step.
   Steps 1 to 6 are gates on the market (bias, health, events, price, money, themes). Then, for one side at a time:
   7 where to hunt -> 8 is the price right (the pullback watchlist rule) -> 9 setups with entry, limit, stop and shares -> 10 manage and log. */
const B = () => window.BP;
const $ = s => document.querySelector(s);

let allMkt = true;                 // opens on every name in the boxes; off = only this week's list, until the page is reloaded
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
  const chips = a => a.length ? `<span class="wf-chips">${a.map(([k, c]) => secChip(k, c)).join('')}</span>` : '<span class="note">none</span>';

  // ---- 5. themes: leader vs riser, slipping group, AI and technology theme calls
  const TS = window.BPThemesSum ?? {}, TH = window.BPThemeSum ?? {};
  const callTag = k => TH[k] ? `<span class="wf-sec ${TH[k].lv === 'good' ? 'up' : TH[k].lv === 'bad' ? 'dn' : 'imp'}">${esc(TH[k].name)}: ${esc(TH[k].call)}</span>` : '';

  // ---- 7. where to hunt: liquid names from the Themes section (liquid mega caps, AI, technology) by sub-group, then Other: every other liquid stock that moves enough, by sector
  const cap = +store.get('mega.cap', '200'), dvm = +store.get('mega.dv', D.mode === 'demo' ? '250' : '1000');
  const isMega = s => (s.cap ?? 0) >= cap && (s.dv ?? 0) >= dvm, liquid = s => (s.dv ?? 0) >= 20;
  const megaBy = {}; for (const s of S) if (isMega(s) && s.ind) (megaBy[s.ind] ??= []).push(s);
  const TD = window.BPThemeDefs ?? {};
  const ADR_MIN = 5, PX_MIN = 5, otherBy = {};   // Other: $5+ a share, $20M+ a day and an average daily range of 5% or more, whatever the sector; names the boxes before it hold drop out below
  for (const s of S) if (liquid(s) && (s.px ?? 0) >= PX_MIN && (s.adr ?? 0) >= ADR_MIN && !window.BPDupClass?.has(s.t)) (otherBy[s.sec || 'No sector'] ??= []).push(s);
  const BOX = [{k: 'mega', title: 'Liquid mega caps', href: '#ideas', subs: Object.entries(megaBy).map(([label, st]) => ({label, stocks: st}))}]
    .concat(['ai', 'tech'].filter(k => TD[k]).map(k => ({k, title: TD[k].name, href: '#' + k,
      subs: TD[k].layers.map(L => ({label: L.k, stocks: L.t.split(' ').map(t => byT.get(t)).filter(s => s && liquid(s))}))})))
    .concat({k: 'other', title: 'Other', note: `$${PX_MIN}+, $20M+ a day, ADR ${ADR_MIN}%+`, subs: Object.entries(otherBy).map(([label, st]) => ({label, stocks: st}))});
  const medRS = a => { const b = a.map(s => s.rs).filter(x => x != null).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 50; };
  for (const b of BOX) if (b.k !== 'other') for (const u of b.subs) u.rs = medRS(u.stocks);   // the whole sub-group's RS, before the overlap is taken out
  // a stock in several boxes counts once, in the first that holds it: liquid mega caps, then AI, then Technology, then Other
  const taken = new Set();
  for (const b of BOX) { for (const u of b.subs) u.stocks = u.stocks.filter(s => !taken.has(s.t)); for (const u of b.subs) for (const s of u.stocks) taken.add(s.t); }
  for (const u of BOX.at(-1).subs) u.rs = medRS(u.stocks);   // Other is what is left, so its RS comes from the names it shows
  const nOn = m => [...m.keys()].filter(t => taken.has(t)).length;   // names on Sunday's list that are in one of the boxes
  // every name in the boxes first; on request only the names on Sunday's list (weekly.js)
  const W = window.BPWeek?.(), wk = !!W && !allMkt, onList = (s, sh) => !wk || W[sh ? 'S' : 'L'].has(s.t);
  const grounds = sh => BOX.map(b => ({...b, subs: b.subs.map(u => ({...u, stocks: u.stocks.filter(s => onList(s, sh))})).filter(u => u.stocks.length).sort((x, y) => sh ? x.rs - y.rs : y.rs - x.rs)
    .map(u => ({...u, label: u.label, full: `${b.title} · ${u.label}`, kind: `median RS ${u.rs}`}))}));
  const bL = grounds(false), bS = grounds(true);
  const flat = bx => bx.flatMap(b => b.subs.map(u => ({label: u.full, kind: u.kind, stocks: u.stocks})));
  const gL = flat(bL), gS = flat(bS);
  // the RS rule for steps 7 to 9: longs need RS 80+, shorts 30 or lower in a downtrend (BPDown in ideas.js). Up to 10 points short of that is "on deck": listed greyed out, never a setup
  const RS_L = 80, RS_S = window.BPShortRS, DECK = 10, rsTxt = sh => sh ? `RS ${RS_S} or lower` : `RS ${RS_L}+`, deckTxt = sh => sh ? `RS ${RS_S + 1} to ${RS_S + DECK}` : `RS ${RS_L - DECK} to ${RS_L - 1}`;
  const rsOk = (s, sh) => s.rs != null && (sh ? s.rs <= RS_S && window.BPDown(s) : s.rs >= RS_L), onDeck = (s, sh) => s.rs != null && !rsOk(s, sh) && (sh ? s.rs > RS_S && s.rs <= RS_S + DECK && window.BPDown(s) : s.rs >= RS_L - DECK);
  const ord = {good: 0, short: 0, sw: 1, neu: 2, bad: 3};
  const picks = (st, sh) => st.filter(s => (rsOk(s, sh) || onDeck(s, sh)) && (s.dv ?? 0) >= 20 && (sh ? !s.a50 && V.get(s.t).lv !== 'good' : s.a50 && !['short', 'sw'].includes(V.get(s.t).lv)))
    .sort((a, b) => onDeck(a, sh) - onDeck(b, sh) || (ord[V.get(a.t).lv] ?? 2) - (ord[V.get(b.t).lv] ?? 2) || (sh ? a.rs - b.rs : b.rs - a.rs));
  const chip = (s, sh) => { const v = V.get(s.t), dk = onDeck(s, sh); return `<a class="chip ${dk ? 'dk' : v.lv === 'good' ? 'h6' : v.lv === 'short' ? 'sh sv' : v.lv === 'sw' ? 'sh' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${dk ? `On deck, needs ${rsTxt(sh)} · ` : ''}${esc(s.n)} · RS ${s.rs}${s.rsp ? ` (provisional: listed ${s.age} sessions ago)` : ''} · ${esc(v.v)}: ${esc(v.why)}">${esc(s.t)}<span class="r">${s.rs}</span></a>`; };
  // every name that qualifies is listed: the first five of a sub-group show (all of them for mega caps), the rest sit behind "more"
  const rowsOf = (b, sh) => b.subs.map(u => ({u, p: picks(u.stocks, sh)})).filter(r => r.p.length);
  const deckOf = (bx, sh) => bx.flatMap(b => rowsOf(b, sh).flatMap(r => r.p.filter(s => onDeck(s, sh)).map(s => s.t)));
  // TradingView watchlist of a path: one section per box and sub-group with the names that qualify, then one for the names on deck
  const pathTV = (bx, sh) => bx.flatMap(b => rowsOf(b, sh).map(({u, p}) => [`###${b.title} · ${u.label}`.replace(/,/g, ' '), ...p.filter(s => rsOk(s, sh)).map(s => s.t)]).filter(a => a.length > 1).map(a => a.join(','))).concat(deckOf(bx, sh).length ? ['###On deck,' + deckOf(bx, sh).join(',')] : []).join(',');
  // ---- 9. setups to act on: buy/short setups among the step 7 names, with shares from the sizer
  const setups = (list, sh) => {
    const from = new Map();
    for (const g of list) for (const s of g.stocks) if (!from.has(s.t)) from.set(s.t, g.label);
    const want = sh ? 'short' : 'good';
    const all = [...from].map(([t, f]) => ({s: byT.get(t), f, v: V.get(t)})).filter(z => z.s && z.v.lv === want && z.v.plan && (z.s.dv ?? 0) >= 20 && !earnSoon(z.s))
      .sort((a, b) => sh ? a.s.rs - b.s.rs : b.s.rs - a.s.rs);
    const go = all.filter(z => rsOk(z.s, sh)), deck = all.filter(z => onDeck(z.s, sh)), total = go.length;
    const near = go.length ? [] : [...from].map(([t, f]) => ({s: byT.get(t), f, v: V.get(t)}))
      .filter(z => z.s && rsOk(z.s, sh) && (z.s.dv ?? 0) >= 20 && (sh ? z.v.lv === 'sw' : z.v.lv === 'neu' && z.s.a50)).sort((a, b) => sh ? a.s.rs - b.s.rs : b.s.rs - a.s.rs).slice(0, 5);
    return {go, deck, near, total};
  };
  const acct = +($('#sz-acct')?.value ?? 0), riskP = +($('#sz-risk')?.value ?? 0), capP = +($('#sz-cap')?.value ?? 100);
  const mult = sh => sh ? G.sm : G.lm;
  const shares = (p, sh) => { const per = Math.abs(p.entry - p.stop); if (!acct || !per) return 0; return Math.max(0, Math.floor(Math.min(acct * riskP / 100 * Math.min(1, mult(sh)) / per, acct * capP / 100 / p.entry))); };
  const sL = setups(gL, false), sS = setups(gS, true);
  // next up: short-watch names from the short hunting grounds, with what each is waiting for
  const nextTk = [];
  const nextUp = (() => { const seen = new Set(), out = [];
    for (const g of gS) for (const s of g.stocks) { if (seen.has(s.t)) continue; seen.add(s.t); const v = V.get(s.t);
      if (v.lv === 'sw' && s.rs <= RS_S && (s.dv ?? 0) >= 20 && !earnSoon(s)) out.push({s, v, g: g.label}); }
    const lvl = ({s, v}) => { const p = s.pl;
      if (s.x50 != null && s.x50 <= -4) return p?.m20 ? `oversold: short a failed bounce near the 20 EMA ${$f(p.m20)}` : 'oversold: wait for a bounce, then short the failure';
      if (v.plan) return `${window.BPLcType(v.plan.type)} below ${$f(v.plan.entry)} once its group weakens`;
      if (s.a50 && s.p200 != null) return `short a rejection at the falling 200-day ≈ ${$f(s.px / (1 + s.p200 / 100))}`;
      return p ? `short a bounce to the 20 EMA ${$f(p.m20)} or a break of the 10-day low ${$f(p.lo10)}` : v.why; };
    const top = out.sort((a, b) => a.s.rs - b.s.rs); nextTk.push(...top.map(z => z.s.t));
    return top.map(z => `<li><a href="${tv(z.s.t)}" target="_blank" rel="noopener"><b>${esc(z.s.t)}</b></a> <span class="vt sw">Short watch</span> <small>RS ${z.s.rs} · ${esc(z.g)} · ${esc(lvl(z))}</small></li>`).join(''); })();
  // ---- 8. price check: the pullback watchlist rule applied to the step 7 names on the right side of their trend
  const priceCheck = (list, sh) => { const seen = new Set(), by = {zone: [], near: [], ext: [], under: []};
    for (const g of list) for (const s of g.stocks) { if (seen.has(s.t)) continue; seen.add(s.t);
      if (!rsOk(s, sh) || (s.dv ?? 0) < 20 || !s.a50 !== sh) continue;
      const c = sh ? window.BPFlush(s) : window.BPChase(s); if (c) by[c.state].push({s, c}); }
    for (const k in by) by[k].sort((a, b) => sh ? a.s.rs - b.s.rs : b.s.rs - a.s.rs); return by; };
  const nextList = nextUp ? `<details class="fl-next"><summary>Next up: ${nextTk.length} short watches</summary><p class="note">Not an entry yet. Set alerts at these levels.</p><ul class="wf-mega">${nextUp}</ul></details>` : '';

  // funnel: each count is a subset of the one before it
  const funnel = (list, sh) => { const seen = new Set(), a = []; for (const g of list) for (const s of g.stocks) if (!seen.has(s.t)) { seen.add(s.t); a.push(s); }
    const t = a.filter(s => rsOk(s, sh) && !s.a50 === sh), p = t.filter(s => (sh ? window.BPFlush(s) : window.BPChase(s))?.state !== 'ext');
    return [[a.length, wk ? "on this week's list" : 'names watched'], [t.length, `${rsTxt(sh)}, ${sh ? 'in a downtrend' : 'above the 50-day'}`], [p.length, sh ? 'not flushed' : 'not extended'], [(sh ? sS : sL).total, `${sh ? 'short' : 'buy'} setups today`]]; };

  // ---- the six gates
  const CM = (window.BPChaseSides?.() ?? []).map(d => window.BPChaseMkt(d)).filter(M => M.total), hotM = CM.find(M => M.hot), C0 = CM[0];
  const cut = s => s.replace(/ \(.*\)/, '');
  const gate = evSoon.length ? `${evSoon.map(e => `${esc(cut(e.ev))} on ${esc(dWk(e.d))}`).join(', ')}: open nothing new until after the reaction.` : ev.length ? `${ev.map(e => `${esc(cut(e.ev))} on ${esc(dWk(e.d))}`).join(', ')}: keep size modest.` : 'No high-impact event in the next 3 sessions.';
  const row = (l, v) => `<li><span>${l}</span><div>${v}</div></li>`;
  const G6 = [
    {t: 'Bias', v: esc(G.env[0]), w: `long ${lm}`, lv: biasLv, href: '#start', q: 'Which side has the edge, and how big?', d: [row('Long size', lm), row('Short size', sm)].join('')},
    {t: 'Health', v: agree ? 'Agrees' : 'Disagrees', w: `${fmt(L.p50, 0)}% above 50-day`, lv: agree ? (healthLv === 'neu' ? 'neu' : 'good') : 'bad', href: '#indexes', q: 'Do breadth and the indexes back the bias?',
      d: row('Stages', `Stage 2 uptrends ${s2 == null ? '–' : fmt(s2, 0) + '%'}, Stage 4 downtrends ${s4 == null ? '–' : fmt(s4, 0) + '%'}`) + row('52-week', `${L.nh52} new highs, ${L.nl52} new lows`) + row('Indexes', esc(ixTxt)) + (agree ? '' : row('So', '<b>Halve your size again.</b>'))},
    {t: 'Events', v: evSoon.length ? 'Hold off' : ev.length ? 'Caution' : 'Clear', w: ev.length ? `${esc(cut(ev[0].ev))}, ${esc(dWk(ev[0].d))}` : 'next 3 sessions', lv: gateLv, href: '#events', q: 'Can anything gap a new trade overnight?', d: row('Market', gate) + row('Earnings', `${nEarn} stocks report within 2 days. Setups already skip names reporting within 3.`)},
    {t: 'Price', v: hotM ? 'Stretched' : 'Normal', w: C0 ? `${C0.zone} in zone, ${C0.ext} ${C0.side === 'short' ? 'flushed' : 'extended'}` : 'no names', lv: hotM ? 'neu' : 'good', href: '#pullbacks', q: "Has the move already run? Don't chase.",
      d: CM.map(M => row(M.side === 'short' ? 'Weak stocks' : 'Leaders', window.BPChaseBar(M))).join('') + (hotM ? row('So', hotM.side === 'short' ? 'Short only names that have bounced into their short zone.' : 'Buy only names in their buy zone.') : '')},
    {t: 'Money', v: esc(M.risk ?? '–'), w: M.lead?.length ? `into ${esc(M.lead[0])}` : 'no leading sector', lv: M.lv ?? 'neu', href: '#sectors', q: 'Which sectors and funds is money moving into?',
      d: row('In', chips((M.lead ?? []).map(k => [k, 'up']).concat((M.imp ?? []).map(k => [k + ' (improving)', 'imp'])))) + row('Out', chips((M.lag ?? []).map(k => [k, 'dn']))) + row('Top funds', chips(fL.map(x => [x.sym + ' ' + x.name, 'up']))) + row('Weak funds', chips(fS.map(x => [x.sym + ' ' + x.name, 'dn'])))},
    {t: 'Themes', v: TS.best ? esc(TS.best.g) : 'Steady', w: TS.best ? `rank ${TS.best.ago} → ${TS.best.now}` : 'no group rising', lv: TS.best ? 'good' : 'neu', href: '#themes', q: 'Which groups are crossing into the leaders?',
      d: (TS.best ? row('Rising', `<b>${esc(TS.best.g)}</b> (${TS.best.ago} → ${TS.best.now})`) : '') + (TS.L1 ? row('Leader', `<b>${esc(TS.L1.g)}</b>, ${esc(TS.L1.hold.toLowerCase())}`) : '') + (TS.slip ? row('Slipping', `<b class="neg">${esc(TS.slip.g)}</b> (${TS.slip.ago} → ${TS.slip.now})`) : '') + row('Themes', ['ai', 'tech'].map(callTag).join(' '))},
  ];
  const GL = {good: '▲', neu: '●', bad: '▼'}, GW = {good: 'go', neu: 'care', bad: 'stop'};
  const gates = G6.map((g, i) => `<button type="button" class="${g.lv}" data-g="${i}" aria-pressed="false"><span class="ck-n"><span><b class="fl-n">${i + 1}</b>${g.t}</span><i class="gl-${g.lv}" role="img" aria-label="${GW[g.lv]}">${GL[g.lv]}</i></span><span class="ck-v${g.v.length > 13 ? ' sm' : ''}">${g.v}</span><span class="ck-w">${g.w}</span></button>`).join('');
  const head = (n, t, s, x = '') => `<div class="fl-h"><b class="fl-n">${n}</b><h3>${t}</h3><small>${s}</small>${x}</div>`;

  // ---- setup cards: a price ladder from stop to the 2R target, with the band where the order is still good
  const ladder = (z, sh) => { const p = z.v.plan, R = Math.abs(p.entry - p.stop), tg = sh ? p.entry - 2 * R : p.entry + 2 * R, lim = sh ? window.BPMinShort(z.s, p) : window.BPMaxPay(z.s, p);
    const lo = Math.min(p.stop, tg, z.s.px), hi = Math.max(p.stop, tg, z.s.px), at = v => (100 * (v - lo) / ((hi - lo) || 1)), seg = (a, b, c) => `<i class="${c}" style="left:${at(Math.min(a, b)).toFixed(1)}%;width:${(at(Math.max(a, b)) - at(Math.min(a, b))).toFixed(1)}%"></i>`;
    return `<div class="ld" role="img" aria-label="Price now ${$f(z.s.px)}, entry ${$f(p.entry)}, ${sh ? 'lowest price to short' : 'highest price to pay'} ${$f(lim)}, stop ${$f(p.stop)}, 2R target ${$f(tg)}">${seg(p.stop, p.entry, 'r')}${seg(p.entry, lim, 'ok')}${seg(lim, tg, 't')}<u style="left:${at(z.s.px).toFixed(1)}%"></u></div>`; };
  const setupCard = (z, sh, i) => { const p = z.v.plan, n = shares(p, sh), lim = sh ? window.BPMinShort(z.s, p) : window.BPMaxPay(z.s, p);
    return `<article class="su${i >= 6 ? ' wf-more' : ''}"${i >= 6 ? ' hidden' : ''}><header><a href="${tv(z.s.t)}" target="_blank" rel="noopener" title="${esc(z.s.n)}">${esc(z.s.t)}</a><small>${esc(p.type)}</small>${B().rsBadge(z.s.rs)}</header>
      <div class="su-e"><span>${sh ? 'Short below' : 'Buy above'}</span><b>${$f(p.entry)}</b></div>${ladder(z, sh)}
      <dl><div><dt>Stop</dt><dd class="neg">${$f(p.stop)}</dd></div><div><dt>${sh ? 'Not below' : 'Pay up to'}</dt><dd>${$f(lim)}</dd></div><div><dt>Risk</dt><dd>${fmt(p.risk, 1)}%</dd></div><div><dt>Shares</dt><dd>${n ? n.toLocaleString() : '–'}</dd></div></dl>
      <footer><small title="${esc(z.f)}">${esc(z.f.split(' · ').at(-1))}</small><button class="btn sm" type="button" data-size="${p.entry.toFixed(2)},${p.stop.toFixed(2)},${esc($('#sz-risk')?.value || '0.5')}">Size</button><button class="btn sm" type="button" data-log="${esc([z.s.t, p.entry.toFixed(2), p.stop.toFixed(2), n, p.type].join(','))}">Log</button></footer></article>`; };

  // ---- one side of the market, steps 7 to 9
  const path = sh => { const bx = sh ? bS : bL, list = sh ? gS : gL, X = sh ? sS : sL, P = priceCheck(list, sh), name = sh ? 'short zone' : 'buy zone';
    const SHOWN = 5, huRow = ({u, p}, fold) => `<div class="hu-r"><span title="${esc(u.label)}">${esc(u.label)}</span><small title="Median RS rating">RS ${u.rs}</small><div class="hu-b" aria-hidden="true"><i style="width:${u.rs}%;background:${u.rs >= 60 ? 'var(--up)' : u.rs >= 40 ? 'var(--neu)' : 'var(--dn)'}"></i></div><div class="chips">${(fold ? p.slice(0, SHOWN) : p).map(s => chip(s, sh)).join('')}${fold && p.length > SHOWN ? `<span class="hu-xs" hidden>${p.slice(SHOWN).map(s => chip(s, sh)).join('')}</span><button type="button" class="hu-x" data-xm aria-expanded="false" aria-label="Show ${p.length - SHOWN} more ${esc(u.label)} names">+${p.length - SHOWN} more</button>` : ''}</div></div>`;
    const hunt = bx.map(b => { const rows = rowsOf(b, sh), first = b.k === 'mega' ? 5 : 6, more = rows.slice(first); return `<div class="hu"><div class="hu-h"><b>${esc(b.title)}</b>${b.href ? `<a href="${b.href}">Open →</a>` : `<small>${b.note}</small>`}</div>${rows.length ? rows.slice(0, first).map(r => huRow(r, b.k !== 'mega')).join('') + (more.length ? `<details class="hu-m"><summary>${more.length} more ${b.k === 'mega' ? (more.length > 1 ? 'industries' : 'industry') : b.k === 'other' ? (more.length > 1 ? 'sectors' : 'sector') : more.length > 1 ? 'layers' : 'layer'}</summary>${more.map(r => huRow(r, b.k !== 'mega')).join('')}</details>` : '') : `<p class="note">${wk ? "None on this week's list." : `No liquid name with ${sh ? `RS ${RS_S + DECK} or lower in a downtrend` : `RS ${RS_L - DECK}+ above its 50-day`}.`}</p>`}</div>`; }).join('');
    const pc = (k, t, s, lv) => { const a = P[k], one = ({s: x, c}) => `<li><a href="${tv(x.t)}" target="_blank" rel="noopener" title="${esc(x.n)} · RS ${x.rs} · now ${$f(x.px)}">${esc(x.t)}</a><span>${k === 'zone' ? `${$f(c.lo)}–${fmt(c.hi, 2)}` : `alert ${$f(c.alert)}`}</span></li>`;
      return `<div class="pc ${lv}"><div class="pc-h"><b>${a.length}</b><div><strong>${t}</strong><small>${s}</small></div></div>${a.length ? `<ul>${a.slice(0, 6).map(one).join('')}</ul>${a.length > 6 ? `<details><summary>${a.length - 6} more</summary><ul>${a.slice(6).map(one).join('')}</ul></details>` : ''}` : '<p class="note">None today.</p>'}</div>`; };
    const against = side === (sh ? 'long' : 'short');
    return `${against ? `<p class="fl-warn">Against today's bias: ${sh ? sm : lm}.</p>` : ''}
      ${head(7, 'Where to hunt', `${sh ? 'Weakest' : 'Strongest'} groups first. <span class="fl-key"><i class="${sh ? 'k-sh' : 'k-up'}"></i>${sh ? 'short' : 'buy'} setup today<i class="k-dk"></i>on deck</span>`, `<span class="fl-btn"><button class="btn sm" type="button" data-tv="${sh ? 'S' : 'L'}" title="Download these names as a TradingView watchlist">TradingView ⬇</button><button class="btn sm" type="button" data-cp="${sh ? 'S' : 'L'}" title="Copy the tickers, comma-separated">Copy</button></span>`)}
      <p class="note hu-o">${wk ? `Only names on this week's ${sh ? 'short' : 'long'} list. ` : ''}Each stock shows once, in the first box that holds it: Liquid mega caps, then AI, then Technology, then Other. Other holds any other stock priced at $${PX_MIN} or more that trades $20M+ a day and has an average daily range (ADR) of ${ADR_MIN}% or more, by sector. Names need ${rsTxt(sh)}${sh ? ' and a downtrend: below the 50 SMA, 150 EMA and 200 SMA, with the 50 SMA falling' : ''}. Greyed-out names are on deck (${deckTxt(sh)}): close, but left out of steps 8 and 9.</p>
      <div class="hu-g">${hunt}${etfTile(sh)}</div>
      ${head(8, 'Is the price right?', `${sh ? 'Weak' : 'Strong'} names from step 7: ${rsTxt(sh)}, ${sh ? 'in a downtrend' : 'above the 50-day'}.`, '<a class="fl-btn" href="#pullbacks">Pullback watchlist →</a>')}
      <div class="pc-g">${pc('zone', `In the ${name}`, sh ? 'Short when it turns down' : 'Buy when it turns up', 'ok')}${pc('near', 'Close', 'Set the alert and wait', 'mid')}${pc('ext', sh ? 'Flushed' : 'Extended', sh ? 'Too late to short here' : "Don't chase these", 'no')}${P.under.length ? pc('under', sh ? 'Above its 20 EMA' : 'Below its 20 EMA', sh ? "Short only once it's back below" : "Buy only once it's back above", 'mid') : ''}</div>
      ${head(9, sh ? 'Short setups to act on' : 'Buy setups to act on', `${sh ? sm : lm}. Shares come from your sizer.`, X.total + nextTk.length ? '<button class="btn sm fl-btn wf-tv" type="button" title="Download every setup and the Next up names as a TradingView watchlist">All setups ⬇</button>' : '')}
      ${X.go.length ? `<p class="ld-key"><span><i class="r"></i>risk to the stop</span><span><i class="ok"></i>order is still good</span><span><i class="t"></i>${sh ? 'too low, skip' : 'too high, skip'} (ends at 2R)</span><span><u></u>price now</span></p><div class="su-g">${X.go.map((z, i) => setupCard(z, sh, i)).join('')}</div>${X.go.length > 6 ? `<button class="btn wf-all" type="button" aria-expanded="false">Show all ${X.go.length}</button>` : ''}`
        : `<p class="note">No liquid ${sh ? 'short' : 'buy'} setup today${X.near.length ? '. Closest:' : '. No setup means no trade.'}</p>${X.near.length ? `<ul class="wf-mega">${X.near.map(z => `<li><a href="${tv(z.s.t)}" target="_blank" rel="noopener"><b>${esc(z.s.t)}</b></a> <span class="vt ${z.v.lv}">${esc(z.v.v)}</span> <small>RS ${z.s.rs} · ${esc(z.v.why)}</small></li>`).join('')}</ul>` : ''}`}${X.deck.length ? `<details class="fl-next"><summary>On deck: ${X.deck.length} more ${sh ? 'short' : 'buy'} setup${X.deck.length > 1 ? 's' : ''} at ${deckTxt(sh)}</summary><p class="note">The pattern is there but the RS is not. Wait for ${rsTxt(sh)}.</p><div class="chips">${X.deck.map(z => chip(z.s, sh)).join('')}</div></details>` : ''}${sh ? nextList : ''}`; };

  // ---- the ETF tile of step 7: funds picked by trend, not by the stocks' RS rule (an index fund rarely has an extreme RS).
  // long = above the 50 SMA, 150 EMA and 200 SMA with the 50 SMA rising; short = the mirror. A setup is a pullback to the 50 SMA or 20 EMA that turned back.
  const CLS = [['Index', g => g === 'Broad market'], ['Sectors', g => g === 'Sectors'], ['Commodities', (g, y) => /^Commod/.test(g) && !/^(IBIT|ETHA|TLT|UUP)$/.test(y)], ['Crypto', (g, y) => /^(IBIT|ETHA)$/.test(y)], ['Bonds & dollar', (g, y) => /^(TLT|UUP)$/.test(y)], ['Industries & themes', () => true]];
  const etfPlan = (e, sh) => { const p = e.pl, k = sh ? 1 : -1;   // k flips the long rule into the short one
    if (sh ? p.hi3 - p.lo15 < 2 * p.atr : p.hi15 - p.lo3 < 2 * p.atr) return null;
    for (const [nm, m, f] of [['50 SMA', p.m50, p.f50], ['20 EMA', p.e20, p.f20]]) {
      const far = k * (m - e.last), tip = k * ((sh ? p.hi3 : p.lo3) - m);
      if (f !== (sh ? 1 : 0) || tip < -0.25 * p.atr || far <= 0 || far > 1.5 * p.atr) continue;
      const entry = (sh ? p.lo : p.hi) * (1 - k * 0.001), stop = sh ? Math.max(m + 0.25 * p.atr, p.hi * 1.001) : Math.min(m - 0.25 * p.atr, p.lo * 0.999), risk = 100 * k * (stop - entry) / entry;
      if (risk > 0 && risk <= 8) return {nm, entry, stop, risk};
    } return null; };
  const etfs = sh => (D.etfs ?? []).filter(e => e.pl && (sh ? e.last < Math.min(e.pl.m50, e.pl.e150, e.pl.m200) && e.pl.f50 === 1 : e.last > Math.max(e.pl.m50, e.pl.e150, e.pl.m200) && e.pl.f50 === 0))
    .map(e => { const x = {px: e.last, adr: e.adr, pl: e.pl}; return {e, cls: CLS.find(([, f]) => f(e.grp, e.sym))[0], p: etfPlan(e, sh), c: sh ? window.BPFlush(x) : window.BPChase(x)}; })
    .sort((a, b) => !a.p - !b.p || (sh ? a.e.rs - b.e.rs : b.e.rs - a.e.rs));
  const ES = {L: {zone: 'In buy zone', near: 'Close', ext: 'Extended', under: 'Below 20 EMA'}, S: {zone: 'In short zone', near: 'Close', ext: 'Flushed', under: 'Above 20 EMA'}};
  const etfTile = sh => { const a = eS[sh ? 'S' : 'L']; if (!(D.etfs ?? []).some(e => e.pl)) return '';
    const li = ({e, p, c}) => `<li${p ? ` class="${sh ? 'sh' : 'up'}"` : ''}><a href="${tv(e.sym)}" target="_blank" rel="noopener" title="${esc(e.name)} · now ${$f(e.last)} · RS ${e.rs} among the funds">${esc(e.sym)}</a><span>${esc(e.name)}</span><small>${p ? `${sh ? 'Short below' : 'Buy above'} ${$f(p.entry)}, stop ${$f(p.stop)}` : `${ES[sh ? 'S' : 'L'][c?.state] ?? ''}${c && c.state !== 'zone' ? `, alert ${$f(c.alert)}` : ''}`}</small></li>`;
    return `<div class="hu wide"><div class="hu-h"><b>ETFs to ${sh ? 'short' : 'buy'}</b><a href="#etfs">Open →</a></div><p class="note">Funds in ${sh ? 'a downtrend: below the 50 SMA, 150 EMA and 200 SMA, with the 50 SMA falling' : 'an uptrend: above the 50 SMA, 150 EMA and 200 SMA, with the 50 SMA rising'}. Highlighted = ${sh ? 'bounced into' : 'pulled back to'} its 50 SMA or 20 EMA and turned ${sh ? 'down' : 'up'}.</p>
      <div class="et-g">${CLS.map(([n]) => { const r = a.filter(z => z.cls === n); return `<div><b>${esc(n)}</b>${r.length ? `<ul>${r.slice(0, 6).map(li).join('')}</ul>${r.length > 6 ? `<details class="hu-m"><summary>${r.length - 6} more</summary><ul>${r.slice(6).map(li).join('')}</ul></details>` : ''}` : `<p class="note">None in ${sh ? 'a downtrend' : 'an uptrend'}.</p>`}</div>`; }).join('')}</div></div>`; };
  const eS = {L: etfs(false), S: etfs(true)};

  const bigSide = side === 'long' ? 'Work the long side' : side === 'short' ? 'Work the short side' : 'Both sides, half size';
  const go = [evSoon.length ? 'Open nothing new until the event has passed.' : `Longs ${lm}, shorts ${sm}${agree ? '' : ', then halve it: health disagrees'}.`,
    G.wash ? 'Washed out: no new shorts after a flush.' : hotM ? (hotM.side === 'short' ? 'Short only bounces.' : 'Buy only in the buy zone.') : '', 'No setup means no trade.'].filter(Boolean).join(' ');
  const F = funnel(side === 'short' ? gS : gL, side === 'short');
  window.BPFlowHero = {lv: evSoon.length ? 'bad' : !agree ? 'neu' : biasLv, k: "Today's game plan", big: bigSide, sub: go,
    viz: `<ol class="fn">${F.map(([n, t], i) => `<li class="${i === 3 ? 'last' : ''}" style="--w:${F[0][0] ? Math.max(9, 100 * n / F[0][0]).toFixed(0) : 9}%"><i aria-hidden="true"></i><b>${n}</b><span>${t}</span></li>`).join('')}</ol>`};

  let show = store.get('wf.side', null); if (!['L', 'S'].includes(show?.k) || show.for !== side) show = {k: side === 'short' ? 'S' : 'L', for: side};   // follow the bias; a manual choice lasts until the bias changes
  box.innerHTML = `<div class="ck-head"><h3>Check the market first</h3><div class="ck-sum">${['good', 'neu', 'bad'].map(l => `<span><i class="gl-${l}">${GL[l]}</i> <b>${G6.filter(g => g.lv === l).length}</b> ${GW[l]}</span>`).join('')}</div></div>
    <div class="ck fl-g">${gates}</div><div class="fl-d" id="fl-d" aria-live="polite"></div>
    <div class="fl-side"><h3>Then find the trade</h3><div class="seg" role="group" aria-label="Side"><button type="button" data-sd="L">Longs <small>${sL.total}</small></button><button type="button" data-sd="S">Shorts <small>${sS.total}</small></button></div></div>
    ${W ? `<div class="wk-bar${wk && W.old ? ' off' : ''}"><p>${wk ? `<b>This week's list only.</b> ${nOn(W.L)} of its ${W.L.size} longs and ${nOn(W.S)} of its ${W.S.size} shorts are in the four boxes below, ${W.madeTxt}.${W.old ? ' <b>This list is from an earlier week.</b>' : ''}` : "<b>Showing every name in the four boxes.</b> Switch to this week's list for the names picked on Sunday."} <a href="#weekly">See the list →</a></p><div class="seg" role="group" aria-label="Names to use"><button type="button" data-un="1" aria-pressed="${!wk}">All names</button><button type="button" data-un="0" aria-pressed="${wk}">This week's list</button></div></div>` : ''}
    <div data-pane="L">${path(false)}</div><div data-pane="S">${path(true)}</div>
    ${head(10, 'Place it, manage it, log it', '', '<a class="fl-btn" href="#journal">Journal →</a>')}
    <ol class="ex-s"><li><b>Wait</b>30 minutes after the open. Never chase a gap.</li><li><b>Order</b>Stop order at the entry, with the stop loss shown.</li><li><b>Sell a third</b>at 2R, twice what you risked.</li><li><b>Trail</b>the rest under the 20 EMA (over it for shorts).</li><li><b>Log it</b>and review on Sunday.</li></ol>`;
  const setSide = k => { box.querySelectorAll('[data-sd]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sd === k)); box.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== k; }); };
  setSide(show.k); box.querySelectorAll('[data-sd]').forEach(b => b.onclick = () => { store.set('wf.side', {k: b.dataset.sd, for: side}); setSide(b.dataset.sd); });
  box.querySelectorAll('[data-un]').forEach(b => b.onclick = () => { allMkt = b.dataset.un === '1'; window.BPFlow(); box.querySelector(`[data-un="${b.dataset.un}"]`)?.focus(); });
  const det = $('#fl-d'), hint = '<p class="note">Select a tile for the detail behind it.</p>'; det.innerHTML = hint;
  box.querySelector('.fl-g').onclick = e => { const b = e.target.closest('button'); if (!b) return; const on = b.getAttribute('aria-pressed') === 'true';
    box.querySelectorAll('.fl-g button').forEach(x => x.setAttribute('aria-pressed', x === b && !on)); if (on) { det.innerHTML = hint; return; }
    const g = G6[b.dataset.g]; det.innerHTML = `<div class="fl-dh"><b>${g.q}</b><a href="${g.href}">Open the page →</a></div><ul>${g.d}</ul>`; };
  box.querySelectorAll('.wf-all').forEach(b => b.onclick = () => { const open = b.getAttribute('aria-expanded') !== 'true', p = b.closest('[data-pane]');
    p.querySelectorAll('.wf-more').forEach(r => { r.hidden = !open; }); b.setAttribute('aria-expanded', open); b.textContent = open ? 'Show the first 6' : `Show all ${p.querySelectorAll('.su').length}`; });
  box.querySelectorAll('[data-xm]').forEach(b => b.onclick = () => { const x = b.previousElementSibling, open = x.hidden; x.hidden = !open; b.setAttribute('aria-expanded', open); b.textContent = open ? 'Show fewer' : `+${x.children.length} more`; });
  box.querySelectorAll('[data-tv]').forEach(b => b.onclick = e => { const sh = b.dataset.tv === 'S', fund = eS[sh ? 'S' : 'L'].map(z => z.e.sym), txt = [pathTV(sh ? bS : bL, sh), fund.length ? '###ETFs,' + fund.join(',') : ''].filter(Boolean).join(',');
    if (!txt) return B().toast('No names on this path today.'); B().saveFile(txt, sh ? 'Short path' : 'Long path', 'txt', e.currentTarget); });
  box.querySelectorAll('[data-cp]').forEach(b => b.onclick = async () => { const sh = b.dataset.cp === 'S';
    const t = [...new Set((sh ? bS : bL).flatMap(x => rowsOf(x, sh).flatMap(r => r.p.filter(s => rsOk(s, sh)).map(s => s.t))))].join(',');
    if (!t) return B().toast('No names on this path today.');
    try { await navigator.clipboard.writeText(t); B().toast(`Copied ${t.split(',').length} tickers`); } catch { B().toast('Copy blocked by the browser'); } });
  box.querySelectorAll('.wf-tv').forEach(tvB => tvB.onclick = e => { const sec = (h, a) => a.length ? `###${h},${a.join(',')}` : '';
    const L = sec('Long setups', sL.go.map(z => z.s.t)), Sh = sec('Short setups', sS.go.map(z => z.s.t)), N = sec('Short watch next up', nextTk);
    B().saveFile([...(side === 'short' ? [Sh, L] : [L, Sh]), N].filter(Boolean).join(','), 'Setups to act on', 'txt', e.currentTarget); });
   window.BPLook?.('workflow');
};
}

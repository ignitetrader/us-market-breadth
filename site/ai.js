{
/* Theme baskets (AI, Agriculture & food): hand-picked watchlists of US stocks split into layers,
   whatever their Nasdaq industry group. Each layer: a strength score, rotation vs the market, breadth, setups and its stocks. */
const B = () => window.BP;
// tickers listed here are also forced into the data job's universe (pipeline/build_data.py reads this file)
const $ = s => document.querySelector(s);
const THEMES = {
  ai: {name: 'AI', title: 'AI theme', layers: [
    {k: 'Chips', d: 'GPUs, memory, chip design and the tools that make chips', t: 'NVDA AVGO AMD TSM MU ARM QCOM MRVL INTC ASML AMAT LRCX KLAC ADI MPWR ALAB CRDO SNPS CDNS TXN NXPI ON MCHP LSCC RMBS SITM AMKR TER ONTO ENTG MKSI NVMI CAMT FORM GFS SWKS QRVO MTSI SMTC POWI'},
    {k: 'Networking & hardware', d: 'Data-centre switches, optics, servers, memory and storage', t: 'ANET CSCO CIEN COHR LITE FN AAOI VIAV APH TEL GLW KEYS SMCI DELL HPE IBM PSTG NTAP WDC STX SNDK CLS JBL FLEX SANM NOK'},
    {k: 'Power & data centres', d: 'Electricity, cooling, grid build-out and data-centre landlords', t: 'VRT ETN GEV HUBB NVT POWL MOD TT BE CEG VST NRG TLN NEE AEP OKLO SMR CCJ LEU PWR MTZ FIX EME EQIX DLR IRM IREN CORZ APLD CIFR WULF HUT'},
    {k: 'AI labs & platforms', d: 'AI model makers, hyperscalers and AI clouds that buy the hardware', t: 'ANT MSFT GOOGL AMZN META ORCL AAPL NBIS CRWV AKAM DOCN'},
    {k: 'AI software', d: 'Software selling AI to businesses: data, security, apps', t: 'PLTR NOW CRM SNOW DDOG MDB CRWD PANW ZS NET NTSK FTNT OKTA S ADBE INTU WDAY ADSK TEAM HUBS SHOP ESTC GTLB PATH AI SOUN BBAI TEM APP RDDT DUOL'},
    {k: 'Robotics & devices', d: 'Robots, self-driving and automation that put AI into machines', t: 'TSLA ISRG SYM ROK ZBRA CGNX SERV RR'},
  ]},
  food: {name: 'Agriculture & food', title: 'Agriculture & food theme', layers: [
    {k: 'Fertilizer & crop inputs', d: 'Nitrogen, potash, phosphate, seeds and crop protection', t: 'CF NTR MOS CTVA FMC ICL IPI AVD SMG'},
    {k: 'Farm machinery & irrigation', d: 'Tractors, equipment and water for farms', t: 'DE AGCO CNH LNN TITN VMI ALG'},
    {k: 'Grain traders & processors', d: 'Buy, store, ship and process crops; biofuels', t: 'ADM BG ANDE INGR DAR GPRE SEB'},
    {k: 'Protein & packaged food', d: 'Meat, eggs and packaged food makers', t: 'TSN PPC CALM VITL HRL CAG GIS KHC SJM POST LW BRBR MKC'},
    {k: 'Farmland, water & distribution', d: 'Farmland owners, water utilities and food distributors', t: 'FPI LAND AWK XYL WTRG CWT SYY USFD PFGC UNFI'},
  ]},
};
const med = a => { const b = a.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };

// RS by period: each stock's 12M, 6M, 3M and 1M return as a 1-99 percentile against all stocks
let RSP = null;
function rsPeriods() {
  if (RSP) return RSP;
  const {S} = B(), out = new Map(S.map(s => [s.t, {}]));
  for (const [k, f] of [['m12', 'r252'], ['m6', 'r126'], ['m3', 'r63'], ['m1', 'r20']]) {
    const a = S.filter(s => s[f] != null && !isNaN(s[f])).sort((x, y) => x[f] - y[f]), n = a.length;
    a.forEach((s, i) => { out.get(s.t)[k] = Math.round(1 + 98 * i / Math.max(1, n - 1)); });
  }
  return (RSP = out);
}
const TREND = {
  Improving: ['good', 'RS rising: 1M well above 12M and still climbing'], 'Steady strong': ['good', 'RS 70+ in every period'],
  Mixed: ['neu', 'no clear direction'], 'Steady weak': ['bad', 'RS 30 or lower in every period'], Slipping: ['bad', 'RS falling: 1M well below 12M and still dropping'],
};
const rsTrend = p => { const v = [p.m12, p.m6, p.m3, p.m1]; if (v.some(x => x == null)) return 'Mixed';
  const d = p.m1 - p.m12; return d >= 15 && p.m1 >= p.m3 - 5 ? 'Improving' : d <= -15 && p.m1 <= p.m3 + 5 ? 'Slipping' : v.every(x => x >= 70) ? 'Steady strong' : v.every(x => x <= 30) ? 'Steady weak' : 'Mixed'; };

function layerRows(th) {
  const {S} = B(), byT = new Map(S.map(s => [s.t, s]));
  const mk20 = med(S.map(s => s.r20)), mk63 = med(S.map(s => s.r63));
  const rows = th.layers.map(L => {
    const a = L.t.split(' ').map(t => byT.get(t)).filter(Boolean).map(s => ({s, v: window.BPVerdict(s)}));
    const st = a.map(x => x.s);
    const r20 = med(st.map(s => s.r20)), r63 = med(st.map(s => s.r63));
    const x = (r63 ?? 0) - (mk63 ?? 0), y = (r20 ?? 0) - (mk20 ?? 0);
    const q = x >= 0 ? (y >= 0 ? ['Leading', 'q-lead'] : ['Weakening', 'q-weak']) : (y >= 0 ? ['Improving', 'q-imp'] : ['Lagging', 'q-lag']);
    return {...L, a, n: a.length, r20, r63, x, y, q, a50: a.length ? 100 * st.filter(s => s.a50).length / a.length : null,
      rs: med(st.map(s => s.rs)), buy: a.filter(z => z.v.lv === 'good').length, sh: a.filter(z => z.v.lv === 'short').length,
      earn: st.filter(s => s.ed != null && s.ed >= 0 && s.ed <= 14).sort((p, q) => p.ed - q.ed).map(s => s.t)};
  }).filter(r => r.n);
  // strength score 0-100: average rank across layers of median RS, share above the 50-day, 1M and 3M vs the market
  const keys = ['rs', 'a50', 'y', 'x'], n = rows.length;
  for (const r of rows) r.score = n > 1 ? Math.round(100 * keys.reduce((t, k) => t + rows.filter(o => (o[k] ?? -1e9) < (r[k] ?? -1e9)).length / (n - 1), 0) / keys.length) : 50;
  return rows.sort((a, b) => b.score - a.score || (b.rs ?? 0) - (a.rs ?? 0));
}

window.BPAI = () => {
  const box = $('#ai-body'); if (!box) return;
  const {S, esc, fmt, sgn, pctCls, tv, saveFile, store} = B();
  let key = store.get('theme.k', 'ai'); if (!THEMES[key]) key = 'ai';
  const th = THEMES[key];
  $('#ai-seg').innerHTML = Object.entries(THEMES).map(([k, t]) => `<button type="button" data-k="${k}" aria-pressed="${k === key}">${esc(t.name)}</button>`).join('');
  $('#ai-seg').onclick = e => { const b = e.target.closest('button[data-k]'); if (b) { store.set('theme.k', b.dataset.k); window.BPAI(); window.BPTake?.('main'); } };
  const view = store.get('theme.v', 'layers');
  $('#ai-view').innerHTML = [['layers', 'Layers'], ['rs', 'RS trend (12M → 1M)']].map(([k, l]) => `<button type="button" data-v="${k}" aria-pressed="${k === view}">${l}</button>`).join('');
  $('#ai-view').onclick = e => { const b = e.target.closest('button[data-v]'); if (b) { store.set('theme.v', b.dataset.v); window.BPAI(); } };
  const best = layerRows(th);
  const find = ($('#ai-find')?.value ?? '').trim().toUpperCase();
  $('#ai-find').oninput = () => { clearTimeout(window.__aiF); window.__aiF = setTimeout(() => window.BPAI(), 250); };
  const inTheme = find && best.some(r => r.a.some(z => z.s.t === find));
  const other = find && !inTheme ? Object.entries(THEMES).find(([k2, t2]) => k2 !== key && t2.layers.some(L => L.t.split(' ').includes(find))) : null;
  const fm = $('#ai-findmsg');
  fm.hidden = !find || inTheme;
  if (find && !inTheme) fm.innerHTML = other ? `${esc(find)} is in the <button type="button" class="linkbtn" id="ai-go">${esc(other[1].name)}</button> theme.` : `${esc(find)} isn't in the ${esc(th.name)} theme${B().S.some(s => s.t === find) ? '' : ' or in this dashboard\'s universe'}.`;
  if (other) $('#ai-go').onclick = () => { store.set('theme.k', other[0]); window.BPAI(); window.BPTake?.('main'); };
  if (!best.length) { box.innerHTML = '<p class="empty">None of this watchlist is in the data file.</p>'; return; }
  const all = best.flatMap(r => r.a), tA50 = 100 * all.filter(z => z.s.a50).length / all.length, mkA50 = 100 * S.filter(s => s.a50).length / S.length;
  const chip = ({s, v}) => `<a${s.t === find ? ' id="ai-hit"' : ''} class="chip${s.t === find ? ' find' : ''} ${v.lv === 'good' ? 'h6' : v.lv === 'short' ? 'sh sv' : v.lv === 'sw' ? 'sh' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs ?? '–'} · 1M ${sgn(s.r20)}% · ${esc(v.v)}: ${esc(v.why)}${s.e && s.ed != null && s.ed >= 0 ? ` · earnings ${esc(B().dShort(s.e))} (in ${s.ed} days)` : ''}${s.age < 63 ? ` · IPO, listed ${s.age} sessions ago` : ''}">${esc(s.t)}${s.age < 63 ? '<sup>IPO</sup>' : ''}<span class="r">${s.rs ?? '–'}</span>${s.ed != null && s.ed >= 0 && s.ed <= 14 ? '<span class="e"></span>' : ''}</a>`;
  const sortStocks = a => [...a].sort((p, q) => (q.s.rs ?? 100) - (p.s.rs ?? 100));   // new listings (no RS yet) first
  const sc = v => `<span class="ai-sc"><i style="width:${v}%;background:${v >= 60 ? 'var(--up)' : v >= 40 ? 'var(--neu-d)' : 'var(--dn)'}"></i></span><b>${v}</b>`;
  const top = best[0], bot = best.at(-1);
  const heat = v => v == null ? '' : v >= 80 ? 'h-up2' : v >= 60 ? 'h-up1' : v <= 20 ? 'h-dn2' : v <= 40 ? 'h-dn1' : '';
  const rsTable = rows => {
    const P = rsPeriods(), k = store.get('theme.rsk', 'd');
    const list = rows.flatMap(r => r.a.map(z => { const p = P.get(z.s.t) ?? {}; return {...z, L: r.k, p, d: p.m1 != null && p.m12 != null ? p.m1 - p.m12 : null, tr: rsTrend(p)}; })).filter(x => !inTheme || x.s.t === find);
    const vOrd = {good: 0, neu: 1, sw: 2, short: 3, bad: 4};
    const ord = {Improving: 0, 'Steady strong': 1, Mixed: 2, 'Steady weak': 3, Slipping: 4};
    const val = x => k === 't' ? x.s.t : k === 'L' ? x.L : k === 'tr' ? ord[x.tr] : k === 'd' ? -(x.d ?? -999) : k === 'vd' ? vOrd[x.v.lv] ?? 9
      : ['rs', 'p50', 'p200'].includes(k) ? -(x.s[k] ?? -999) : k === 'd52' ? (x.s.d52 ?? 999) : -(x.p[k] ?? -1);
    list.sort((a, b) => { const p = val(a), q = val(b); return typeof p === 'string' ? p.localeCompare(q) : p - q; });
    // price vs a moving average: % away, green above / red below; 200-day gets its slope arrow
    const ma = (p, above, up) => p == null ? (above == null ? '–' : `<span class="${above ? 'pos' : 'neg'}">${above ? 'above' : 'below'}</span>`)
      : `<span class="${p >= 0 ? 'pos' : 'neg'}">${p > 0 ? '+' : ''}${fmt(p, 1)}%</span>${up == null ? '' : ` <small class="note" title="200-day average ${up ? 'rising' : 'falling'} over the last month">${up ? '↗' : '↘'}</small>`}`;
    const cnt = t => list.filter(x => x.tr === t).length;
    const th = (key, lbl, num = true) => `<th class="${num ? 'num' : ''}${key === k ? ' sortcol' : ''}" data-rk="${key}" style="cursor:pointer">${lbl}</th>`;
    return `<p class="ai-rsum"><span class="th-pill good">${cnt('Improving')} improving</span><span class="th-pill good">${cnt('Steady strong')} steady strong</span><span class="th-pill neu">${cnt('Mixed')} mixed</span><span class="th-pill bad">${cnt('Steady weak')} steady weak</span><span class="th-pill bad">${cnt('Slipping')} slipping</span></p>
      <div class="scroll ai-freeze"><table class="ai-rs" id="ai-rs"><thead><tr>${th('t', 'Stock', false)}${th('L', 'Layer', false)}${th('m12', 'RS 12M')}${th('m6', 'RS 6M')}${th('m3', 'RS 3M')}${th('m1', 'RS 1M')}${th('d', '1M vs 12M')}${th('tr', 'Trend', false)}${th('rs', 'RS rating')}${th('p50', 'vs 50d')}${th('p200', 'vs 200d')}${th('d52', 'Off high')}${th('vd', 'Verdict today', false)}</tr></thead><tbody>` +
      list.map(x => `<tr><td><a href="${tv(x.s.t)}" target="_blank" rel="noopener"><b>${esc(x.s.t)}</b></a>${x.s.age < 63 ? '<sup class="note"> IPO</sup>' : ''}${x.s.ed != null && x.s.ed >= 0 && x.s.ed <= 14 ? ' <b style="color:var(--acc)" title="earnings within 2 weeks">●</b>' : ''} <small class="note">${esc((x.s.n ?? '').slice(0, 16))}</small></td><td><small>${esc(x.L)}</small></td>` +
        ['m12', 'm6', 'm3', 'm1'].map(m => `<td class="num"><span class="hc ${heat(x.p[m])}">${x.p[m] ?? '–'}</span></td>`).join('') +
        `<td class="num">${x.d == null ? '–' : `<b class="${x.d > 0 ? 'pos' : x.d < 0 ? 'neg' : ''}">${x.d > 0 ? '▲' : x.d < 0 ? '▼' : ''}${Math.abs(x.d)}</b>`}</td>` +
        `<td><span class="th-pill ${TREND[x.tr][0]}" title="${esc(TREND[x.tr][1])}">${x.tr}</span></td><td class="num"><span class="hc ${heat(x.s.rs)}" title="overall RS rating (weighted 12M, recent quarter counts most): the number the verdict uses">${x.s.rs ?? '–'}</span></td>` +
        `<td class="num">${ma(x.s.p50, x.s.a50, null)}</td><td class="num">${ma(x.s.p200, x.s.a200, x.s.u200)}</td>` +
        `<td class="num">${x.s.d52 == null ? '–' : `<span class="${x.s.d52 <= 5 ? 'pos' : x.s.d52 >= 30 ? 'neg' : ''}">−${fmt(x.s.d52, 0)}%</span>`}</td>` +
        `<td><span class="vt ${x.v.lv}" title="${esc(x.v.why ?? '')}">${esc(x.v.v)}</span><br><small class="note ai-why">${esc(x.v.why ?? '')}</small></td></tr>`).join('') +
      '</tbody></table></div><p class="note">RS by period = the stock\'s 12, 6, 3 and 1-month return ranked against all US stocks (1 to 99). Reading left to right shows the path: rising numbers = improving, falling = slipping. <b>Improving</b>: 1M at least 15 above 12M and not fading this month (1M within 5 of 3M or higher). <b>Slipping</b>: the mirror. <b>Steady strong / weak</b>: 70+ / 30 or lower in every period. <b>RS rating</b>: the overall score the verdict uses, so a stock can have a top 1M RS but a weak rating. <b>vs 50d / 200d</b>: price above (+) or below (−) each average; ↗/↘ = 200-day rising or falling. <b>Off high</b>: % below the 52-week high. <b>Turnaround watch</b>: weak long term but strong this month and above its 50-day, so neither a short nor a buy until it clears the 200-day. Click a column to sort.</p>';
  };
  box.innerHTML = `<div class="ai-sum">
      <div class="mm-card ${tA50 >= mkA50 + 5 ? 'good' : tA50 <= mkA50 - 5 ? 'bad' : 'neu'}"><span class="mm-k">${esc(th.name)} stocks above the 50-day</span><b>${fmt(tA50, 0)}%</b><p>vs ${fmt(mkA50, 0)}% of all stocks: ${esc(th.name)} is ${tA50 >= mkA50 + 5 ? 'stronger than' : tA50 <= mkA50 - 5 ? 'weaker than' : 'in line with'} the market.</p></div>
      <div class="mm-card ${top.score >= 60 && ['Leading', 'Improving'].includes(top.q[0]) ? 'good' : 'neu'}"><span class="mm-k">Strongest layer</span><b>${esc(top.k)}</b><p>score ${top.score} · median RS ${fmt(top.rs, 0)} · ${fmt(top.a50, 0)}% above the 50-day</p></div>
      <div class="mm-card bad"><span class="mm-k">Weakest layer</span><b>${esc(bot.k)}</b><p>score ${bot.score} · median RS ${fmt(bot.rs, 0)} · ${fmt(bot.a50, 0)}% above the 50-day</p></div>
    </div>
    <div id="ai-main"><div class="scroll"><table class="ai-t"><thead><tr><th style="cursor:default">Layer</th><th style="cursor:default">Strength</th><th style="cursor:default">Rotation</th><th class="num" style="cursor:default">Median RS</th><th class="num" style="cursor:default">Above 50d</th><th class="num" style="cursor:default">1M vs mkt</th><th class="num" style="cursor:default">3M vs mkt</th></tr></thead><tbody>` +
    best.map(r => `<tr><td><b>${esc(r.k)}</b> <small class="note">${r.n}</small><br><small class="note">${esc(r.d)}${r.buy ? ` · <span class="pos">${r.buy} buy setup${r.buy > 1 ? 's' : ''}</span>` : ''}${r.sh ? ` · <span class="neg">${r.sh} short setup${r.sh > 1 ? 's' : ''}</span>` : ''}${r.earn.length ? ` · <span style="color:var(--acc)">earnings soon: ${r.earn.map(esc).join(', ')}</span>` : ''}</small></td>` +
      `<td>${sc(r.score)}</td><td><span class="mm-q ${r.q[1]}">${r.q[0]}</span></td><td class="num">${fmt(r.rs, 0)}</td><td class="num">${fmt(r.a50, 0)}%</td>` +
      `<td class="num"><span class="${pctCls(r.y)}">${sgn(r.y)}</span></td><td class="num"><span class="${pctCls(r.x)}">${sgn(r.x)}</span></td></tr>` +
      `<tr class="ai-chips"><td colspan="7"><div class="chips">${sortStocks(r.a).map(chip).join('')}</div></td></tr>`).join('') + '</tbody></table></div><p class="note">Strength (0–100): how the layer ranks against the other layers on median RS, share above the 50-day, and 1M and 3M return vs the market. Chips: strongest RS first. Green = buy setup, purple = short setup, pink = short watch, grey = no setup. <b style="color:var(--acc)">●</b> = earnings within 2 weeks. IPO = listed under 3 months; RS needs about 3 months of history, so new listings show –.</p></div>';
  if (view === 'rs') {
    $('#ai-main').innerHTML = rsTable(best);
    $('#ai-rs').onclick = e => { const h = e.target.closest('th[data-rk]'); if (!h) return; store.set('theme.rsk', h.dataset.rk); window.BPAI(); };
  }
  if (inTheme && view !== 'rs') document.getElementById('ai-hit')?.scrollIntoView({block: 'center', behavior: 'smooth'});
  const lead = best.filter(r => r.q[0] === 'Leading' || r.q[0] === 'Improving');
  $('#ai-title').textContent = lead.length ? `${th.title}: money favours ${lead.slice(0, 2).map(r => r.k.toLowerCase()).join(' and ')}` : `${th.title}: ${top.k} is the strongest layer, but every layer trails the market`;
  // takeaway always summarises the AI theme
  const ai = key === 'ai' ? best : layerRows(THEMES.ai), aiAll = ai.flatMap(r => r.a);
  window.BPAISum = {aiA50: aiAll.length ? 100 * aiAll.filter(z => z.s.a50).length / aiAll.length : 0, mkA50, best: ai[0]?.k, worst: ai.at(-1)?.k, name: th.name, tA50, tBest: top.k, tWorst: bot.k};
  const fname = th.title;
  const tvTxt = () => best.map(r => `###${r.k.replace(/&/g, 'and').replace(/,/g, ' ')},${sortStocks(r.a).map(z => z.s.t).join(',')}`).join(',');
  $('#ai-tv').onclick = e => saveFile(tvTxt(), fname, 'txt', e.currentTarget);
  $('#ai-csv').onclick = e => saveFile('Layer,Ticker,Name,RS,1M %,Above 50-day,Verdict\n' + best.flatMap(r => sortStocks(r.a).map(({s, v}) => [`"${r.k}"`, s.t, `"${(s.n ?? '').replace(/"/g, '')}"`, s.rs ?? '', s.r20 ?? '', s.a50 ? 'yes' : 'no', v.v].join(','))).join('\n'), fname, 'csv', e.currentTarget);
};
}

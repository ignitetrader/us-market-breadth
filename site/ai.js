{
/* Theme baskets (AI, Technology incl. communication services, Agriculture & food): hand-picked watchlists of US stocks
   split into layers, whatever their Nasdaq industry group. A stock can sit in more than one theme (the Decision workflow
   shows it once: liquid mega caps, then AI, then Technology, then other high-ADR names; it leaves out food and Rest of market, which is built from the data by sector). Each layer: a strength score, rotation vs the market, breadth, setups and its stocks. */
const B = () => window.BP;
// tickers listed here are also forced into the data job's universe (pipeline/build_data.py reads this file)
const $ = s => document.querySelector(s);
const THEMES = MKT.themes ?? {
  ai: {name: 'AI', title: 'AI theme', layers: [
    {k: 'Chips', d: 'GPUs, memory, chip design and the tools that make chips', t: 'NVDA AVGO AMD TSM MU ARM QCOM MRVL INTC ASML AMAT LRCX KLAC ADI MPWR ALAB CRDO SNPS CDNS TXN NXPI ON MCHP LSCC RMBS SITM AMKR TER ONTO ENTG MKSI NVMI CAMT FORM GFS SWKS MTSI SMTC POWI CBRS VICR AEIS'},
    {k: 'Networking & hardware', d: 'Data-centre switches, optics, servers, memory and storage', t: 'ANET CSCO CIEN COHR LITE FN AAOI VIAV APH TEL GLW KEYS SMCI DELL HPE IBM NTAP WDC STX SNDK CLS JBL FLEX SANM NOK P TTMI BELFB'},
    {k: 'Power & data centres', d: 'Electricity, cooling, grid build-out and data-centre landlords', t: 'VRT ETN GEV HUBB NVT POWL MOD TT BE CEG VST NRG TLN NEE AEP OKLO SMR CCJ LEU PWR MTZ FIX EME EQIX DLR IRM IREN CORZ APLD CIFR WULF HUT JCI CARR CMI GNRC AGX IESC STRL DY PRIM AAON FPS WCC BWXT XE FRVO SEI SO D ETR PEG UEC NXE RIOT MARA CLSK IOND CSQR GDS'},
    {k: 'AI labs & platforms', d: 'AI model makers, hyperscalers and AI clouds that buy the hardware', t: 'ANT MSFT GOOGL AMZN META ORCL AAPL NBIS CRWV AKAM DOCN SHAZ'},
    {k: 'AI software', d: 'Software selling AI to businesses: data, security, apps', t: 'PLTR NOW CRM SNOW DDOG MDB CRWD PANW ZS NET NTSK FTNT OKTA S ADBE INTU WDAY ADSK TEAM HUBS SHOP ESTC GTLB PATH AI SOUN BBAI TEM APP RDDT DUOL INOD'},
    {k: 'Robotics & devices', d: 'Robots, self-driving and automation that put AI into machines', t: 'TSLA ISRG SYM ROK ZBRA CGNX SERV RR AGLT MBLY AUR HSAI OUST'},
  ]},
  tech: {name: 'Technology', title: 'Technology theme', layers: [
    {k: 'Semiconductors', d: 'Chip designers, memory, foundries and the tools that make chips', t: 'NVDA AVGO TSM ASML AMD MU INTC TXN QCOM AMAT LRCX KLAC ADI ARM MRVL SKHY NXPI MPWR MCHP ON STM UMC ASX ALAB CRDO CBRS Q LSCC GFS SWKS TSEM TER ENTG MKSI ONTO CRUS SLAB SYNA ALGM SIMO MXL AMBA DIOD WOLF NVTS AXTI PENG PLAB KLIC AMKR CAMT FORM NVMI MTSI SMTC RMBS SITM POWI SNPS CDNS ICHR UCTT IPGP LASR AEHR COHU ACLS ACMR VECO AEIS VICR VSH OLED'},
    {k: 'Hardware & networking', d: 'Computers, storage, switches, optics and electronic components', t: 'AAPL CSCO ANET DELL IBM HPE HPQ SMCI WDC STX SNDK NTAP P LOGI MSI UI FFIV CIEN LITE COHR FN GLW APH TEL KEYS FLEX JBL CDW ZBRA TDY TRMB NOK ERIC EXTR ATEN CALX BDC ARW AVT SNX INGM AAOI VIAV TTMI LFUS PLXS ITRI OSIS BELFB NOVT ONDS ARLO'},
    {k: 'Software', d: 'Operating systems, databases and business apps', t: 'MSFT ORCL PLTR SAP CRM NOW ADBE INTU SHOP APP SNOW DDOG MDB WDAY ADSK TEAM HUBS VEEV TWLO DOCU ZM DT FROG GTLB ESTC PATH MANH TYL PTC GWRE PCOR DBX BOX U FIG KVYO BILL PAYC BSY SSNC MSTR ROP FICO ZETA BB APPN BRZE NAVN CVLT PCTY YOU IOT CCC APPF TDC QTWO WK FRSH TTAN ACIW NCNO NICE MNDY WIX AVPT AMPL PD PEGA BSP OCTV RNG WAY DOCS HNGE FDS JKHY VERX ALRM DSGX GLBE ASAN SPSC BL CERT INTA AGYS FIVN OTEX PRCH VIA LIF BAND IDCC DLB ADEA'},
    {k: 'Cybersecurity', d: 'Network, cloud, endpoint and identity security', t: 'CRWD PANW FTNT ZS NET OKTA S CHKP RBRK NTSK SAIL GEN QLYS TENB RPD'},
    {k: 'Cloud & tech services', d: 'Cloud infrastructure, IT consulting and government tech', t: 'AMZN CRWV NBIS AKAM DOCN NTNX FSLY ACN INFY CTSH IT EPAM GDDY VRSN LDOS CACI SAIC PSN KD DXC DOX GLOB INOD CNXC EXLS GDS SHAZ CSQR'},
    {k: 'Internet & social media', d: 'Search, social networks and online advertising', t: 'GOOGL META RDDT PINS SNAP MTCH TTD BIDU MGNI LFTO GRND PPLI ZD CARG BZ JOYY'},
    {k: 'Media, streaming & games', d: 'Streaming, film and TV, news, live events and video games', t: 'NFLX DIS SPOT FOXA NWSA NYT OMC LYV TKO TTWO RBLX TME WMG SIRI NXST CNK SKYD FWONK AMC VSNT LION NTES BILI LLYVK SPHR MSGE'},
    {k: 'Telecom, cable & satellite', d: 'Phone carriers, cable broadband and satellite networks', t: 'T VZ TMUS CMCSA CHTR ECHO LUMN ASTS GSAT VSAT TIGO VOD BCE TU LBTYA RCI TDS SKM KT PL MDA ATEX HAWK'},
    {k: 'Solar', d: 'Solar panels, trackers and inverters; classed as technology, but they trade on power demand and rates', t: 'FSLR NXT ENPH SEDG SHLS'},
    {k: 'Quantum computing', d: 'Quantum computers and software; small and very volatile', t: 'IONQ RGTI QBTS QUBT INFQ QNT'},
  ]},
  food: {name: 'Agriculture & food', title: 'Agriculture & food theme', layers: [
    {k: 'Fertilizer & crop inputs', d: 'Nitrogen, potash, phosphate, seeds and crop protection', t: 'CF NTR MOS CTVA FMC ICL IPI AVD SMG VYLR'},
    {k: 'Farm machinery & irrigation', d: 'Tractors, equipment and water for farms', t: 'DE AGCO CNH LNN TITN VMI ALG'},
    {k: 'Grain traders & processors', d: 'Buy, store, ship and process crops; biofuels', t: 'ADM BG ANDE INGR DAR GPRE SEB'},
    {k: 'Protein & packaged food', d: 'Meat, eggs and packaged food makers', t: 'TSN PPC CALM VITL HRL CAG GIS KHC SJM POST LW BRBR MKC MDLZ HSY JBS SFD CPB FLO FRPT MZTI SMPL'},
    {k: 'Farmland, water & distribution', d: 'Farmland owners, water utilities and food distributors', t: 'FPI LAND AWK XYL WTRG CWT SYY USFD PFGC UNFI CHEF'},
  ]},
  rest: {name: 'Rest of market', title: 'Rest of market', auto: true, layers: []},   // filled by restLayers(): every liquid stock no list above holds
};
// Safety net: a liquid technology or communication stock ($20M+ a day) that no list above holds (a new listing, or one that
// was missed) joins the Technology layer that fits its industry, so it still reaches the page and the Decision workflow.
// Names Nasdaq wrongly files under technology get their real sector in the data job (GICS in pipeline/build_data.py), not an exception here.
const AUTO = [[/^Semiconductors/, 'Semiconductors'], [/Prepackaged Software/, 'Software'], [/Programming Data|Advertising/, 'Internet & social media'], [/EDP Services/, 'Cloud & tech services'],
  [/Cable|Radiotelephone|Telephone|Telecommunications$/i, 'Telecom, cable & satellite'], [/Broadcasting And Communications Equipment|Telecommunications Equipment|Computer|Electronic|Electronics/, 'Hardware & networking'],
  [/Broadcasting|Movies|Newspapers|Publishing|Amusement/, 'Media, streaming & games']];
let filledFor = null;
function fillGaps() {
  const S = B()?.S; if (!S || filledFor === S) return; filledFor = S;
  const held = new Set(Object.values(THEMES).flatMap(th => th.layers.flatMap(L => L.t.split(' '))));
  if (MKT.auto) {    // India: by industry, into any of the lists
    for (const s of S) { const a = held.has(s.t) || (s.dv ?? 0) < MKT.dvMin ? null : MKT.auto.find(x => x[0] === s.ind), L = a && THEMES[a[1]].layers.find(x => x.k === a[2]); if (L) L.t += ' ' + s.t; }
    return;
  }
  for (const s of S) {
    if (held.has(s.t) || DUP.has(s.t) || (s.dv ?? 0) < MKT.dvMin || !['Information Technology', 'Communication Services'].includes(s.sec)) continue;
    const k = AUTO.find(([re]) => re.test(s.ind ?? ''))?.[1] ?? (s.sec === 'Information Technology' ? 'Software' : 'Media, streaming & games'), L = THEMES.tech.layers.find(x => x.k === k);
    if (L) L.t += ' ' + s.t;
  }
}
// Rest of market: every stock trading $20M+ a day that is neither a liquid mega cap (same filter as that page) nor on a theme list, by sector.
// DUP: second share classes of companies already listed.
const DUP = window.BPDupClass = new Set(['GOOG', 'FOX', 'NWS', 'FWONA', 'LBTYK', 'BRK.A', 'HEI.A', 'UHAL.B', 'LLYVA']);
const SEC_D = MKT.secD ?? {'Health Care': 'Drug makers, biotech, medical devices and care providers', Industrials: 'Aerospace, machinery, transport, travel and business services', Financials: 'Banks, insurers, asset managers and payments',
  'Consumer Discretionary': 'Retail, cars, restaurants, housing and leisure', 'Consumer Staples': 'Drinks, household goods and grocers outside the food theme', Energy: 'Oil and gas producers, services and pipelines',
  Materials: 'Metals, mining, chemicals, packaging and building materials', 'Real Estate': 'Property owners, developers and education', Utilities: 'Power, gas and pipeline companies outside the AI list',
  Other: 'No sector in the data'};
let restFor = '', restS = null;
function restLayers() {
  const {S, D, store} = B() ?? {}; if (!S) return;
  const cap = +store.get('mega.cap', MKT.megaCap), dv = +store.get('mega.dv', D.mode === 'demo' ? MKT.megaDvDemo : MKT.megaDv), key = cap + '|' + dv;
  if (restS === S && restFor === key) return; restS = S; restFor = key;
  const held = new Set(Object.values(THEMES).filter(th => !th.auto).flatMap(th => th.layers.flatMap(L => L.t.split(' ')))), by = {};
  for (const s of S) if ((s.dv ?? 0) >= MKT.dvMin && !DUP.has(s.t) && !held.has(s.t) && !((s.cap ?? 0) >= cap && s.dv >= dv)) (by[SEC_D[s.sec] ? s.sec : 'Other'] ??= []).push(s.t);
  THEMES.rest.layers = Object.entries(by).map(([k, a]) => ({k, d: SEC_D[k], t: a.join(' ')}));
}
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

Object.defineProperty(window, 'BPThemeDefs', {get: () => { fillGaps(); restLayers(); return THEMES; }});
window.BPAI = () => { fillGaps(); restLayers(); for (const k of Object.keys(THEMES)) renderTheme(k); };
function renderTheme(key) {
  const q = id => document.getElementById(`${key}-${id}`);
  const box = q('body'); if (!box) return;
  const {S, esc, fmt, sgn, pctCls, tv, saveFile, store} = B();
  const th = THEMES[key];
  const view = store.get('theme.v', 'layers');
  q('view').innerHTML = [['layers', 'Layers'], ['rs', 'RS trend (12M → 1M)']].map(([k, l]) => `<button type="button" data-v="${k}" aria-pressed="${k === view}">${l}</button>`).join('');
  q('view').onclick = e => { const b = e.target.closest('button[data-v]'); if (b) { store.set('theme.v', b.dataset.v); window.BPAI(); } };
  const best = layerRows(th);
  const find = (q('find')?.value ?? '').trim().toUpperCase();
  q('find').oninput = () => { clearTimeout(window['__aiF' + key]); window['__aiF' + key] = setTimeout(() => renderTheme(key), 250); };
  const inTheme = find && best.some(r => r.a.some(z => z.s.t === find));
  const other = find && !inTheme ? Object.entries(THEMES).find(([k2, t2]) => k2 !== key && t2.layers.some(L => L.t.split(' ').includes(find))) : null;
  const fm = q('findmsg');
  fm.hidden = !find || inTheme;
  if (find && !inTheme) fm.innerHTML = other ? `${esc(find)} is in the <button type="button" class="linkbtn" id="${key}-go">${esc(other[1].name)}</button> theme page.` : `${esc(find)} isn't in the ${esc(th.name)} theme${B().S.some(s => s.t === find) ? '' : ' or in this dashboard\'s universe'}.`;
  const own = th.auto && !other && find && !inTheme ? S.find(s => s.t === find) : null;   // say why a stock in the data is not on the Rest of market page
  if (own) fm.innerHTML = DUP.has(find) ? `${esc(find)} is a second share class of a company already listed.` : (own.dv ?? 0) < MKT.dvMin ? `${esc(find)} trades under ${MKT.dvMinOne} a day.` : `${esc(find)} is on the <a href="#ideas">Liquid mega caps</a> page.`;
  if (other) q('go').onclick = () => { const f = document.getElementById(`${other[0]}-find`); if (f) f.value = find; renderTheme(other[0]); B().goTo?.(other[0]); };
  if (!best.length) { box.innerHTML = '<p class="empty">None of this watchlist is in the data file.</p>'; return; }
  const all = best.flatMap(r => r.a), tA50 = 100 * all.filter(z => z.s.a50).length / all.length, mkA50 = 100 * S.filter(s => s.a50).length / S.length;
  const chip = ({s, v}) => `<a${s.t === find ? ` id="${key}-hit"` : ''} class="chip${s.t === find ? ' find' : ''} ${v.lv === 'good' ? 'h6' : v.lv === 'short' ? 'sh sv' : v.lv === 'sw' ? 'sh' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs ?? '–'} · 1M ${sgn(s.r20)}% · ${esc(v.v)}: ${esc(v.why)}${s.e && s.ed != null && s.ed >= 0 ? ` · earnings ${esc(B().dShort(s.e))} (in ${s.ed} days)` : ''}${s.age < 63 ? ` · IPO, listed ${s.age} sessions ago` : ''}">${esc(s.t)}${s.age < 63 ? '<sup>IPO</sup>' : ''}<span class="r">${s.rs ?? '–'}</span>${s.ed != null && s.ed >= 0 && s.ed <= 14 ? '<span class="e"></span>' : ''}</a>`;
  const sortStocks = a => [...a].sort((p, q) => (q.s.rs ?? 100) - (p.s.rs ?? 100));   // new listings (no RS yet) first
  // long layers (Rest of market): setups first, then strongest RS; the first 30 show and a button opens the others
  const LONG = 30, chipRow = r => { if (!th.auto) return sortStocks(r.a).map(chip).join('');
    const a = sortStocks(r.a), rank = z => z.v.lv === 'good' ? 0 : z.v.lv === 'short' ? 1 : 2, L = a.sort((x, y) => rank(x) - rank(y)), i = L.findIndex(z => z.s.t === find); if (i >= LONG) L.unshift(...L.splice(i, 1));
    return L.slice(0, LONG).map(chip).join('') + (L.length > LONG ? `<span class="hu-xs" hidden>${L.slice(LONG).map(chip).join('')}</span><button type="button" class="hu-x" data-xm aria-expanded="false">+${L.length - LONG} more</button>` : ''); };
  const sc = v => `<span class="ai-sc"><i style="width:${v}%;background:${v >= 60 ? 'var(--up)' : v >= 40 ? 'var(--neu-d)' : 'var(--dn)'}"></i></span><b>${v}</b>`;
  const few = (a, n) => !th.auto || a.length <= n ? a.join(', ') : `${a.slice(0, n).join(', ')} and ${a.length - n} more`;
  const top = best[0], bot = best.at(-1);
  const heat = v => v == null ? '' : v >= 80 ? 'h-up2' : v >= 60 ? 'h-up1' : v <= 20 ? 'h-dn2' : v <= 40 ? 'h-dn1' : '';
  const th0 = th, rsTable = rows => {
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
      <div class="scroll ai-freeze"><table class="ai-rs" id="${key}-rs"><thead><tr>${th('t', 'Stock', false)}${th('L', 'Layer', false)}${th('m12', 'RS 12M')}${th('m6', 'RS 6M')}${th('m3', 'RS 3M')}${th('m1', 'RS 1M')}${th('d', '1M vs 12M')}${th('tr', 'Trend', false)}${th('rs', 'RS rating')}${th('p50', 'vs 50d')}${th('p200', 'vs 200d')}${th('d52', 'Off high')}${th('vd', 'Verdict today', false)}</tr></thead><tbody>` +
      (th0.auto && !store.get('theme.all', false) ? list.slice(0, 150) : list).map(x => `<tr><td><a href="${tv(x.s.t)}" target="_blank" rel="noopener"><b>${esc(x.s.t)}</b></a>${x.s.age < 63 ? '<sup class="note"> IPO</sup>' : ''}${x.s.ed != null && x.s.ed >= 0 && x.s.ed <= 14 ? ' <b style="color:var(--acc)" title="earnings within 2 weeks">●</b>' : ''} <small class="note">${esc((x.s.n ?? '').slice(0, 16))}</small></td><td><small>${esc(x.L)}</small></td>` +
        ['m12', 'm6', 'm3', 'm1'].map(m => `<td class="num"><span class="hc ${heat(x.p[m])}">${x.p[m] ?? '–'}</span></td>`).join('') +
        `<td class="num">${x.d == null ? '–' : `<b class="${x.d > 0 ? 'pos' : x.d < 0 ? 'neg' : ''}">${x.d > 0 ? '▲' : x.d < 0 ? '▼' : ''}${Math.abs(x.d)}</b>`}</td>` +
        `<td><span class="th-pill ${TREND[x.tr][0]}" title="${esc(TREND[x.tr][1])}">${x.tr}</span></td><td class="num"><span class="hc ${heat(x.s.rs)}" title="overall RS rating (weighted 12M, recent quarter counts most): the number the verdict uses">${x.s.rs ?? '–'}</span></td>` +
        `<td class="num">${ma(x.s.p50, x.s.a50, null)}</td><td class="num">${ma(x.s.p200, x.s.a200, x.s.u200)}</td>` +
        `<td class="num">${x.s.d52 == null ? '–' : `<span class="${x.s.d52 <= 5 ? 'pos' : x.s.d52 >= 30 ? 'neg' : ''}">−${fmt(x.s.d52, 0)}%</span>`}</td>` +
        `<td><span class="vt ${x.v.lv}" title="${esc(x.v.why ?? '')}">${esc(x.v.v)}</span><br><small class="note ai-why">${esc(x.v.why ?? '')}</small></td></tr>`).join('') +
      '</tbody></table></div>' + (th0.auto && list.length > 150 ? `<p><button type="button" class="btn sm" data-rall>${store.get('theme.all', false) ? 'Show the first 150' : `Show all ${list.length}`}</button></p>` : '') + '<p class="note">RS by period = the stock\'s 12, 6, 3 and 1-month return ranked against all ' + MKT.stocksName + ' (1 to 99). Reading left to right shows the path: rising numbers = improving, falling = slipping. <b>Improving</b>: 1M at least 15 above 12M and not fading this month (1M within 5 of 3M or higher). <b>Slipping</b>: the mirror. <b>Steady strong / weak</b>: 70+ / 30 or lower in every period. <b>RS rating</b>: the overall score the verdict uses, so a stock can have a top 1M RS but a weak rating. <b>vs 50d / 200d</b>: price above (+) or below (−) each average; ↗/↘ = 200-day rising or falling. <b>Off high</b>: % below the 52-week high. <b>Turnaround watch</b>: weak long term but strong this month and above its 50-day, so neither a short nor a buy until it clears the 200-day. Click a column to sort.</p>';
  };
  // ---- decision box: theme call, where to hunt, what to buy, watch, avoid
  const P = rsPeriods(), hot = best.filter(r => ['Leading', 'Improving'].includes(r.q[0]));
  const call = tA50 >= mkA50 + 5 && hot.length && ['Leading', 'Improving'].includes(top.q[0]) ? ['Buy the theme', 'good']
    : tA50 <= mkA50 - 5 && !hot.length ? ['Stay away', 'bad']
    : ['Be selective', 'neu'];
  const buys = all.filter(z => z.v.lv === 'good').sort((p, q2) => (q2.s.rs ?? 0) - (p.s.rs ?? 0)).slice(0, 3);
  const near = buys.length ? [] : all.filter(z => z.v.lv === 'neu' && (z.s.rs ?? 0) >= 70).sort((p, q2) => (q2.s.rs ?? 0) - (p.s.rs ?? 0)).slice(0, 3);
  const lay = new Map(best.flatMap(r => r.a.map(z => [z.s.t, r.k])));
  const watch = all.filter(z => z.v.lv !== 'good' && !near.includes(z)).map(z => { const p = P.get(z.s.t) ?? {}; return {...z, p, d: p.m1 != null && p.m12 != null ? p.m1 - p.m12 : -99, tr: rsTrend(p)}; })
    .filter(z => z.v.v === 'Turnaround watch' || (z.tr === 'Improving' && (z.p.m1 ?? 0) >= 70 && z.s.a50)).sort((p, q2) => q2.d - p.d).slice(0, 4);
  const avoid = all.filter(z => z.v.lv === 'short' || z.v.lv === 'sw').sort((p, q2) => (p.v.lv === 'short' ? 0 : 1) - (q2.v.lv === 'short' ? 0 : 1) || (p.s.rs ?? 0) - (q2.s.rs ?? 0)).slice(0, 4);
  const earn = all.filter(z => z.s.ed != null && z.s.ed >= 0 && z.s.ed <= 7).sort((p, q2) => p.s.ed - q2.s.ed);
  const tk = z => `<a href="${tv(z.s.t)}" target="_blank" rel="noopener"><b>${esc(z.s.t)}</b></a> <small class="note">${esc(lay.get(z.s.t) ?? '')}</small>`;
  const li = (z, extra) => `<li>${tk(z)}<span class="ai-dx">${extra}</span></li>`;
  const $f = v => MKT.cur + fmt(v, 2);
  const buyList = buys.length ? buys.map(z => li(z, `RS ${z.s.rs} · buy above <b>${$f(z.v.plan.entry)}</b>, stop ${$f(z.v.plan.stop)} (${fmt(z.v.plan.risk, 1)}%)`)).join('')
    : near.length ? near.map(z => li(z, `RS ${z.s.rs} · needs: ${esc(z.v.why)}`)).join('') : '<li class="note">No strong name is close to a setup.</li>';
  const decision = `<div class="ai-dec">
      <div class="mm-card ai-l good"><span class="mm-k">${buys.length ? `Top ${buys.length} to buy now` : 'No buy setup yet: closest'}</span><ul>${buyList}</ul></div>
      <div class="mm-card ai-l"><span class="mm-k">Watch next <small>(RS improving fast)</small></span><ul>${watch.length ? watch.map(z => li(z, `1M RS ${z.p.m1 ?? '–'} vs 12M ${z.p.m12 ?? '–'} · ${esc(z.v.v)}`)).join('') : '<li class="note">No name is turning up sharply.</li>'}</ul></div>
      <div class="mm-card ai-l bad"><span class="mm-k">Avoid / short</span><ul>${avoid.length ? avoid.map(z => li(z, `RS ${z.s.rs ?? '–'} · <span class="vt ${z.v.lv}">${esc(z.v.v)}</span>`)).join('') : '<li class="note">No weak name with a short signal.</li>'}</ul></div>
    </div>
    ${earn.length ? `<p class="ai-earn"><b style="color:var(--acc)">●</b> <b>Earnings this week:</b> ${few(earn.map(z => `${esc(z.s.t)} (${esc(B().dShort?.(z.s.e) ?? '')})`), 20)}. Don't open a new position right before the report.</p>` : ''}`;
  box.innerHTML = `${decision}<div id="${key}-main"><div class="scroll"><table class="ai-t"><thead><tr><th style="cursor:default">Layer</th><th style="cursor:default">Strength</th><th style="cursor:default">Rotation</th><th class="num" style="cursor:default">Median RS</th><th class="num" style="cursor:default">Above 50d</th><th class="num" style="cursor:default">1M vs mkt</th><th class="num" style="cursor:default">3M vs mkt</th></tr></thead><tbody>` +
    best.map(r => `<tr><td><b>${esc(r.k)}</b> <small class="note">${r.n}</small><br><small class="note">${esc(r.d)}${r.buy ? ` · <span class="pos">${r.buy} buy setup${r.buy > 1 ? 's' : ''}</span>` : ''}${r.sh ? ` · <span class="neg">${r.sh} short setup${r.sh > 1 ? 's' : ''}</span>` : ''}${r.earn.length ? ` · <span style="color:var(--acc)">earnings soon: ${few(r.earn.map(esc), 8)}</span>` : ''}</small></td>` +
      `<td>${sc(r.score)}</td><td><span class="mm-q ${r.q[1]}">${r.q[0]}</span></td><td class="num">${fmt(r.rs, 0)}</td><td class="num">${fmt(r.a50, 0)}%</td>` +
      `<td class="num"><span class="${pctCls(r.y)}">${sgn(r.y)}</span></td><td class="num"><span class="${pctCls(r.x)}">${sgn(r.x)}</span></td></tr>` +
      `<tr class="ai-chips"><td colspan="7"><div class="chips">${chipRow(r)}</div></td></tr>`).join('') + '</tbody></table></div><p class="note">Strength (0–100): how the layer ranks against the other layers on median RS, share above the 50-day, and 1M and 3M return vs the market. Chips: strongest RS first. Green = buy setup, purple = short setup, pink = short watch, grey = no setup. <b style="color:var(--acc)">●</b> = earnings within 2 weeks. IPO = listed under 3 months; RS needs about 3 months of history, so new listings show –.</p></div>';
  if (view === 'rs') {
    q('main').innerHTML = rsTable(best);
    q('rs').onclick = e => { const h = e.target.closest('th[data-rk]'); if (!h) return; store.set('theme.rsk', h.dataset.rk); window.BPAI(); };
  }
  const ra = box.querySelector('[data-rall]'); if (ra) ra.onclick = () => { store.set('theme.all', !store.get('theme.all', false)); renderTheme(key); };
  if (inTheme && view !== 'rs') q('hit')?.scrollIntoView({block: 'center', behavior: 'smooth'});
  box.querySelectorAll('[data-xm]').forEach(b => b.onclick = () => { const x = b.previousElementSibling, open = x.hidden; x.hidden = !open; b.setAttribute('aria-expanded', open); b.textContent = open ? 'Show fewer' : `+${x.children.length} more`; });
  const lead = best.filter(r => r.q[0] === 'Leading' || r.q[0] === 'Improving');
  q('title').textContent = lead.length ? `${th.title}: money favours ${lead.slice(0, 2).map(r => r.k.toLowerCase()).join(' and ')}` : `${th.title}: ${top.k} is the strongest layer, but every layer trails the market`;
  (window.BPThemeSum ??= {})[key] = {name: th.name, tA50, mkA50, tBest: top.k, tWorst: bot.k, call: call[0], lv: call[1], layers: best.map(r => ({k: r.k, score: r.score}))};
  const fname = th.title;
  const tvTxt = () => best.map(r => `###${r.k.replace(/&/g, 'and').replace(/,/g, ' ')},${sortStocks(r.a).map(z => z.s.t).join(',')}`).join(',');
  q('tv').onclick = e => saveFile(tvTxt(), fname, 'txt', e.currentTarget);
  q('csv').onclick = e => saveFile('Layer,Ticker,Name,RS,1M %,Above 50-day,Verdict\n' + best.flatMap(r => sortStocks(r.a).map(({s, v}) => [`"${r.k}"`, s.t, `"${(s.n ?? '').replace(/"/g, '')}"`, s.rs ?? '', s.r20 ?? '', s.a50 ? 'yes' : 'no', v.v].join(','))).join('\n'), fname, 'csv', e.currentTarget);
}
}

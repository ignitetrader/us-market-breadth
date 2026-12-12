{
/* AI theme: a hand-picked watchlist of AI-linked US stocks, split into the layers of the AI build-out,
   whatever their Nasdaq industry group. Each layer: strength vs the market, breadth, setups, and its stocks. */
const B = () => window.BP;
// tickers listed here are also forced into the data job's universe (pipeline/build_data.py reads this file)
const $ = s => document.querySelector(s);
const LAYERS = [
  {k: 'Chips', d: 'GPUs, memory, chip design and the tools that make chips', t: 'NVDA AVGO AMD TSM MU ARM QCOM MRVL INTC ASML AMAT LRCX KLAC ADI MPWR ALAB CRDO SNPS CDNS TXN NXPI ON MCHP LSCC RMBS SITM AMKR TER ONTO ENTG MKSI NVMI CAMT FORM GFS SWKS QRVO MTSI SMTC POWI'},
  {k: 'Networking & hardware', d: 'Data-centre switches, optics, servers, memory and storage', t: 'ANET CSCO CIEN COHR LITE FN AAOI VIAV APH TEL GLW KEYS SMCI DELL HPE IBM PSTG NTAP WDC STX SNDK CLS JBL FLEX SANM NOK'},
  {k: 'Power & data centres', d: 'Electricity, cooling, grid build-out and data-centre landlords', t: 'VRT ETN GEV HUBB NVT POWL MOD TT BE CEG VST NRG TLN NEE AEP OKLO SMR CCJ LEU PWR MTZ FIX EME EQIX DLR IRM IREN CORZ APLD CIFR WULF HUT'},
  {k: 'AI labs & platforms', d: 'AI model makers, hyperscalers and AI clouds that buy the hardware', t: 'ANT MSFT GOOGL AMZN META ORCL AAPL NBIS CRWV AKAM DOCN'},
  {k: 'AI software', d: 'Software selling AI to businesses: data, security, apps', t: 'PLTR NOW CRM SNOW DDOG MDB CRWD PANW ZS NET NTSK FTNT OKTA S ADBE INTU WDAY ADSK TEAM HUBS SHOP ESTC GTLB PATH AI SOUN BBAI TEM APP RDDT DUOL'},
  {k: 'Robotics & devices', d: 'Robots, self-driving and automation that put AI into machines', t: 'TSLA ISRG SYM ROK ZBRA CGNX SERV RR'},
];
const med = a => { const b = a.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };

window.BPAI = () => {
  const box = $('#ai-body'); if (!box) return;
  const {S, esc, fmt, sgn, pctCls, tv, saveFile, sig} = B(), byT = new Map(S.map(s => [s.t, s])), G = sig();
  const mk20 = med(S.map(s => s.r20)), mk63 = med(S.map(s => s.r63));
  const rows = LAYERS.map(L => {
    const a = L.t.split(' ').map(t => byT.get(t)).filter(Boolean).map(s => ({s, v: window.BPVerdict(s)}));
    const st = a.map(x => x.s);
    const r20 = med(st.map(s => s.r20)), r63 = med(st.map(s => s.r63));
    const x = (r63 ?? 0) - (mk63 ?? 0), y = (r20 ?? 0) - (mk20 ?? 0);
    const q = x >= 0 ? (y >= 0 ? ['Leading', 'q-lead'] : ['Weakening', 'q-weak']) : (y >= 0 ? ['Improving', 'q-imp'] : ['Lagging', 'q-lag']);
    return {...L, a, n: a.length, r20, r63, x, y, q, a50: a.length ? 100 * st.filter(s => s.a50).length / a.length : null,
      rs: med(st.map(s => s.rs)), buy: a.filter(z => z.v.lv === 'good').length, sh: a.filter(z => z.v.lv === 'short').length, sw: a.filter(z => z.v.lv === 'sw').length, earn: st.filter(s => s.ed != null && s.ed >= 0 && s.ed <= 14).sort((p, q) => p.ed - q.ed).map(s => s.t)};
  }).filter(r => r.n);
  if (!rows.length) { box.innerHTML = '<p class="empty">None of the AI watchlist is in this data file.</p>'; return; }
  const all = rows.flatMap(r => r.a), aiA50 = 100 * all.filter(z => z.s.a50).length / all.length, mkA50 = 100 * S.filter(s => s.a50).length / S.length;
  const best = [...rows].sort((a, b) => (b.y + b.x / 2) - (a.y + a.x / 2));
  const chip = ({s, v}) => `<a class="chip ${v.lv === 'good' ? 'h6' : v.lv === 'short' ? 'sh sv' : v.lv === 'sw' ? 'sh' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs ?? '–'} · 1M ${sgn(s.r20)}% · ${esc(v.v)}: ${esc(v.why)}${s.e && s.ed != null && s.ed >= 0 ? ` · earnings ${esc(B().dShort(s.e))} (in ${s.ed} days)` : ''}${s.age < 63 ? ` · IPO, listed ${s.age} sessions ago` : ''}">${esc(s.t)}${s.age < 63 ? '<sup>IPO</sup>' : ''}<span class="r">${s.rs ?? '–'}</span>${s.ed != null && s.ed >= 0 && s.ed <= 14 ? '<span class="e"></span>' : ''}</a>`;
  const sortStocks = a => [...a].sort((p, q) => (q.s.rs ?? 100) - (p.s.rs ?? 100));   // new listings (no RS yet) first
  const side = G?.side ?? 'both';
  box.innerHTML = `<div class="ai-sum">
      <div class="mm-card ${aiA50 >= mkA50 + 5 ? 'good' : aiA50 <= mkA50 - 5 ? 'bad' : 'neu'}"><span class="mm-k">AI stocks above the 50-day</span><b>${fmt(aiA50, 0)}%</b><p>vs ${fmt(mkA50, 0)}% of all stocks: AI is ${aiA50 >= mkA50 + 5 ? 'stronger than' : aiA50 <= mkA50 - 5 ? 'weaker than' : 'in line with'} the market.</p></div>
      <div class="mm-card ${['Leading', 'Improving'].includes(best[0].q[0]) ? 'good' : 'neu'}"><span class="mm-k">Strongest layer</span><b>${esc(best[0].k)}</b><p>1M <span class="${pctCls(best[0].y)}">${sgn(best[0].y)} pts</span> vs the market · ${best[0].q[0].toLowerCase()}</p></div>
      <div class="mm-card bad"><span class="mm-k">Weakest layer</span><b>${esc(best.at(-1).k)}</b><p>1M <span class="${pctCls(best.at(-1).y)}">${sgn(best.at(-1).y)} pts</span> vs the market · ${best.at(-1).q[0].toLowerCase()}</p></div>
    </div>
    <div class="scroll"><table class="ai-t"><thead><tr><th style="cursor:default">Layer</th><th style="cursor:default">Rotation</th><th class="num" style="cursor:default">1M vs market</th><th class="num" style="cursor:default">3M vs market</th><th class="num" style="cursor:default">Above 50-day</th><th class="num" style="cursor:default">Median RS</th></tr></thead><tbody>` +
    best.map(r => `<tr><td><b>${esc(r.k)}</b><br><small class="note">${esc(r.d)}${r.buy ? ` · <span class="pos">${r.buy} buy setup${r.buy > 1 ? 's' : ''}</span>` : ''}${r.sh ? ` · <span class="neg">${r.sh} short setup${r.sh > 1 ? 's' : ''}</span>` : ''}${r.earn.length ? ` · <span style="color:var(--acc)">earnings soon: ${r.earn.map(esc).join(', ')}</span>` : ''}</small></td><td><span class="mm-q ${r.q[1]}">${r.q[0]}</span></td>` +
      `<td class="num"><span class="${pctCls(r.y)}">${sgn(r.y)}</span></td><td class="num"><span class="${pctCls(r.x)}">${sgn(r.x)}</span></td>` +
      `<td class="num">${fmt(r.a50, 0)}%</td><td class="num">${fmt(r.rs, 0)}</td></tr>` +
      `<tr class="ai-chips"><td colspan="6"><div class="chips">${sortStocks(r.a).map(chip).join('')}</div></td></tr>`).join('') + '</tbody></table></div><p class="note">Chips: strongest RS first. Green = buy setup, purple = short setup, pink = short watch, grey = no setup. <b style="color:var(--acc)">●</b> = earnings within 2 weeks. IPO = listed under 3 months; RS needs about 3 months of history, so new listings show –.</p>';
  const lead = best.filter(r => r.q[0] === 'Leading' || r.q[0] === 'Improving');
  $('#ai-title').textContent = lead.length ? `AI theme: money favours ${lead.slice(0, 2).map(r => r.k.toLowerCase()).join(' and ')}` : `AI theme: every layer is trailing the market`;
  window.BPAISum = {aiA50, mkA50, best: best[0].k, worst: best.at(-1).k, lead: lead.map(r => r.k), side};
  const tvTxt = () => best.map(r => `###${r.k.replace(/&/g, 'and')},${sortStocks(r.a).map(z => z.s.t).join(',')}`).join(',');
  $('#ai-tv').onclick = e => saveFile(tvTxt(), 'AI theme', 'txt', e.currentTarget);
  $('#ai-csv').onclick = e => saveFile('Layer,Ticker,Name,RS,1M %,Above 50-day,Verdict\n' + best.flatMap(r => sortStocks(r.a).map(({s, v}) => [r.k, s.t, `"${(s.n ?? '').replace(/"/g, '')}"`, s.rs ?? '', s.r20 ?? '', s.a50 ? 'yes' : 'no', v.v].join(','))).join('\n'), 'AI theme', 'csv', e.currentTarget);
};
}

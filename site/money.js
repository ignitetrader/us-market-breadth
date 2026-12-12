{
/* "Where the money is": one decision flow.
   1. Money map: risk-on or risk-off, where money is flowing in and out, and where to hunt longs and shorts.
   2. Sector rotation table: each sector placed in a quadrant (Leading, Improving, Weakening, Lagging).
   3. Industry groups board: the 7 strongest groups (long side) next to the 7 weakest (short side), with their best names. */
const B = () => window.BP;
const $ = s => document.querySelector(s);
const OFF = ['Information Technology', 'Consumer Discretionary', 'Communication Services', 'Industrials', 'Financials', 'Materials', 'Energy'];
const DEF = ['Utilities', 'Consumer Staples', 'Health Care', 'Real Estate'];
const QUAD = {
  Leading: {c: 'var(--up)', cls: 'q-lead', act: 'Longs', why: 'beating the market and still accelerating'},
  Improving: {c: '#4f7cf7', cls: 'q-imp', act: 'Early longs', why: 'lagged over 3 months but turning up this month'},
  Weakening: {c: '#d4a514', cls: 'q-weak', act: 'Take profits', why: 'still ahead over 3 months but losing steam'},
  Lagging: {c: 'var(--dn)', cls: 'q-lag', act: 'Shorts', why: 'behind the market and still falling back'},
};
const med = a => { const b = a.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };

function sectorRows() {
  const {S} = B(), mk20 = med(S.map(s => s.r20)), mk63 = med(S.map(s => s.r63)), g = {};
  const SEC = {Technology: 'Information Technology', Finance: 'Financials', 'Basic Materials': 'Materials', Telecommunications: 'Communication Services'};
  for (const s of S) { const k = SEC[s.sec] ?? s.sec; if (k && !['Miscellaneous', 'Other'].includes(k)) (g[k] ??= []).push(s); }
  return Object.entries(g).map(([k, a]) => {
    const r20 = med(a.map(s => s.r20)), r63 = med(a.map(s => s.r63));
    const x = (r63 ?? 0) - (mk63 ?? 0), y = (r20 ?? 0) - (mk20 ?? 0);
    const q = x >= 0 ? (y >= 0 ? 'Leading' : 'Weakening') : (y >= 0 ? 'Improving' : 'Lagging');
    return {k, a, n: a.length, a50: 100 * a.filter(s => s.a50).length / a.length, r20, r63, x, y, q, score: x + 2 * y,
      s2: 100 * a.filter(s => s.stg === 2).length / Math.max(1, a.filter(s => s.stg).length), s4: 100 * a.filter(s => s.stg === 4).length / Math.max(1, a.filter(s => s.stg).length)};
  }).sort((p, q) => ['Leading', 'Improving', 'Weakening', 'Lagging'].indexOf(p.q) - ['Leading', 'Improving', 'Weakening', 'Lagging'].indexOf(q.q) || q.score - p.score);
}

function groupRows() {
  const {D, S} = B(), G = (D.rotation?.groups ?? []).filter(g => g.n >= 4), byI = {};
  for (const s of S) if (s.ind) (byI[s.ind] ??= []).push(s);
  const st = g => { const a = byI[g.g] ?? []; return {...g, a, a50: a.length ? 100 * a.filter(s => s.a50).length / a.length : null, r20: med(a.map(s => s.r20))}; };
  return {long: G.slice(0, 7).map(st), short: G.slice(-7).reverse().map(st), total: (D.rotation?.groups ?? []).length};
}

window.BPMoney = () => {
  const {esc, fmt, sgn, pctCls, tv, saveFile, sig} = B(); if (!$('#mm-map')) return;
  const secs = sectorRows(), grp = groupRows(), G = sig();
  // ---- 1. money map
  const off = secs.filter(r => OFF.includes(r.k)), def = secs.filter(r => DEF.includes(r.k));
  const avg = a => a.length ? a.reduce((t, r) => t + r.y, 0) / a.length : 0, gap = avg(off) - avg(def);
  const risk = gap > 1 ? ['Risk-on', 'good', 'Growth and cyclical sectors are beating defensive ones this month: investors are taking risk.']
    : gap < -1 ? ['Risk-off', 'bad', 'Defensive sectors (utilities, staples, health care, real estate) are beating growth this month: money is hiding.']
    : ['Mixed', 'neu', 'Growth and defensive sectors are moving about the same: no clear risk appetite.'];
  const inn = [...secs].sort((a, b) => b.y - a.y).slice(0, 3), out = [...secs].sort((a, b) => a.y - b.y).slice(0, 3);
  const chipS = r => `<span class="mm-chip"><i style="background:${QUAD[r.q].c}"></i>${esc(r.k)} <small class="${pctCls(r.y)}">${sgn(r.y)} pts</small></span>`;
  const side = G?.side ?? 'both';
  $('#mm-map').innerHTML = `
    <div class="mm-card ${risk[1]}"><span class="mm-k">Risk appetite</span><b>${risk[0]}</b><p>${risk[2]}</p></div>
    <div class="mm-card"><span class="mm-k">Money flowing in <small>(1-month vs the average stock)</small></span><div class="mm-chips">${inn.map(chipS).join('')}</div></div>
    <div class="mm-card"><span class="mm-k">Money flowing out</span><div class="mm-chips">${out.map(chipS).join('')}</div></div>
    <div class="mm-act">
      <div class="mm-side ${side === 'short' ? 'dim' : ''}"><span class="vt good">Long ideas</span> hunt in <b>${grp.long.slice(0, 3).map(g => esc(g.g)).join(', ') || '–'}</b> <small>(strongest groups)</small></div>
      <div class="mm-side ${side === 'long' ? 'dim' : ''}"><span class="vt short">Short ideas</span> hunt in <b>${grp.short.slice(0, 3).map(g => esc(g.g)).join(', ') || '–'}</b> <small>(weakest groups)</small></div>
      <small class="note">Market bias today: <b>${esc(G?.env?.[0] ?? '–')}</b>${side === 'long' ? ': favour the long list' : side === 'short' ? ': favour the short list' : ': both lists at half size'}.</small>
    </div>`;
  // ---- 1b. best names in the sectors money is flowing into (longs) and out of (shorts)
  const nb = $('#mm-names');
  if (nb) {
    const ord = {good: 0, short: 0, sw: 1, neu: 2, bad: 3};
    const best = (r, sh) => r.a.filter(s => s.rs != null && (s.dv ?? 0) >= 20 && (sh ? !s.a50 && s.rs <= 30 : s.a50 && s.rs >= 70)).map(s => ({s, v: window.BPVerdict(s)}))
      .filter(z => sh ? ['short', 'sw'].includes(z.v.lv) : z.v.lv !== 'bad')
      .map(z => ({...z, R: sh ? null : window.BPReady(z.s)}))
      .sort((a, b) => (ord[a.v.lv] ?? 2) - (ord[b.v.lv] ?? 2) || (sh ? a.s.rs - b.s.rs : (b.R.score - a.R.score) || b.s.rs - a.s.rs));
    const nChip = ({s, v, R}) => `<a class="chip ${v.lv === 'good' ? 'h6' : v.lv === 'short' ? 'sh sv' : v.lv === 'sw' ? 'sh' : ''}${R?.ext ? ' ext' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · ${esc(s.ind ?? '')} · RS ${s.rs} · 1M ${sgn(s.r20)}% · ${esc(v.v)}: ${esc(v.why)}${R ? ` · ${esc(R.tag)} (readiness ${R.score})` : ''}">${esc(s.t)}<span class="r">${s.rs}</span></a>`;
    const card = (r, sh, i) => { const all = best(r, sh), p = all.slice(0, 8), ns = all.filter(z => z.v.lv === (sh ? 'short' : 'good')).length;
      return `<li><div class="lsg-top"><span class="rk">${i + 1}</span><b>${esc(r.k)}</b><small class="${pctCls(r.y)}">${sgn(r.y)} pts</small><span class="lsg-m">${r.n} stocks · ${fmt(r.a50, 0)}% above 50-day · ${all.length} ${sh ? 'weak names (RS 30 or lower, below the 50-day)' : 'strong names (RS 70+, above the 50-day)'}${ns ? ` · <b class="${sh ? 'neg' : 'pos'}">${ns} ${sh ? 'short' : 'buy'} setup${ns > 1 ? 's' : ''}</b>` : ''}</span></div>` +
        `<div class="chips">${p.length ? p.map(nChip).join('') : `<span class="note">No ${sh ? 'weak' : 'strong'} liquid name right now.</span>`}</div></li>`; };
    nb.innerHTML = `<div class="ls">
        <div><div class="ls-h good"><b>Flowing in: best longs</b><span>3 sectors gaining money</span><button class="btn" id="mm-tv-in" type="button">TradingView list ⬇</button></div><ol class="lsg">${inn.map((r, i) => card(r, false, i)).join('')}</ol></div>
        <div><div class="ls-h bad"><b>Flowing out: best shorts</b><span>3 sectors losing money</span><button class="btn" id="mm-tv-out" type="button">TradingView list ⬇</button></div><ol class="lsg">${out.map((r, i) => card(r, true, i)).join('')}</ol></div>
      </div><p class="note" style="margin:6px 0 14px">Liquid names only ($20M+ traded a day). Up to 8 per sector: buy setups (dark green) and short setups (purple) first, then longs by entry readiness and shorts by RS. A dashed red outline = extended, wait for a pullback. Hover a chip for its group and verdict.</p>`;
    const tvTxt = (list, sh) => list.map(r => { const p = best(r, sh).slice(0, 8); return p.length ? `###${r.k} ${sh ? 'shorts' : 'longs'},${p.map(z => z.s.t).join(',')}` : ''; }).filter(Boolean).join(',');
    $('#mm-tv-in').onclick = e => saveFile(tvTxt(inn, false), 'Money flowing in', 'txt', e.currentTarget);
    $('#mm-tv-out').onclick = e => saveFile(tvTxt(out, true), 'Money flowing out', 'txt', e.currentTarget);
  }
  window.BPMoneySum = {risk: risk[0], lv: risk[1], lead: secs.filter(r => r.q === 'Leading').map(r => r.k), imp: secs.filter(r => r.q === 'Improving').map(r => r.k), lag: secs.filter(r => r.q === 'Lagging').map(r => r.k)};
  $('#sec-title').textContent = `${risk[0]}: money is moving into ${inn.slice(0, 2).map(r => r.k).join(' and ')}, out of ${out.slice(0, 2).map(r => r.k).join(' and ')}`;

  // ---- 2. sector rotation table
  const bar = v => `<span class="mm-bar"><i style="width:${v}%;background:${v >= 60 ? 'var(--up)' : v >= 40 ? 'var(--mid, var(--neu-d))' : 'var(--dn)'}"></i></span>${fmt(v, 0)}%`;
  $('#sec-tbl').innerHTML = `<table class="mm-sec"><thead><tr><th style="cursor:default">Sector</th><th style="cursor:default">Rotation</th><th class="num" style="cursor:default">Above 50-day</th><th class="num" style="cursor:default">Stage 2 / 4</th><th class="num" style="cursor:default">1M vs market</th><th class="num" style="cursor:default">3M vs market</th><th style="cursor:default">Use for</th></tr></thead><tbody>` +
    secs.map(r => `<tr><td><b>${esc(r.k)}</b> <small class="note">${r.n}</small></td><td><span class="mm-q ${QUAD[r.q].cls}" title="${esc(QUAD[r.q].why)}">${r.q}</span></td><td class="num">${bar(r.a50)}</td>` +
      `<td class="num"><span style="color:#4f7cf7">${fmt(r.s2, 0)}%</span> / <span style="color:#e23a93">${fmt(r.s4, 0)}%</span></td><td class="num"><span class="${pctCls(r.y)}">${sgn(r.y)} pts</span></td><td class="num"><span class="${pctCls(r.x)}">${sgn(r.x)} pts</span></td><td><small>${QUAD[r.q].act}</small></td></tr>`).join('') + '</tbody></table>';

  // ---- 3. long / short group board
  const sChip = (s, short) => { const X = short ? {cls: '', txt: ''} : window.BPChipX(s); return `<a class="chip ${short ? 'sh' : (s.rs >= 80 ? 'h6' : 'h3')}${X.cls}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs ?? '–'} · ${esc(window.BPVerdict?.(s)?.v ?? '')}${esc(X.txt)}">${esc(s.t)}<span class="r">${s.rs ?? '–'}</span></a>`; };
  // longs: the most entry-ready strong names first (readiness, then RS); shorts: lowest RS
  const pick = (g, short) => g.a.filter(s => s.rs != null && (short ? !s.a50 : s.a50)).sort((a, b) => short ? a.rs - b.rs : (window.BPReady(b).score - window.BPReady(a).score) || b.rs - a.rs).slice(0, 5);
  const mv = g => g.prev == null ? '<small class="note">new</small>' : g.prev === g.rank ? '<small class="note">=</small>' : `<small class="${g.prev > g.rank ? 'pos' : 'neg'}">${g.prev > g.rank ? '▲' : '▼'} ${Math.abs(g.prev - g.rank)}</small>`;
  const card = (g, short) => { const p = pick(g, short);
    return `<li><div class="lsg-top"><span class="rk">${g.rank}</span><b>${esc(g.g)}</b>${mv(g)}<span class="lsg-m">${g.n} stocks · ${fmt(g.a50, 0)}% above 50-day · 1M <span class="${pctCls(g.r20)}">${sgn(g.r20)}%</span>${!short && g.weeks > 1 ? ` · ${g.weeks} wks on top` : ''}</span><span class="lsg-sc" title="Group score (0–100)"><i style="width:${g.score}%;background:${short ? 'var(--dn)' : 'var(--up)'}"></i></span></div>` +
      `<div class="chips">${p.length ? p.map(s => sChip(s, short)).join('') : `<span class="note">No stock ${short ? 'below' : 'above'} its 50-day.</span>`}</div></li>`; };
  $('#ls-long').innerHTML = grp.long.map(g => card(g, false)).join('') || '<li class="empty">No group data.</li>';
  $('#ls-short').innerHTML = grp.short.map(g => card(g, true)).join('') || '<li class="empty">No group data.</li>';
  $('#ls-title').textContent = grp.long.length ? `Long ${grp.long[0].g}, short ${grp.short[0]?.g ?? '–'}: the strongest and weakest of ${grp.total} groups` : 'Strongest and weakest groups';
  const tvTxt = (list, short) => list.map(g => { const p = pick(g, short); return p.length ? `###${g.g.replace(/,/g, ' ')},${p.map(s => s.t).join(',')}` : ''; }).filter(Boolean).join(',');
  $('#ls-tv-long').onclick = e => saveFile(tvTxt(grp.long, false), 'Long groups', 'txt', e.currentTarget);
  $('#ls-tv-short').onclick = e => saveFile(tvTxt(grp.short, true), 'Short groups', 'txt', e.currentTarget);
};
}

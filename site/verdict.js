{
/* The Verdict page: bias gauge, the nine checks as tiles, what changed today, and the heavyweights map.
   The rules live in app.js (signals) and ideas.js (BPVerdict); this file only draws them.
   Every tile keeps its full sentence one tap away. */
const B = () => window.BP;
const $ = s => document.querySelector(s);
const LV = {good: 'good', warn: 'neu', neu: 'neu', bad: 'bad'};
const GLYPH = {good: '▲', neu: '●', bad: '▼'}, WORD = {good: 'bullish', neu: 'mixed', bad: 'bearish'};
const pick1 = (box, btn) => box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === btn));

/* ---------- bias gauge: pts runs 0 (every check bearish) to 2 (every check bullish) ---------- */
const gauge = pts => {
  const P = (v, r) => { const a = Math.PI * (1 - v / 2); return `${(100 + r * Math.cos(a)).toFixed(1)},${(96 - r * Math.sin(a)).toFixed(1)}`; };
  // same cut-offs as BIAS in app.js
  const seg = [[0, 0.5, 'var(--dn)', 1], [0.5, 0.9, 'var(--dn)', 0.5], [0.9, 1.2, 'var(--neu)', 0.7], [1.2, 1.5, 'var(--up)', 0.5], [1.5, 2, 'var(--up)', 1]];
  return `<svg viewBox="0 0 200 116" role="img" aria-label="Market bias gauge, ${Math.round(pts * 50)} out of 100, where 0 is fully bearish and 100 fully bullish">` +
    seg.map(([a, b, c, o]) => `<path d="M${P(a + (a ? 0.012 : 0), 82)}A82,82 0 0 1 ${P(b - (b < 2 ? 0.012 : 0), 82)}" fill="none" stroke="${c}" stroke-opacity="${o}" stroke-width="22"/>`).join('') +
    `<g class="nd" style="transform:rotate(${(pts * 90 - 90).toFixed(1)}deg)"><path d="M95.5,96L100,20L104.5,96Z" fill="var(--ink)"/></g><circle cx="100" cy="96" r="8" fill="var(--acc)"/>` +
    `<text x="7" y="113">Short</text><text x="193" y="113" text-anchor="end">Long</text></svg>`;
};

/* ---------- 60-session trace ---------- */
const trace = (v, lv) => {
  v = v.filter(x => x != null); if (v.length < 5) return '';
  const mn = Math.min(...v), mx = Math.max(...v), c = {good: 'var(--up)', bad: 'var(--dn)', neu: 'var(--neu)'}[lv];
  const p = v.map((x, i) => `${(200 * i / (v.length - 1)).toFixed(1)},${(38 - 32 * (x - mn) / ((mx - mn) || 1)).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 200 44" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,44 ${p} 200,44" fill="${c}" opacity=".16"/><polyline points="${p}" fill="none" stroke="${c}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
};

window.BPDecide = () => {
  const {H, esc, fmt, sgn, X, sig, upcoming, dWk, whenTxt, D} = B(), G = sig(); if (!G) return;
  const L = H.at(-1), P = H.at(-2) ?? L, W = H.at(-6) ?? H[0];
  // exposure on each side from the balance of the checks (0 = all bearish, 2 = all bullish)
  const LB = [[1.75, 80, 100], [1.5, 60, 80], [1.2, 40, 60], [0.9, 20, 40], [0.5, 0, 20], [-1, 0, 10]];
  const SB = [[1.5, 0, 10], [1.2, 0, 20], [0.9, 20, 40], [0.5, 40, 60], [0.25, 60, 80], [-1, 80, 100]];
  const ex = (l, T) => { const [, a, b] = T.find(x => G.pts >= x[0]);
    return `<div class="ex ${l.toLowerCase()}"><span>${l}</span><b>${a}–${b}%</b><div aria-hidden="true"><i class="r" style="width:${b}%"></i><i style="width:${a}%"></i></div></div>`; };
  $('#dk-exp').innerHTML = ex('Long', LB) + ex('Short', SB);
  $('#decide').className = 'panel decide ' + ({long: 'good', short: 'short'}[G.side] ?? 'neu');
  $('#dk-gauge').innerHTML = gauge(G.pts);
  $('#dk-title').textContent = G.env[0];
  const what = {'Long bias': 'Press longs. Shorts only as small hedges.', 'Lean long': 'Favour longs. Small shorts on clean breakdowns.',
    'Two-sided': 'Trade both sides at half size.', 'Lean short': 'Favour shorts. Longs only in rare leaders.', 'Short bias': 'Press shorts and puts. Skip most longs.'}[G.env[0]] ?? '';
  $('#dk-what').textContent = what + (G.wash ? ' Washed out: no new shorts after a flush.' : G.hot ? " Stretched: don't chase longs." : '');

  // the nine checks
  const order = ['Breadth score', 'Breakout odds', 'Long-term trend', `${MKT.nSpx} trend`, 'Big-money selling', MKT.nVixCheck];
  const key = [...order.map(n => G.out.find(o => o.name === n)).filter(Boolean), ...G.out.filter(o => !order.includes(o.name))];
  const n = l => key.filter(o => LV[o.lvl] === l).length;
  $('#dk-sum').innerHTML = ['good', 'neu', 'bad'].map(l => `<span><i class="gl-${l}" style="font-style:normal">${GLYPH[l]}</i> <b>${n(l)}</b> ${WORD[l]}</span>`).join('');
  const box = $('#dk-sig'), why = $('#dk-why');
  box.innerHTML = key.map((o, i) => { const l = LV[o.lvl];
    return `<button type="button" class="${l}" data-i="${i}" aria-pressed="false"><span class="ck-n">${esc(o.name)}<i class="gl-${l}" style="font-style:normal" role="img" aria-label="${WORD[l]}">${GLYPH[l]}</i></span><span class="ck-v">${esc(o.m.v)}</span><span class="ck-w">${esc(o.m.w)}</span><span class="ck-m" aria-hidden="true"><i></i><i></i><i></i><u style="left:${(100 * o.m.p).toFixed(0)}%"></u></span></button>`; }).join('');
  const hint = 'Select a check to see what it means. Exposure is a rule-based guide from these checks, not advice.';
  why.textContent = hint;
  box.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.getAttribute('aria-pressed') === 'true') { pick1(box, null); why.textContent = hint; return; }
    pick1(box, b); const o = key[b.dataset.i]; why.innerHTML = `<b>${esc(o.name)}:</b> ${esc(o.text)}`; };

  // today against yesterday
  const last = k => H.slice(-60).map(r => r[k]), lvD = (d, t) => d > t ? 'good' : d < -t ? 'bad' : 'neu', cls = l => l === 'good' ? 'pos' : l === 'bad' ? 'neg' : '';
  const card = (lbl, now, was, lv, tr, extra = '') => `<div class="ch-c"><span>${lbl}</span><b>${now}</b><em><span class="${cls(lv)}">${was}</span>${extra}</em>${trace(tr, lv)}</div>`;
  const ds = L.score - P.score, d50 = L.p50 - P.p50, nn = L.nh52 - L.nl52, pn = P.nh52 - P.nl52;
  const adv = 100 * L.adv / Math.max(1, L.adv + L.dec), wk = d => ` <span class="was">· ${sgn(d, 0)} in 5 days</span>`;
  const vix = (D.indices ?? []).find(i => i.sym === MKT.vix);
  $('#dk-chg').innerHTML =
    `<div class="ch-c ad"><span>Stocks up today</span><b>${fmt(adv, 0)}%</b><em><span class="pos">${L.adv.toLocaleString()} up</span> <span class="was">·</span> <span class="neg">${L.dec.toLocaleString()} down</span></em><div class="ch-ad" aria-hidden="true"><i style="flex:${L.adv};background:var(--up)"></i><i style="flex:${L.dec};background:var(--dn)"></i></div></div>` +
    card('Breadth score', fmt(L.score, 0), `${sgn(ds, 0)} today`, lvD(ds, 1), last('score'), wk(L.score - W.score)) +
    card('Above 50-day average', `${fmt(L.p50, 0)}%`, `${sgn(d50, 0)} today`, lvD(d50, 0.5), last('p50'), wk(L.p50 - W.p50)) +
    card('Net 52-week highs', sgn(nn, 0), `was ${sgn(pn, 0)}`, lvD(nn, 0), H.slice(-60).map(r => r.nh52 - r.nl52)) +
    (vix ? card(MKT.nVix, fmt(vix.last, 1), `${sgn(vix.c1, 1)}% today`, vix.c1 < -3 ? 'good' : vix.c1 > 5 ? 'bad' : 'neu', last('vix')) : '');
  // things that only happen on some days
  const ch = [], add = (lv, t) => ch.push(`<span><i class="lg ${lv}"></i>${t}</span>`);
  if (L.regime !== P.regime) add(lvD(ds, 0), `Regime: ${esc(P.regime)} → <b>${esc(L.regime)}</b>`);
  if ((P.mcc <= 0) !== (L.mcc <= 0)) add(L.mcc > 0 ? 'good' : 'bad', `McClellan oscillator crossed ${L.mcc > 0 ? 'above' : 'below'} zero`);
  const spx = (D.indices ?? []).find(i => i.sym === MKT.spx);
  if (spx?.spark?.length > 6) { const v = spx.spark; let k = 0; for (let i = v.length - 1; i > 0 && v[i] > v[i - 1]; i--) k++;
    if (k >= 4) add('neu', `${esc(MKT.nSpx)} up <b>${k} days in a row</b>: avoid chasing, favour tight entries`); }
  if (X().dist?.[MKT.spx]?.dates?.includes(D.asOf)) add('bad', `New distribution day on the ${esc(MKT.nSpx)} (heavy-volume decline)`);
  $('#dk-notes').hidden = !ch.length; $('#dk-notes').innerHTML = ch.join('');
  // big events in the next 2 trading days
  const soon = upcoming(3).filter(e => e.imp === 'High'), ev = $('#dk-event');
  ev.hidden = !soon.length;
  if (soon.length) ev.innerHTML = `<b>Heads up:</b> ${soon.map(e => `${esc(e.ev)} ${esc(whenTxt(e.d))} (${esc(dWk(e.d))})`).join(' and ')}. Many traders wait for the reaction before adding full size.`;
};

/* ---------- heavyweights: $5B+ a day over 10 sessions, sized by dollars traded, coloured by verdict ---------- */
/* Squarified treemap: a = [{v}], largest first; returns [x, y, w, h] for each */
const squarify = (a, W, Hh) => {
  const out = [], tot = a.reduce((s, r) => s + r.v, 0), k = W * Hh / tot; let x = 0, y = 0, w = W, h = Hh, i = 0;
  while (i < a.length) {
    const side = Math.min(w, h); let row = [], sum = 0, worst = Infinity;
    while (i + row.length < a.length) {
      const v = a[i + row.length].v * k, s2 = sum + v, all = [...row, v];
      const wr = Math.max(...all.map(z => Math.max(side * side * z / (s2 * s2), s2 * s2 / (side * side * z))));
      if (wr > worst) break; row = all; sum = s2; worst = wr;
    }
    const t = sum / side; let o = 0;
    for (const z of row) { const l = z / t; out.push(w >= h ? [x, y + o, t, l] : [x + o, y, l, t]); o += l; }
    if (w >= h) { x += t; w -= t; } else { y += t; h -= t; }
    i += row.length;
  }
  return out;
};
window.BPSquarify = squarify;
let ro = null;
window.BPHeavy = () => {
  const {D, S, esc, fmt, sgn, tv, rsBadge} = B();
  const g = D.rotation?.groups ?? [], byG = new Map(g.map(x => [x.g, x]));
  const vol = s => s.dv10 ?? s.dv ?? 0;
  let rows = S.filter(s => vol(s) >= MKT.heavyDv), demo = false;
  if (rows.length < 5 && D.mode === 'demo') { rows = [...S].sort((a, b) => vol(b) - vol(a)).slice(0, 12); demo = true; }
  rows = rows.sort((a, b) => vol(b) - vol(a)).slice(0, 20).map(s => { const r = window.BPVerdict(s); return {s, v: vol(s), lv: r.lv, vd: r.v, short: r.v.split(',')[0], why: r.why}; });
  const bn = v => MKT.bn(v, fmt);
  $('#hv-sub').textContent = demo ? 'Demo data: the 12 most traded stocks. Bigger tile = more money traded.' : `${rows.length} stocks trading ${MKT.heavyTxt}+ a day. Bigger tile = more money traded.`;
  const map = $('#hv-list'), card = $('#hv-card');
  if (!rows.length) { $('#hv-key').innerHTML = card.innerHTML = ''; map.innerHTML = `<p class="empty">No stock averaged ${MKT.heavyTxt} a day over the last 10 sessions.</p>`; return; }
  const KEY = [['good', 'Buy setup'], ['short', 'Short setup'], ['sw', 'Short watch'], ['neu', 'Wait'], ['bad', 'Avoid']];
  $('#hv-key').innerHTML = KEY.map(([lv, t]) => [lv, t, rows.filter(r => r.lv === lv).length]).filter(k => k[2]).map(([lv, t, c]) => `<span><i class="v-${lv}"></i><b>${c}</b> ${t}</span>`).join('');
  const pc = s => s.r20 == null ? '–' : `${sgn(s.r20, 1)}%`;
  map.innerHTML = rows.map((r, i) => `<button type="button" class="v-${r.lv}" data-i="${i}" aria-pressed="false" aria-label="${esc(`${r.s.t}, ${r.vd}, ${pc(r.s)} in a month, ${bn(r.v)} a day`)}"><b>${esc(r.s.t)}</b><span>${pc(r.s)}</span><small>${esc(r.short)}</small></button>`).join('');
  const btn = [...map.children];
  const lay = () => { const W = map.clientWidth, Hh = map.clientHeight; if (!W || !Hh) return;
    squarify(rows, W + 4, Hh + 4).forEach(([x, y, w, h], i) => { const b = btn[i], bw = w - 4, bh = h - 4;
      const pad = bw < 60 ? 4 : 8;
      b.style.cssText = `left:${x}px;top:${y}px;width:${bw}px;height:${bh}px;padding:6px ${pad}px`;
      b.children[0].style.fontSize = Math.max(10, Math.min(26, bw / 5 + 2, bh / 3, (bw - 2 * pad) / (0.72 * rows[i].s.t.length))) + 'px';
      b.children[1].hidden = bh < 46 || bw < 52; b.children[2].hidden = bh < 74 || bw < 28 + 6.2 * rows[i].short.length; }); };
  ro?.disconnect(); ro = new ResizeObserver(lay); ro.observe(map); lay();
  const show = i => { const {s, v, lv, vd, why} = rows[i], gq = byG.get(s.ind);
    pick1(map, btn[i]);
    card.innerHTML = `<div class="hc-top"><div><b>${esc(s.t)}</b><small title="${esc(s.n)}">${esc(s.n)}</small></div><span class="vt ${lv}">${esc(vd)}</span></div>` +
      `<div class="hc-st"><div><small>RS rating</small>${rsBadge(s.rs)}</div><div><small>1 month</small><b class="${(s.r20 ?? 0) >= 0 ? 'pos' : 'neg'}">${pc(s)}</b></div><div><small>A day</small><b>${bn(v)}</b></div>` +
      `<div><small>20/50/200-day</small><span class="tdots" role="img" aria-label="${[[s.a20, 20], [s.a50, 50], [s.a200, 200]].map(([b, d]) => `${b ? 'above' : 'below'} ${d}-day`).join(', ')}">${[s.a20, s.a50, s.a200].map(b => `<i style="background:${b ? 'var(--up)' : 'var(--dn)'}"></i>`).join('')}</span></div></div>` +
      `<p>${esc(why.charAt(0).toUpperCase() + why.slice(1))}. <span class="note">${esc(s.ind ?? '')}${gq ? `, group #${gq.rank}` : ''}.</span> <a href="${tv(s.t)}" target="_blank" rel="noopener">Chart ↗</a></p>`; };
  map.onclick = e => { const b = e.target.closest('button'); if (b) show(+b.dataset.i); };
  const first = rows.findIndex(r => r.lv === 'good' || r.lv === 'short'); show(first < 0 ? 0 : first);   // open on the first tradeable name
};
}

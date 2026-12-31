{
/* The look shared by every page: a header card with one big answer, one short line and one picture,
   in the style of the Verdict page. The numbers come from the same summaries the pages already compute;
   this file only draws them. HERO[id]() returns {lv, k, big, sub, viz, wide}; null falls back to the takeaway line. */
const B = () => window.BP;
const $ = s => document.querySelector(s);
const TONE = {good: 'good', bad: 'short', neu: 'neu'};
const COLR = {good: 'var(--up)', bad: 'var(--dn)', neu: 'var(--neu)'};
const esc = v => B().esc(v);

/* ---------- small charts ---------- */
// parts = [{n, t, c}]: a split bar with its key underneath
const split = parts => { const P = parts.filter(p => p.n > 0);
  return `<div class="cb"><div class="cb-bar" aria-hidden="true">${P.map(p => `<i style="flex-grow:${p.n};background:${p.c}"></i>`).join('')}</div><div class="cb-key">${P.map(p => `<span><i style="background:${p.c}"></i><b>${p.v ?? p.n}</b> ${esc(p.t)}</span>`).join('')}</div></div>`; };
// rows = [[label, value 0..100, colour, text]]
const meters = rows => `<div class="mt">${rows.map(([l, v, c, t]) => `<span>${esc(l)}</span><div aria-hidden="true"><i style="width:${Math.max(2, Math.min(100, v)).toFixed(0)}%;background:${c}"></i></div><b>${esc(t)}</b>`).join('')}</div>`;
const area = (v, lv, h = 90) => { v = (v ?? []).filter(x => x != null); if (v.length < 5) return '';
  const mn = Math.min(...v), mx = Math.max(...v), c = COLR[lv], p = v.map((x, i) => `${(400 * i / (v.length - 1)).toFixed(1)},${(h - 6 - (h - 14) * (x - mn) / ((mx - mn) || 1)).toFixed(1)}`).join(' ');
  return `<svg class="hx-area" viewBox="0 0 400 ${h}" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,${h} ${p} 400,${h}" fill="${c}" opacity=".16"/><polyline points="${p}" fill="none" stroke="${c}" stroke-width="2.2" vector-effect="non-scaling-stroke"/></svg>`; };

/* ---------- one header per page ---------- */
const HERO = {
  workflow() { return window.BPFlowHero ?? null; },
  events() {
    const {upcoming, tradingDaysAhead, dWk, daysTo, S, parseD, isHoliday} = B(), up = upcoming(), hi = up.filter(e => e.imp === 'High'), days = tradingDaysAhead(10), nx = hi[0];
    const soon = nx && days.indexOf(nx.d) <= 1 && days.includes(nx.d);
    // the strip shows weekdays, so a market holiday appears as a closed day
    const all = [], d = parseD(days[0]), end = days.at(-1), iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    for (let s = iso(d); s <= end; d.setDate(d.getDate() + 1), s = iso(d)) if (d.getDay() % 6) all.push(s);
    const nE = s => S.filter(x => x.e === s).length, mx = Math.max(1, ...all.map(nE));
    const cell = s => { const ev = up.filter(e => e.d === s), h = ev.some(e => e.imp === 'High'), p = parseD(s), n = nE(s), off = isHoliday(s);
      return `<li class="${h ? 'hi' : ''}${off ? ' off-day' : ''}"><small>${p.toLocaleDateString('en-US', {weekday: 'short'})}</small><b>${p.getDate()}</b><span class="dy-ev">${off ? 'Closed' : ev.map(e => `<em class="${e.imp === 'High' ? 'hi' : ''}">${esc(e.ev.replace(/ \(.*\)/, ''))}</em>`).join('')}</span><span class="dy-n">${n ? `<i style="width:${(100 * n / mx).toFixed(0)}%"></i>${n} report` : ''}</span></li>`; };
    return {lv: soon ? 'bad' : hi.length ? 'neu' : 'good', k: 'Events ahead', big: hi.length ? `${hi.length} big event${hi.length > 1 ? 's' : ''}` : 'All clear',
      sub: nx ? `Next: ${esc(nx.ev.replace(/ \(.*\)/, ''))}, ${esc(dWk(nx.d))}. Keep new positions small just before it.` : 'No high-impact event in the next 10 trading days.',
      viz: `<ol class="dy">${all.map(cell).join('')}</ol>`, wide: true};
  },
  indexes() {
    const {D, fmt} = B(), I = s => (D.indices ?? []).find(i => i.sym === s), sp = I('^GSPC'), vx = I('^VIX'); if (!sp) return null;
    const [big, lv] = sp.a50 && sp.a200 ? ['Uptrend', 'good'] : sp.a200 ? ['Pullback', 'neu'] : sp.a50 ? ['Rebound', 'neu'] : ['Downtrend', 'bad'];
    const vw = !vx ? '' : vx.last < 15 ? 'calm' : vx.last < 25 ? 'normal' : vx.last < 30 ? 'stressed' : 'panic';
    return {lv: lv === 'good' && vx?.last >= 25 ? 'neu' : lv, k: 'S&P 500', big, sub: `${sp.d52 < 1 ? 'At its high' : `${fmt(sp.d52)}% off its high`}${vx ? `. VIX ${fmt(vx.last)}, ${vw}` : ''}.`,
      viz: `<span class="dk-lbl">S&amp;P 500, last 6 months</span>${area(sp.spark?.slice(-126), lv)}`};
  },
  history() {
    const {H, fmt} = B(), L = H.at(-1); if (L.a20 == null) return null; const pc = (a, b) => 100 * a / Math.max(1, a + b), p20 = pc(L.a20, L.b20), p50 = pc(L.a50, L.b50);
    const say = p20 >= 80 || p50 >= 80 ? 'Overbought: rallies often pause here.' : p20 <= 20 || p50 <= 20 ? 'Washed out: watch for a turn up.' : p20 > p50 ? 'Short-term breadth is improving.' : 'Short-term breadth is fading.';
    const st = [[1, 'basing', 'var(--neu)'], [2, 'uptrend', 'var(--up)'], [3, 'topping', '#d99a17'], [4, 'downtrend', 'var(--dn)']].map(([k, t, c]) => ({n: L['s' + k] ?? 0, t, c}));
    const tot = st.reduce((a, x) => a + x.n, 0); st.forEach(x => { x.v = tot ? fmt(100 * x.n / tot, 0) + '%' : '–'; });
    return {lv: p50 >= 60 ? 'good' : p50 < 40 ? 'bad' : 'neu', k: 'Stocks above their 50-day', big: `${fmt(p50, 0)}%`, sub: say,
      viz: meters([['Above 20-day', p20, COLR[p20 >= 60 ? 'good' : p20 < 40 ? 'bad' : 'neu'], fmt(p20, 0) + '%'], ['Above 50-day', p50, COLR[p50 >= 60 ? 'good' : p50 < 40 ? 'bad' : 'neu'], fmt(p50, 0) + '%']]) + (tot ? split(st) : '')};
  },
  sectors() {
    const M = window.BPMoneySum; if (!M?.inn) return null;
    const say = {'Risk-on': 'Growth sectors are beating defensive ones this month.', 'Risk-off': 'Money is hiding in defensive sectors this month.', Mixed: 'No clear lead for growth or defence this month.'}[M.risk];
    const row = (p, l, c) => p ? `<div class="pth ${c}"><span class="dk-lbl">${l}</span><ol>${p.map((x, i) => x ? `<li><small>${['Sector', 'Group', 'Name'][i]}</small><b>${esc(x)}</b></li>` : '').join('')}</ol></div>` : '';
    return {lv: M.lv, k: 'Risk appetite', big: M.risk, sub: say, viz: row(window.BPPath?.long, 'Money in', 'up') + row(window.BPPath?.short, 'Money out', 'dn')};
  },
  themes() {
    const T = window.BPThemesNow; if (!T?.L1) return null; const b = T.best;
    const say = b ? `Climbed from #${b.ago} to #${b.now} in ${T.L} sessions. ` : 'Nothing is climbing out of the middle this week. ';
    const lines = [...new Set([T.best, T.L1, T.slip, ...T.risers].filter(Boolean))].slice(0, 5);
    return {lv: b ? 'good' : 'neu', k: b ? 'Riser to watch' : 'Leader', big: esc(b ? T.nm(b) : T.nm(T.L1)), sub: say + (b ? `Leader: ${esc(T.nm(T.L1))}.` : ''), viz: bump(lines, T), wide: true};
  },
  leaders() {
    const {D, S, fmt} = B(), g = D.rotation?.groups ?? []; if (!g.length) return null; const w = g.filter(x => x.n >= 4).at(-1);
    return {lv: 'good', k: 'Strongest group', big: esc(g[0].g), sub: `Weakest: ${esc(w?.g ?? '–')}. Buy from the strong end, short from the weak end.`, viz: '<div class="gm" id="gm"></div><div class="gm-key"><span>Each tile is a group, sized by number of stocks. Share above the 50-day:</span><i aria-hidden="true"></i><span>0% to 100%</span></div>', wide: true};
  },
  etfs() {
    const {D, sgn} = B(), E = (D.etfs ?? []).filter(e => e.vs != null && e.sym !== 'SPY').sort((a, b) => b.vs - a.vs); if (!E.length) return null;
    const n = E.filter(e => e.vs > 0).length, mx = Math.max(...E.map(e => Math.abs(e.vs))), f = n / E.length;
    const bars = E.map((e, i) => { const h = 46 * Math.abs(e.vs) / mx, w = 400 / E.length; return `<rect x="${(i * w + 0.8).toFixed(1)}" y="${(e.vs > 0 ? 50 - h : 50).toFixed(1)}" width="${(w - 1.6).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" fill="${e.vs > 0 ? 'var(--up)' : 'var(--dn)'}"><title>${esc(e.sym)} ${esc(e.name ?? '')}: ${sgn(e.vs)} points</title></rect>`; }).join('');
    return {lv: f >= 0.5 ? 'good' : f < 0.3 ? 'bad' : 'neu', k: 'Funds beating the S&P 500', big: `${n} of ${E.length}`, sub: `Over 3 months. Best: ${esc(E[0].sym)} (${sgn(E[0].vs)} points). Worst: ${esc(E.at(-1).sym)} (${sgn(E.at(-1).vs)}).`,
      viz: `<span class="dk-lbl">3 months against SPY, best to worst</span><svg class="hx-area" style="height:104px" viewBox="0 0 400 100" preserveAspectRatio="none" role="img" aria-label="Every fund against SPY over 3 months">${bars}</svg>`};
  },
  ai: () => theme('ai'), tech: () => theme('tech'), food: () => theme('food'), rest: () => theme('rest'),
  ideas() {
    const G = window.BPGradesSummary; if (!G?.total) return null; const up = G.ap + G.a, dn = G.c + G.d;
    const list = [G.top.length ? `Buy setups: ${G.top.map(esc).join(', ')}.` : 'No A-grade buy setup.', G.shorts?.length ? `Short setups: ${G.shorts.map(esc).join(', ')}.` : ''].join(' ');
    return {lv: up > dn ? 'good' : dn > up ? 'bad' : 'neu', k: `${G.total} liquid mega caps`, big: `${up} strong, ${dn} weak`, sub: list,
      viz: split([['A+', G.ap, 'var(--up)'], ['A', G.a, 'var(--up2)'], ['B', G.b, '#d99a17'], ['C', G.c, 'light-dark(#e58a4e,#d9773a)'], ['D', G.d, 'var(--dn)']].map(([t, n, c]) => ({n, t: 'grade ' + t, c})))};
  },
  weekly() {
    const P = window.BPWeekSum; if (!P) return null; const sh = P.side === 'S';
    return {lv: P.go ? (sh ? 'bad' : 'good') : 'neu', k: `This week's ${sh ? 'short' : 'long'} list`, big: `${P.go} of ${P.n} with a setup`, sub: P.go ? 'The rest are waiting for a price. A setup is a plan with a stop, not a prediction.' : 'No setup on the list today, so no trade.',
      viz: split([{n: P.go, t: sh ? 'short setup' : 'buy setup', c: sh ? 'var(--dn)' : 'var(--up)'}, {n: P.wait, t: 'waiting', c: 'var(--neu)'}, {n: P.off, t: 'trend broken, drop', c: '#d99a17'}])};
  },
  pullbacks() {
    const M = window.BPChaseShown && window.BPChaseMkt(window.BPChaseShown()); if (!M?.total) return null; const sh = M.side === 'short';
    return {lv: M.hot ? 'neu' : M.zone >= M.ext ? (sh ? 'bad' : 'good') : 'neu', k: sh ? 'Weak stocks back at a price worth shorting' : 'Leaders at a price worth buying', big: `${M.zone} in the zone`,
      sub: M.hot ? (sh ? 'The selloff is stretched, so wait for bounces.' : 'The rally is stretched, so stick to the buy zone.') : sh ? 'The rest need a bounce first.' : 'The rest need a dip first.', viz: window.BPChaseBar(M)};
  },
  screener() {
    const {S, fmt} = B(), n = S.filter(s => s.rs >= 80 && s.a50).length, w = S.filter(s => s.rs != null && s.rs <= 20 && !s.a50 && !s.a200).length, nh = S.filter(s => s.d52 != null && s.d52 <= 5).length;
    const lv = n > 1.25 * w ? 'good' : w > 1.25 * n ? 'bad' : 'neu';
    return {lv, k: 'Stock screener', big: lv === 'good' ? 'More longs' : lv === 'bad' ? 'More shorts' : 'Evenly split', sub: `${nh} stocks (${fmt(100 * nh / S.length, 0)}%) are within 5% of a 52-week high.`,
      viz: split([{n, t: 'strong: RS 80+, above the 50-day', c: 'var(--up)'}, {n: w, t: 'weak: RS 20 or lower, below both averages', c: 'var(--dn)'}])};
  },
};
function theme(k) {
  const A = window.BPThemeSum?.[k]; if (!A) return null; const {fmt} = B(), c = v => v >= 60 ? 'var(--up)' : v >= 40 ? 'var(--neu)' : 'var(--dn)';
  return {lv: A.lv, k: `${esc(A.name)} theme`, big: A.call, sub: `${fmt(A.tA50, 0)}% of its stocks are above the 50-day, against ${fmt(A.mkA50, 0)}% of the market.`,
    viz: `<span class="dk-lbl">Strength of each layer, 0 to 100</span>${meters(A.layers.map(l => [l.k, l.score, c(l.score), String(l.score)]))}`};
}

/* ---------- rank race: how the riser, the leader and the slipping group got here ---------- */
function bump(rows, T) {
  const W = 1000, Hh = 250, l = 34, r = 270, t = 14, b = 14, n = Math.max(...rows.map(x => x.path.length)), N = T.N;
  const x = i => l + (W - l - r) * i / (n - 1), y = v => t + (Hh - t - b) * (v - 1) / (N - 1);
  const col = z => z === T.slip ? 'var(--dn)' : z === T.L1 ? 'light-dark(#2f6fd6,#74a7ff)' : 'var(--up)';
  // spread the labels so they never overlap
  const L = rows.map(z => ({z, y: y(z.now)})).sort((p, q) => p.y - q.y); for (let i = 1; i < L.length; i++) L[i].y = Math.max(L[i].y, L[i - 1].y + 21); let k = Hh - 6; for (let i = L.length - 1; i >= 0; i--) { L[i].y = Math.min(L[i].y, k); k = L[i].y - 21; }
  const cut = s => s.length > 30 ? s.slice(0, 29) + '…' : s;
  return `<div class="bump"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Rank over the last ${n} sessions: ${rows.map(z => `${esc(T.nm(z))} now ${z.now}`).join(', ')}">` +
    `<rect x="${l}" y="${t}" width="${W - l - r}" height="${(y(T.Q) - t).toFixed(1)}" fill="var(--up)" opacity=".1"/>` +
    [1, Math.round(N / 2), N].map(v => `<text x="${l - 8}" y="${(y(v) + 5).toFixed(1)}" text-anchor="end">${v}</text><line x1="${l}" x2="${W - r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--rule)"/>`).join('') +
    rows.map(z => { const o = n - z.path.length, p = z.path.map((v, i) => v == null ? null : `${x(i + o).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean).join(' '), big = z === T.best; return `<polyline points="${p}" fill="none" stroke="${col(z)}" stroke-width="${big ? 5 : 2.5}" stroke-linejoin="round" stroke-linecap="round" opacity="${big ? 1 : 0.75}"/><circle cx="${x(n - 1).toFixed(1)}" cy="${y(z.now).toFixed(1)}" r="${big ? 7 : 5}" fill="${col(z)}"/>`; }).join('') +
    `<text class="bq" x="${l + 8}" y="${t + 16}">strongest fifth</text>` +
    L.map(({z, y: ly}) => `<path d="M${(x(n - 1) + 9).toFixed(1)},${y(z.now).toFixed(1)}L${W - r + 20},${ly.toFixed(1)}" stroke="var(--rule)" fill="none"/><text class="bl${z === T.best ? ' on' : ''}" x="${W - r + 25}" y="${(ly + 5).toFixed(1)}" style="fill:${col(z)}">#${z.now} ${esc(cut(T.nm(z)))}</text>`).join('') + '</svg>' +
    `<ul>${L.map(({z}) => `<li style="--c:${col(z)}"><b>#${z.now}</b> ${esc(T.nm(z))} <small>was #${z.ago}</small></li>`).join('')}</ul></div>`;
}

/* ---------- map of every industry group ---------- */
let gmRO = null;
function groupMap() {
  const box = $('#gm'); if (!box) return; const {D, S, esc, fmt} = B(), by = {};
  for (const s of S) if (s.ind) (by[s.ind] ??= []).push(s);
  const R = (D.rotation?.groups ?? []).map(g => { const a = by[g.g] ?? []; return {g, v: a.length, a50: a.length ? 100 * a.filter(s => s.a50).length / a.length : 0}; }).filter(r => r.v >= 3).sort((a, b) => b.v - a.v);
  const col = v => v >= 50 ? `color-mix(in oklab,var(--up) ${Math.round((v - 50) * 1.8 + 8)}%,var(--gm0))` : `color-mix(in oklab,var(--dn) ${Math.round((50 - v) * 1.8 + 8)}%,var(--gm0))`;
  box.innerHTML = R.map((r, i) => `<button type="button" data-i="${i}" class="${Math.abs(r.a50 - 50) > 28 ? 'dk' : ''}" style="background:${col(r.a50)}" title="${esc(r.g.g)}: #${r.g.rank}, ${r.v} stocks, ${fmt(r.a50, 0)}% above the 50-day"><b>${esc(r.g.g)}</b><span>${fmt(r.a50, 0)}%</span></button>`).join('');
  const kids = [...box.children];
  const lay = () => { const W = box.clientWidth, Hh = box.clientHeight; if (!W) return;
    window.BPSquarify(R, W + 2, Hh + 2).forEach(([x, y, w, h], i) => { const b = kids[i]; b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.width = w - 2 + 'px'; b.style.height = h - 2 + 'px'; b.classList.toggle('mini', w < 74 || h < 34); b.classList.toggle('low', h < 52); }); };
  gmRO?.disconnect(); gmRO = new ResizeObserver(lay); gmRO.observe(box); lay();
  box.onclick = e => { const b = e.target.closest('button'); if (!b) return; const name = R[b.dataset.i].g.g;
    document.querySelector('#lead-group [data-g="ind"][aria-pressed="false"]')?.click(); const f = $('#lead-find'); if (f.value) { f.value = ''; f.dispatchEvent(new Event('input')); }
    const find = () => [...document.querySelectorAll('#groups details')].find(d => d.querySelector('.nm')?.firstChild.textContent.trim() === name);
    let d = find(); if (!d) { $('#groups-btn').click(); d = find(); } if (d) { d.open = true; d.scrollIntoView({block: 'center', behavior: 'smooth'}); d.classList.add('hit'); setTimeout(() => d.classList.remove('hit'), 1800); } };
}

/* ---------- put the headers in ---------- */
window.BPHeroIds = new Set(Object.keys(HERO));
window.BPLook = only => {
  for (const id of only ? [only] : Object.keys(HERO)) {
    const sec = document.getElementById(id); if (!sec) continue;
    let h = null; try { h = HERO[id](); } catch (e) { console.error(id, e); }
    sec.querySelector(':scope > .hx')?.remove();
    sec.classList.toggle('has-hx', !!h); if (!h) continue;
    const el = document.createElement('div'); el.className = `wrap hx ${TONE[h.lv]}${h.wide ? ' wide' : ''}`;
    el.innerHTML = `<div class="hx-call"><span class="dk-lbl">${h.k}</span><h2${h.big.length > 22 ? ' class="long"' : ''}>${h.big}</h2><p>${h.sub}</p>${window.BPStamp?.(id) ?? ''}</div><div class="hx-viz">${h.viz}</div>`;
    sec.prepend(el);
    if (id === 'leaders') groupMap();
  }
};

/* Page descriptions move into each page's "How to read this", so the first thing on a page is its answer */
window.BPTidy = () => {
  for (const id of Object.keys(HERO)) { const sec = document.getElementById(id), ph = sec?.querySelector('.phead'); if (!ph || id === 'events' || id === 'history' || id === 'screener') continue;
    const txt = ph.querySelector('p'), ul = ph.closest('.panel')?.querySelector(':scope > details.how ul');
    ph.classList.add('lean'); if (!ph.querySelector('.btns, .seg')) ph.classList.add('none');
    if (txt && ul && txt.textContent.trim()) { const li = document.createElement('li'); li.append(txt); ul.prepend(li); } }
};

/* ---------- glossary search ---------- */
document.addEventListener('input', e => { if (e.target.id !== 'gl-q') return; const q = e.target.value.trim().toLowerCase(); let n = 0;
  document.querySelectorAll('#glossary .gloss > div').forEach(d => { const on = !q || d.textContent.toLowerCase().includes(q); d.hidden = !on; n += on; }); $('#gl-none').hidden = n > 0; });
}
